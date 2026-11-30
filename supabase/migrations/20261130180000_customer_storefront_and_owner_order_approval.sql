-- Public storefront directory exposes only active stores with approved, published products.
-- Owner approval is deliberately limited to pending orders; no payment/delivery actions are added.
begin;

create or replace function public.madar_public_storefronts()
returns table (
  id uuid,
  store_name text,
  category text,
  city text,
  product_count integer,
  cover_image_url text,
  product_ids uuid[]
)
language sql
stable
security definer
set search_path = ''
as $function$
  select m.id,
         m.store_name,
         m.category,
         m.city,
         count(p.id)::integer,
         (array_agg(p.image_url order by p.created_at desc) filter (where p.image_url is not null))[1],
         array_agg(p.id order by p.created_at desc)
    from public.madar_merchants m
    join public.madar_merchant_products mp
      on mp.merchant_id = m.id and mp.status = 'approved'
    join public.products p
      on p.merchant_product_id = mp.id and p.is_published is true
   where m.status = 'active'
   group by m.id, m.store_name, m.category, m.city
   order by m.store_name;
$function$;
revoke all on function public.madar_public_storefronts() from public;
grant execute on function public.madar_public_storefronts() to anon, authenticated;

create or replace function public.madar_owner_approve_order(p_order_id bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_status text;
begin
  if not public.madar_is_owner() then
    raise exception 'owner authorization required' using errcode = '42501';
  end if;
  select o.status into current_status
    from public.orders o
   where o.id = p_order_id
   for update;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  if current_status is distinct from 'بانتظار التأكيد' then
    raise exception 'only pending orders can be approved' using errcode = '22023';
  end if;
  update public.orders
     set status = 'قيد المعالجة'
   where id = p_order_id;
  return 'قيد المعالجة';
end;
$function$;
revoke all on function public.madar_owner_approve_order(bigint) from public, anon;
grant execute on function public.madar_owner_approve_order(bigint) to authenticated;

commit;
