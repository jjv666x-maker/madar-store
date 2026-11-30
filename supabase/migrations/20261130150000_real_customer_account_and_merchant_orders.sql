-- Real customer saved addresses/favorites and merchant-scoped order visibility/status.
-- No seed/demo data. Private customer data remains owner-only; merchant RPCs verify active mapping.
begin;

create table if not exists public.madar_customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'المنزل' check (length(btrim(label)) between 1 and 60),
  recipient text not null check (length(btrim(recipient)) between 2 and 120),
  phone text not null check (length(btrim(phone)) between 7 and 30),
  address text not null check (length(btrim(address)) between 5 and 500),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists madar_customer_addresses_owner_idx
  on public.madar_customer_addresses(customer_id, created_at desc);
create unique index if not exists madar_customer_addresses_one_default_idx
  on public.madar_customer_addresses(customer_id) where is_default;
alter table public.madar_customer_addresses enable row level security;
revoke all on public.madar_customer_addresses from public, anon;
grant select, insert, update, delete on public.madar_customer_addresses to authenticated;
drop policy if exists madar_customer_addresses_own on public.madar_customer_addresses;
create policy madar_customer_addresses_own on public.madar_customer_addresses
  for all to authenticated using (customer_id = (select auth.uid()))
  with check (customer_id = (select auth.uid()));

create table if not exists public.madar_customer_favorites (
  customer_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, product_id)
);
create index if not exists madar_customer_favorites_product_idx
  on public.madar_customer_favorites(product_id);
alter table public.madar_customer_favorites enable row level security;
revoke all on public.madar_customer_favorites from public, anon;
grant select, insert, delete on public.madar_customer_favorites to authenticated;
drop policy if exists madar_customer_favorites_own on public.madar_customer_favorites;
create policy madar_customer_favorites_own on public.madar_customer_favorites
  for all to authenticated using (customer_id = (select auth.uid()))
  with check (customer_id = (select auth.uid()));

-- Merchants may see only customer orders containing their own catalog product(s).
create or replace function public.madar_merchant_orders()
returns table (
  id bigint,
  order_number text,
  merchant_total numeric,
  status text,
  created_at timestamptz,
  customer_name text,
  customer_phone text,
  customer_address text,
  items jsonb
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  merchant uuid;
begin
  select m.id into merchant from public.madar_merchants m
   where m.auth_user_id = auth.uid() and m.status = 'active' limit 1;
  if merchant is null then
    raise exception 'active merchant authorization required' using errcode = '42501';
  end if;
  return query
  select o.id, o.order_number,
         (select coalesce(sum(case when item->>'line_total' ~ '^[0-9]+([.][0-9]+)?$' then (item->>'line_total')::numeric else 0 end),0)
            from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) as x(item)
            join public.products p on p.id::text = item->>'product_id'
            join public.madar_merchant_products mp on mp.id = p.merchant_product_id
           where mp.merchant_id = merchant),
         o.status, o.created_at, o.customer_name, o.customer_phone, o.customer_address,
         (select coalesce(jsonb_agg(item order by p.name),'[]'::jsonb)
            from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) as x(item)
            join public.products p on p.id::text = item->>'product_id'
            join public.madar_merchant_products mp on mp.id = p.merchant_product_id
           where mp.merchant_id = merchant)
    from public.orders o
   where exists (
     select 1 from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) as x(item)
     join public.products p on p.id::text = item->>'product_id'
     join public.madar_merchant_products mp on mp.id = p.merchant_product_id
     where mp.merchant_id = merchant
   )
   and not exists (
     select 1 from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) as x(item)
     left join public.products p on p.id::text = item->>'product_id'
     left join public.madar_merchant_products mp on mp.id = p.merchant_product_id
     where p.id is null or mp.merchant_id is distinct from merchant
   )
   order by o.created_at desc
   limit 200;
end;
$function$;
revoke all on function public.madar_merchant_orders() from public, anon;
grant execute on function public.madar_merchant_orders() to authenticated;

-- Merchant acceptance/preparation only; delivery, cancellation/refunds and payments remain external.
create table if not exists public.madar_merchant_order_events (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  merchant_id uuid not null references public.madar_merchants(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete restrict,
  previous_status text not null,
  new_status text not null check (new_status in ('قيد المعالجة','قيد التجهيز')),
  note text not null default '' check (length(note) <= 500),
  created_at timestamptz not null default now()
);
alter table public.madar_merchant_order_events enable row level security;
revoke all on public.madar_merchant_order_events from public, anon, authenticated;

create or replace function public.madar_merchant_update_order(
  p_order_id bigint,
  p_new_status text,
  p_note text default ''
) returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  merchant uuid;
  previous text;
begin
  select m.id into merchant from public.madar_merchants m
   where m.auth_user_id = auth.uid() and m.status = 'active' limit 1;
  if merchant is null then
    raise exception 'active merchant authorization required' using errcode = '42501';
  end if;
  if p_new_status not in ('قيد المعالجة','قيد التجهيز') then
    raise exception 'unsupported merchant order status' using errcode = '22023';
  end if;
  select o.status into previous from public.orders o
   where o.id = p_order_id and exists (
     select 1 from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) as x(item)
     join public.products p on p.id::text = item->>'product_id'
     join public.madar_merchant_products mp on mp.id = p.merchant_product_id
     where mp.merchant_id = merchant
   )
   and not exists (
     select 1 from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) as x(item)
     left join public.products p on p.id::text = item->>'product_id'
     left join public.madar_merchant_products mp on mp.id = p.merchant_product_id
     where p.id is null or mp.merchant_id is distinct from merchant
   ) for update;
  if previous is null then
    raise exception 'merchant order not found' using errcode = 'P0002';
  end if;
  if (previous = 'بانتظار التأكيد' and p_new_status <> 'قيد المعالجة')
     or (previous = 'قيد المعالجة' and p_new_status not in ('قيد التجهيز'))
     or (previous = 'قيد التجهيز' and p_new_status <> 'قيد التجهيز') then
    raise exception 'invalid order status transition' using errcode = '22023';
  end if;
  update public.orders set status = p_new_status where id = p_order_id;
  insert into public.madar_merchant_order_events(order_id,merchant_id,actor_id,previous_status,new_status,note)
   values (p_order_id, merchant, auth.uid(), previous, p_new_status, left(coalesce(p_note,''),500));
  return p_new_status;
end;
$function$;
revoke all on function public.madar_merchant_update_order(bigint,text,text) from public, anon;
grant execute on function public.madar_merchant_update_order(bigint,text,text) to authenticated;
commit;
