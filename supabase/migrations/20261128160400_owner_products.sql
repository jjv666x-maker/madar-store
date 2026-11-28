-- Minimal persistent product catalog for MADAR's single owner-managed storefront.
-- Public visitors can read published product fields only. Writes are server-authorized
-- through the existing private owner allowlist predicate; no demo rows are seeded.

create table public.products (
    id uuid primary key default gen_random_uuid(),
    name text not null check (length(btrim(name)) between 1 and 120),
    category text not null check (length(btrim(category)) between 1 and 80),
    price_iqd numeric(12, 2) not null check (price_iqd > 0),
    description text not null default '' check (length(description) <= 2000),
    image_url text check (
        image_url is null
        or (
            length(image_url) <= 2048
            and image_url ~* '^https?://'
        )
    ),
    is_published boolean not null default false,
    created_at timestamptz not null default now()
);

comment on table public.products is
    'MADAR product catalog. Public reads are limited to published rows; all writes require the server-side MADAR owner allowlist.';

create index products_published_created_at_idx
    on public.products (created_at desc)
    where is_published = true;

alter table public.products enable row level security;

revoke all on table public.products from public, anon, authenticated;
grant select on table public.products to anon, authenticated;
grant insert, update, delete on table public.products to authenticated;

create policy products_public_read_published
    on public.products
    for select
    to anon
    using (is_published = true);

create policy products_authenticated_read
    on public.products
    for select
    to authenticated
    using (is_published = true or public.madar_is_owner());

create policy products_owner_insert
    on public.products
    for insert
    to authenticated
    with check (public.madar_is_owner());

create policy products_owner_update
    on public.products
    for update
    to authenticated
    using (public.madar_is_owner())
    with check (public.madar_is_owner());

create policy products_owner_delete
    on public.products
    for delete
    to authenticated
    using (public.madar_is_owner());
