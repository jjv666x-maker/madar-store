-- MADAR real customer orders. Apply only after review in the intended project.
-- Backward compatible: existing TEST rows retain NULL customer_id and remain readable only by owner.
begin;

alter table public.orders
  add column if not exists customer_id uuid references auth.users(id) on delete set null;

create index if not exists orders_customer_created_at_idx
  on public.orders (customer_id, created_at desc)
  where customer_id is not null;

-- Existing owner-only SELECT remains intact; customers can read only their own rows.
drop policy if exists madar_customer_read_own_orders on public.orders;
create policy madar_customer_read_own_orders
  on public.orders
  for select
  to authenticated
  using (customer_id = (select auth.uid()));

-- Keep generated production order numbers unique while leaving the legacy TEST row alone.
create unique index if not exists orders_real_order_number_uidx
  on public.orders (order_number)
  where status is distinct from 'TEST';

commit;
