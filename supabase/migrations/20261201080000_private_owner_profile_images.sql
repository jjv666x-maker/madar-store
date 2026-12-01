-- Private owner profile photos. Objects are scoped to the authenticated user's own UUID folder.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'madar-owner-profile-images',
  'madar-owner-profile-images',
  false,
  4194304,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists madar_owner_profile_images_select_own on storage.objects;
create policy madar_owner_profile_images_select_own
  on storage.objects for select to authenticated
  using (
    bucket_id = 'madar-owner-profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.madar_is_owner())
  );

drop policy if exists madar_owner_profile_images_insert_own on storage.objects;
create policy madar_owner_profile_images_insert_own
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'madar-owner-profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.madar_is_owner())
  );

drop policy if exists madar_owner_profile_images_update_own on storage.objects;
create policy madar_owner_profile_images_update_own
  on storage.objects for update to authenticated
  using (
    bucket_id = 'madar-owner-profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.madar_is_owner())
  )
  with check (
    bucket_id = 'madar-owner-profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.madar_is_owner())
  );

drop policy if exists madar_owner_profile_images_delete_own on storage.objects;
create policy madar_owner_profile_images_delete_own
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'madar-owner-profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.madar_is_owner())
  );

commit;
