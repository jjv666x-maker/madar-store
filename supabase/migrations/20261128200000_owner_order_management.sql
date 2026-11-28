-- Prepared only; do not apply until the owner approves publishing the order section.
-- Adds read access for authenticated MADAR owners only. Existing public deny policy remains.
-- This migration does not grant writes, create order rows, or alter order data.
begin;
grant select on table public.orders to authenticated;
drop policy if exists madar_owner_read_orders on public.orders;
create policy madar_owner_read_orders
  on public.orders
  for select
  to authenticated
  using (public.madar_is_owner());
commit;
