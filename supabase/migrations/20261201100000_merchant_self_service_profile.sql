-- Narrow self-service edits for a merchant's own public business-profile fields.
-- Does not add broad UPDATE RLS, expose other merchants, or allow status/commission/account changes.
begin;

create or replace function public.madar_update_my_store_profile(
  p_store_name text,
  p_category text,
  p_city text,
  p_address text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_user_id uuid := auth.uid();
  saved_profile jsonb;
begin
  if current_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_store_name is null or length(btrim(p_store_name)) not between 1 and 160 then
    raise exception 'invalid store name' using errcode = '22023';
  end if;
  if p_category is null or length(btrim(p_category)) not between 1 and 100 then
    raise exception 'invalid store category' using errcode = '22023';
  end if;
  if p_city is null or length(btrim(p_city)) not between 1 and 100 then
    raise exception 'invalid store city' using errcode = '22023';
  end if;
  if p_address is null or length(btrim(p_address)) > 500 then
    raise exception 'invalid store address' using errcode = '22023';
  end if;

  update public.madar_merchants as m
     set store_name = btrim(p_store_name),
         category = btrim(p_category),
         city = btrim(p_city),
         address = btrim(p_address),
         updated_at = pg_catalog.now()
   where m.auth_user_id = current_user_id
     and m.status = 'active'
  returning pg_catalog.jsonb_build_object(
    'id', m.id,
    'store_name', m.store_name,
    'category', m.category,
    'city', m.city,
    'address', m.address,
    'updated_at', m.updated_at
  ) into saved_profile;

  if saved_profile is null then
    raise exception 'active linked merchant profile not found' using errcode = 'P0002';
  end if;
  return saved_profile;
end;
$function$;

revoke all on function public.madar_update_my_store_profile(text,text,text,text) from public, anon;
grant execute on function public.madar_update_my_store_profile(text,text,text,text) to authenticated;

commit;
