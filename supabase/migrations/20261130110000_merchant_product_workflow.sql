-- Real merchant product submission and customer publication path for MADAR Store.
-- Fails closed until an owner explicitly maps an authenticated account to an approved merchant.
begin;

alter table public.madar_merchants
  add column if not exists auth_user_id uuid references auth.users(id) on delete set null;
create unique index if not exists madar_merchants_auth_user_id_uidx
  on public.madar_merchants(auth_user_id) where auth_user_id is not null;

alter table public.madar_merchant_products
  add column if not exists description text not null default '' check (length(description) <= 2000),
  add column if not exists wholesale_price_iqd numeric(12,2) check (wholesale_price_iqd is null or wholesale_price_iqd > 0),
  add column if not exists stock integer not null default 0 check (stock >= 0),
  add column if not exists sku text not null default '' check (length(sku) <= 100),
  add column if not exists barcode text not null default '' check (length(barcode) <= 100),
  add column if not exists image_urls text[] not null default '{}';

alter table public.madar_merchant_products drop constraint if exists madar_merchant_products_status_check;
alter table public.madar_merchant_products add constraint madar_merchant_products_status_check
  check (status in ('draft','pending','approved','rejected','changes_requested'));

alter table public.products
  add column if not exists merchant_product_id uuid references public.madar_merchant_products(id) on delete set null;
create unique index if not exists products_merchant_product_id_uidx
  on public.products(merchant_product_id) where merchant_product_id is not null;

-- New merchant records require an explicit owner activation; never grant active status by default.
alter table public.madar_merchants drop constraint if exists madar_merchants_status_check;
alter table public.madar_merchants add constraint madar_merchants_status_check
  check (status in ('pending','active','paused','suspended','closed'));
alter table public.madar_merchants alter column status set default 'pending';

-- Keep merchant-private rows inaccessible to anonymous/public SQL roles.
revoke all privileges on public.madar_merchants, public.madar_merchant_products from public, anon;
grant select, insert, update, delete on public.madar_merchants, public.madar_merchant_products to authenticated;
alter table public.madar_merchants enable row level security;
alter table public.madar_merchant_products enable row level security;

-- Merchants can only see their own active approved store row; only owners can assign auth_user_id.
drop policy if exists madar_merchants_linked_merchant_read on public.madar_merchants;
create policy madar_merchants_linked_merchant_read on public.madar_merchants
  for select to authenticated using (auth_user_id = (select auth.uid()));

-- All merchant-owned product operations are scoped through the account-to-merchant mapping.
drop policy if exists madar_merchant_products_linked_read on public.madar_merchant_products;
create policy madar_merchant_products_linked_read on public.madar_merchant_products
  for select to authenticated using (
    exists (select 1 from public.madar_merchants m
      where m.id = merchant_id and m.auth_user_id = (select auth.uid()) and m.status = 'active')
  );
drop policy if exists madar_merchant_products_linked_insert on public.madar_merchant_products;
create policy madar_merchant_products_linked_insert on public.madar_merchant_products
  for insert to authenticated with check (
    exists (select 1 from public.madar_merchants m
      where m.id = merchant_id and m.auth_user_id = (select auth.uid()) and m.status = 'active')
    and status in ('draft','pending','changes_requested')
  );
drop policy if exists madar_merchant_products_linked_update on public.madar_merchant_products;
create policy madar_merchant_products_linked_update on public.madar_merchant_products
  for update to authenticated
  using (exists (select 1 from public.madar_merchants m
    where m.id = merchant_id and m.auth_user_id = (select auth.uid()) and m.status = 'active'))
  with check (exists (select 1 from public.madar_merchants m
    where m.id = merchant_id and m.auth_user_id = (select auth.uid()) and m.status = 'active')
    and status in ('draft','pending','changes_requested'));
drop policy if exists madar_merchant_products_linked_delete on public.madar_merchant_products;
create policy madar_merchant_products_linked_delete on public.madar_merchant_products
  for delete to authenticated using (exists (select 1 from public.madar_merchants m
    where m.id = merchant_id and m.auth_user_id = (select auth.uid()) and m.status = 'active'));

-- Product photos are publicly readable for the storefront; writes are limited to the owning active merchant's UUID folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('madar-product-images', 'madar-product-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
drop policy if exists madar_product_images_public_read on storage.objects;
create policy madar_product_images_public_read on storage.objects
  for select to public using (bucket_id = 'madar-product-images');
drop policy if exists madar_product_images_merchant_insert on storage.objects;
create policy madar_product_images_merchant_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'madar-product-images' and exists (
      select 1 from public.madar_merchants m
      where m.id::text = (storage.foldername(name))[1]
        and m.auth_user_id = (select auth.uid()) and m.status = 'active'
    )
  );
drop policy if exists madar_product_images_merchant_update on storage.objects;
create policy madar_product_images_merchant_update on storage.objects
  for update to authenticated
  using (bucket_id = 'madar-product-images' and exists (
    select 1 from public.madar_merchants m
    where m.id::text = (storage.foldername(name))[1]
      and m.auth_user_id = (select auth.uid()) and m.status = 'active'
  ))
  with check (bucket_id = 'madar-product-images' and exists (
    select 1 from public.madar_merchants m
    where m.id::text = (storage.foldername(name))[1]
      and m.auth_user_id = (select auth.uid()) and m.status = 'active'
  ));
drop policy if exists madar_product_images_merchant_delete on storage.objects;
create policy madar_product_images_merchant_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'madar-product-images' and exists (
      select 1 from public.madar_merchants m
      where m.id::text = (storage.foldername(name))[1]
        and m.auth_user_id = (select auth.uid()) and m.status = 'active'
    )
  );

-- Only an owner may approve a submitted product and publish it into the live customer catalog.
create or replace function public.madar_review_merchant_product(
  p_product_id uuid,
  p_decision text,
  p_reviewer_note text default ''
) returns uuid
language plpgsql security definer set search_path = ''
as $function$
declare
  product_row public.madar_merchant_products%rowtype;
  catalog_id uuid;
begin
  if not public.madar_is_owner() then
    raise exception 'owner authorization required' using errcode = '42501';
  end if;
  if p_decision not in ('approved','rejected','changes_requested') then
    raise exception 'invalid product decision' using errcode = '22023';
  end if;
  select * into product_row from public.madar_merchant_products
    where id = p_product_id for update;
  if not found then raise exception 'product not found' using errcode = 'P0002'; end if;
  if product_row.status not in ('pending','changes_requested','approved') then
    raise exception 'product is not awaiting review' using errcode = '22023';
  end if;
  if p_decision = 'approved' then
    if nullif(btrim(coalesce(product_row.image_url,'')), '') is null
       or nullif(btrim(coalesce(product_row.description,'')), '') is null then
      raise exception 'product requires a description and uploaded image before publication' using errcode = '22023';
    end if;
    insert into public.products
      (merchant_product_id,name,category,price_iqd,description,image_url,is_published)
    values
      (product_row.id,product_row.name,product_row.category,product_row.price_iqd,
       product_row.description,product_row.image_url,true)
    on conflict (merchant_product_id) where merchant_product_id is not null
    do update set name=excluded.name, category=excluded.category,
      price_iqd=excluded.price_iqd, description=excluded.description,
      image_url=excluded.image_url, is_published=true
    returning id into catalog_id;
  else
    select id into catalog_id from public.products where merchant_product_id=product_row.id;
    if catalog_id is not null then
      update public.products set is_published=false where id=catalog_id;
    end if;
  end if;
  update public.madar_merchant_products
     set status=p_decision, reviewer_note=left(coalesce(p_reviewer_note,''),2000), reviewed_at=now()
   where id=product_row.id;
  return catalog_id;
end;
$function$;
revoke all on function public.madar_review_merchant_product(uuid,text,text) from public, anon;
grant execute on function public.madar_review_merchant_product(uuid,text,text) to authenticated;

commit;
