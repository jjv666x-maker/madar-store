-- MADAR seven systems — prepared only, NOT applied to live Supabase yet.
-- Apply manually in Supabase dashboard SQL editor after review, then redeploy
-- the create-real-order Edge Function. Until then the UI shows honest disabled
-- states and no money movement is claimed.
begin;

-- 1/2 Escrow: order-level payment state (payment gateway not configured).
-- Values are data only; the website does not claim funds are held/released.
alter table public.orders
  add column if not exists escrow_status text not null default 'DISABLED'
  check (escrow_status in ('PENDING','HELD','RELEASED','FROZEN','REFUNDED','DISABLED'));

-- 2 Inventory movement ledger: append-only events, TTL reservation concept.
create table if not exists public.madar_inventory_movements (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.madar_merchants (id) on delete restrict,
  merchant_product_id uuid references public.madar_merchant_products (id) on delete restrict,
  product_id uuid references public.products (id) on delete restrict,
  movement_type text not null check (movement_type in ('RESTOCK','RESERVE','RELEASE','FULFILL','RETURN','ADJUST')),
  qty integer not null check (qty > 0),
  request_id uuid not null,
  reserved_until timestamptz,
  quarantine boolean not null default false,
  note text not null default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists madar_inventory_movements_product_idx
  on public.madar_inventory_movements (merchant_product_id, created_at desc);
create index if not exists madar_inventory_movements_request_idx
  on public.madar_inventory_movements (request_id);
-- One RESERVE per request per product (idempotency): partial unique index.
create unique index if not exists madar_inventory_movements_reserve_idempotent_idx
  on public.madar_inventory_movements (merchant_product_id, request_id)
  where movement_type = 'RESERVE';

-- 7 Financial ledger: append-only (no delete policy).
create table if not exists public.madar_financial_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders (id) on delete restrict,
  merchant_id uuid references public.madar_merchants (id) on delete restrict,
  entry_type text not null check (entry_type in ('capture','escrow_hold','fee','payout','refund')),
  amount numeric(14,2) not null check (amount >= 0),
  idempotency_key text not null unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists madar_financial_ledger_order_idx
  on public.madar_financial_ledger_entries (order_id, created_at);

-- 5 Ratings: one per delivered real order, multi-dimension (single score column now).
create table if not exists public.madar_order_ratings (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete restrict,
  customer_id uuid not null references auth.users (id) on delete restrict,
  merchant_id uuid not null references public.madar_merchants (id) on delete restrict,
  score integer not null check (score between 1 and 5),
  quality_score integer check (quality_score between 1 and 5),
  shipping_score integer check (shipping_score between 1 and 5),
  comms_score integer check (comms_score between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists madar_order_ratings_merchant_idx
  on public.madar_order_ratings (merchant_id, created_at desc);

-- 3 Audit log: sensitive actions (who/when/what/why/device optional).
create table if not exists public.madar_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id) on delete set null,
  actor_role text not null check (actor_role in ('customer','merchant','owner','system')),
  action text not null,
  entity_type text not null,
  entity_id text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists madar_audit_log_entity_idx
  on public.madar_audit_log (entity_type, entity_id, created_at desc);

-- RLS: enable + merchant-scoped reads/writes; financial ledger owner-only read.
alter table public.madar_inventory_movements enable row level security;
alter table public.madar_financial_ledger_entries enable row level security;
alter table public.madar_order_ratings enable row level security;
alter table public.madar_audit_log enable row level security;

-- Merchant sees own movements only (ABAC ownership check).
drop policy if exists madar_inventory_own_select on public.madar_inventory_movements;
create policy madar_inventory_own_select on public.madar_inventory_movements
  for select to authenticated
  using (exists (
    select 1 from public.madar_merchants m
    where m.id = madar_inventory_movements.merchant_id
      and m.auth_user_id = auth.uid() and m.status = 'active'
  ));
-- Owner reads go through an owner-only RPC that also writes an audit entry.
-- No broad owner SELECT policy here (RLS with no policy denies direct reads).
-- Ratings: anyone may read aggregates via RPC (to be added); table read owner-scoped.
drop policy if exists madar_ratings_own_select on public.madar_order_ratings;
create policy madar_ratings_own_select on public.madar_order_ratings
  for select to authenticated
  using (
    customer_id = auth.uid()
    or exists (
      select 1 from public.madar_merchants m
      where m.id = madar_order_ratings.merchant_id and m.auth_user_id = auth.uid()
    )
  );
-- Audit log: owner via same merchant-link pattern is NOT sufficient; restrict to explicit owner RPC.
-- No broad select policy: read only through owner-only RPC that also writes audit entries.
-- (Intentionally no policy here — RLS with no policy denies direct reads.)

commit;
