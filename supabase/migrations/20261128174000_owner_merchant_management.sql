-- Owner-only merchant review and operations data for MADAR.
-- Does not touch existing customers, orders, payments, or storefront products.
-- No demo rows are inserted; settlements are read-only to the application client.
begin;

create table public.madar_merchants (
    id uuid primary key default gen_random_uuid(),
    store_name text not null check (length(btrim(store_name)) between 1 and 160),
    owner_name text not null check (length(btrim(owner_name)) between 1 and 160),
    phone text not null check (length(btrim(phone)) between 5 and 40),
    email text check (email is null or length(email) <= 254),
    category text not null check (length(btrim(category)) between 1 and 100),
    city text not null check (length(btrim(city)) between 1 and 100),
    address text not null default '' check (length(address) <= 500),
    status text not null default 'active' check (status in ('active','paused','suspended','closed')),
    commission_percent numeric(5,2) check (commission_percent is null or commission_percent between 0 and 100),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.madar_merchant_applications (
    id uuid primary key default gen_random_uuid(),
    store_name text not null check (length(btrim(store_name)) between 1 and 160),
    owner_name text not null check (length(btrim(owner_name)) between 1 and 160),
    phone text not null check (length(btrim(phone)) between 5 and 40),
    email text check (email is null or length(email) <= 254),
    category text not null check (length(btrim(category)) between 1 and 100),
    city text not null check (length(btrim(city)) between 1 and 100),
    address text not null default '' check (length(address) <= 500),
    documents jsonb not null default '{}'::jsonb check (jsonb_typeof(documents) = 'object'),
    status text not null default 'pending' check (status in ('pending','needs_info','approved','rejected')),
    admin_note text not null default '' check (length(admin_note) <= 4000),
    requested_info text not null default '' check (length(requested_info) <= 2000),
    merchant_id uuid references public.madar_merchants(id) on delete set null,
    submitted_at timestamptz not null default now(),
    reviewed_at timestamptz
);

create table public.madar_merchant_products (
    id uuid primary key default gen_random_uuid(),
    merchant_id uuid not null references public.madar_merchants(id) on delete cascade,
    name text not null check (length(btrim(name)) between 1 and 160),
    category text not null check (length(btrim(category)) between 1 and 100),
    price_iqd numeric(12,2) not null check (price_iqd > 0),
    image_url text check (image_url is null or (length(image_url) <= 2048 and image_url ~* '^https?://')),
    status text not null default 'pending' check (status in ('pending','approved','rejected','changes_requested')),
    reviewer_note text not null default '' check (length(reviewer_note) <= 2000),
    created_at timestamptz not null default now(),
    reviewed_at timestamptz
);

-- Populated only by a future trusted settlement processor; no client-side money actions.
create table public.madar_merchant_settlements (
    id uuid primary key default gen_random_uuid(),
    merchant_id uuid not null references public.madar_merchants(id) on delete restrict,
    period_start date not null,
    period_end date not null check (period_end >= period_start),
    sales_iqd numeric(14,2) not null check (sales_iqd >= 0),
    commission_iqd numeric(14,2) not null check (commission_iqd >= 0),
    amount_due_iqd numeric(14,2) not null check (amount_due_iqd >= 0),
    status text not null check (status in ('pending','held','paid')),
    paid_at timestamptz,
    external_reference text check (external_reference is null or length(external_reference) <= 200),
    created_at timestamptz not null default now()
);

create table public.madar_merchant_activity (
    id bigint generated always as identity primary key,
    actor_id uuid,
    entity_type text not null check (entity_type in ('merchant','application','product')),
    entity_id uuid not null,
    action text not null check (action in ('created','updated','deleted')),
    previous_status text,
    new_status text,
    occurred_at timestamptz not null default now()
);

create index madar_merchants_status_created_idx on public.madar_merchants(status, created_at desc);
create index madar_applications_status_submitted_idx on public.madar_merchant_applications(status, submitted_at desc);
create index madar_merchant_products_status_created_idx on public.madar_merchant_products(status, created_at desc);
create index madar_settlements_merchant_period_idx on public.madar_merchant_settlements(merchant_id, period_end desc);
create index madar_merchant_activity_occurred_idx on public.madar_merchant_activity(occurred_at desc);

alter table public.madar_merchants enable row level security;
alter table public.madar_merchant_applications enable row level security;
alter table public.madar_merchant_products enable row level security;
alter table public.madar_merchant_settlements enable row level security;
alter table public.madar_merchant_activity enable row level security;

revoke all on public.madar_merchants, public.madar_merchant_applications,
    public.madar_merchant_products, public.madar_merchant_settlements,
    public.madar_merchant_activity from public, anon, authenticated;
grant select, insert, update, delete on public.madar_merchants,
    public.madar_merchant_applications, public.madar_merchant_products to authenticated;
grant select on public.madar_merchant_settlements, public.madar_merchant_activity to authenticated;
grant usage, select on sequence public.madar_merchant_activity_id_seq to authenticated;

create policy madar_merchants_owner_all on public.madar_merchants for all to authenticated
    using (public.madar_is_owner()) with check (public.madar_is_owner());
create policy madar_applications_owner_all on public.madar_merchant_applications for all to authenticated
    using (public.madar_is_owner()) with check (public.madar_is_owner());
create policy madar_merchant_products_owner_all on public.madar_merchant_products for all to authenticated
    using (public.madar_is_owner()) with check (public.madar_is_owner());
create policy madar_settlements_owner_read on public.madar_merchant_settlements for select to authenticated
    using (public.madar_is_owner());
create policy madar_activity_owner_read on public.madar_merchant_activity for select to authenticated
    using (public.madar_is_owner());

create or replace function madar_private.audit_merchant_management_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
    row_id uuid;
    old_status text;
    new_status text;
begin
    if tg_op = 'DELETE' then
        row_id := old.id;
        old_status := to_jsonb(old)->>'status';
    else
        row_id := new.id;
        new_status := to_jsonb(new)->>'status';
        if tg_op = 'UPDATE' then old_status := to_jsonb(old)->>'status'; end if;
    end if;
    insert into public.madar_merchant_activity(actor_id, entity_type, entity_id, action, previous_status, new_status)
    values (auth.uid(), case tg_table_name
        when 'madar_merchants' then 'merchant'
        when 'madar_merchant_applications' then 'application'
        else 'product' end,
        row_id, case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end, old_status, new_status);
    if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$function$;
revoke all on function madar_private.audit_merchant_management_change() from public, anon, authenticated;
create trigger madar_merchants_audit after insert or update or delete on public.madar_merchants
    for each row execute function madar_private.audit_merchant_management_change();
create trigger madar_applications_audit after insert or update or delete on public.madar_merchant_applications
    for each row execute function madar_private.audit_merchant_management_change();
create trigger madar_products_audit after insert or update or delete on public.madar_merchant_products
    for each row execute function madar_private.audit_merchant_management_change();


create or replace function public.madar_review_merchant_application(
    p_application_id uuid,
    p_decision text,
    p_admin_note text default '',
    p_requested_info text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
    application_row public.madar_merchant_applications%rowtype;
    created_merchant_id uuid;
begin
    if not public.madar_is_owner() then
        raise exception 'owner authorization required' using errcode = '42501';
    end if;
    if p_decision not in ('approved','rejected','needs_info') then
        raise exception 'invalid application decision' using errcode = '22023';
    end if;
    if p_decision = 'needs_info' and length(btrim(coalesce(p_requested_info,''))) = 0 then
        raise exception 'requested information is required' using errcode = '22023';
    end if;
    select * into application_row
    from public.madar_merchant_applications
    where id = p_application_id
    for update;
    if not found then
        raise exception 'application not found' using errcode = 'P0002';
    end if;
    if application_row.status not in ('pending','needs_info') then
        raise exception 'application is already resolved' using errcode = '22023';
    end if;
    if p_decision = 'approved' then
        insert into public.madar_merchants(store_name,owner_name,phone,email,category,city,address)
        values(application_row.store_name,application_row.owner_name,application_row.phone,application_row.email,
            application_row.category,application_row.city,application_row.address)
        returning id into created_merchant_id;
    end if;
    update public.madar_merchant_applications
       set status = p_decision,
           admin_note = left(coalesce(p_admin_note,''),4000),
           requested_info = left(coalesce(p_requested_info,''),2000),
           merchant_id = created_merchant_id,
           reviewed_at = now()
     where id = p_application_id;
    return created_merchant_id;
end;
$function$;
revoke all on function public.madar_review_merchant_application(uuid,text,text,text) from public, anon;
grant execute on function public.madar_review_merchant_application(uuid,text,text,text) to authenticated;

commit;
