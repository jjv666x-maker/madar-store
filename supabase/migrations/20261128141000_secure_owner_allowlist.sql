-- Secure owner authorization for MADAR.
-- The allowlist is outside the exposed API schema, has no client grants, and is read only
-- by a narrowly scoped SECURITY DEFINER predicate. Apply the owner-specific grant separately
-- after verifying the exact confirmed Auth user; do not commit owner identifiers here.
begin;

create schema if not exists madar_private;
revoke all privileges on schema madar_private from public, anon, authenticated;

create table if not exists madar_private.owner_allowlist (
    user_id uuid primary key references auth.users(id) on delete cascade,
    granted_at timestamptz not null default now()
);

alter table madar_private.owner_allowlist enable row level security;
alter table madar_private.owner_allowlist force row level security;
revoke all privileges on table madar_private.owner_allowlist from public, anon, authenticated;

create or replace function public.madar_is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
    select exists (
        select 1
        from madar_private.owner_allowlist as owner_grant
        where owner_grant.user_id = (select auth.uid())
    );
$function$;

revoke all privileges on function public.madar_is_owner() from public, anon;
grant execute on function public.madar_is_owner() to authenticated;

commit;
