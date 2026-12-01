-- Narrow merchant self-service stock update for MADAR.
-- It changes only the stock column, only for products owned by the caller's
-- active linked merchant, and does not alter product status or prices.
begin;

create or replace function public.madar_update_my_merchant_stock(
  p_product_id uuid,
  p_stock integer
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_user_id uuid := auth.uid();
  new_stock integer;
begin
  if current_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_product_id is null then
    raise exception 'invalid product id' using errcode = '22023';
  end if;
  if p_stock is null or p_stock < 0 or p_stock > 999999 then
    raise exception 'invalid stock quantity' using errcode = '22023';
  end if;

  update public.madar_merchant_products as p
     set stock = p_stock
   where p.id = p_product_id
     and exists (
       select 1
         from public.madar_merchants as m
        where m.id = p.merchant_id
          and m.auth_user_id = current_user_id
          and m.status = 'active'
     )
  returning p.stock into new_stock;

  if new_stock is null then
    raise exception 'merchant product not found' using errcode = 'P0002';
  end if;
  return new_stock;
end;
$function$;

revoke all on function public.madar_update_my_merchant_stock(uuid, integer) from public, anon;
grant execute on function public.madar_update_my_merchant_stock(uuid, integer) to authenticated;

commit;
