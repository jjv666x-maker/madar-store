# MADAR real-order path — local preparation only

This work updates only the target `madar-store` checkout/catalog code and adds the Supabase migration and `create-real-order` Edge Function. The migration is present in the correct MADAR project, and the function is deployed. The `create-real-order` function is deployed. The website source changes are still being prepared for the target GitHub Pages branch.

## Included

- `index.html`: published catalog rows are loaded from `public.products`; checkout includes email/password sign-up and sign-in, plus required name, phone, and delivery-address fields. It calls `create-real-order` with only product UUIDs/quantities and the validated contact fields. The existing visual structure is retained; no fake delivery amount or payment claim is shown. The customer order page reads the signed-in user's own order through RLS.
- `supabase/migrations/20261129200000_real_customer_orders.sql`: add nullable `customer_id` with FK, index customer order reads, add authenticated customer-own-order SELECT policy, and unique production order numbers. Existing owner read policy is left untouched; no public insert policy is added.
- `supabase/functions/create-real-order/`: verify user JWT, derive customer from `auth.uid()`, validate UUID/quantity, read only published products and calculate a server-authoritative total, snapshot items in the single `orders.items` JSONB row, and reuse a previous order on an idempotent retry.
- `tests/`: pure validation/pricing/contact tests plus checkout wiring assertions.

## Verified constraints and remaining blockers

The live `products` DDL includes `id uuid`, `name`, `category`, `price_iqd numeric(12,2)`, `description`, `image_url`, `is_published boolean`, and `created_at`. The live `orders` table has JSONB `items`, `request_id uuid`, and no `customer_id`; no production creation RPC exists. Existing order RLS has owner-only reading and no insert policy. The migration adds nullable `customer_id`, customer-owned SELECT, and a unique production order-number index. The Edge Function is deployed to the correct project; its dashboard details and unauthenticated response have been checked. No live order was created.

The customer login/signup and required delivery-contact fields are now prepared locally. If email confirmation is required by the project Auth settings, new customers must verify email before they can sign in. No payment integration, delivery service, or delivery fee is configured; the displayed amount is product subtotal only. No payment or delivery amount/service is asserted; the amount shown is the product subtotal only.

## Validation

- `node --test tests/*.mjs`: 7 tests pass.
- All 8 inline script blocks parsed successfully with Node.
- `git diff --check`: passed.
- Deployment smoke check: unauthenticated POST returns 401 and OPTIONS returns 200; no order/customer row was created.
- No authenticated end-to-end order was sent, to avoid creating a live order. Payment and delivery are not integrated.
