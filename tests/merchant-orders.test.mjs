import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261130150000_real_customer_account_and_merchant_orders.sql', import.meta.url), 'utf8');
const start = html.indexOf('<div id="page-merchant-orders"');
const end = html.indexOf('<div id="page-merchant-wallet"', start);
const page = html.slice(start,end);
const scriptStart = html.indexOf('// Authenticated merchant orders are scoped server-side');
const scriptEnd = html.indexOf('</script>',scriptStart);
const behavior = html.slice(scriptStart,scriptEnd);

test('merchant orders screen has live list, stats and details without sample records',()=>{
  assert.ok(start>=0&&end>start);
  for(const id of ['merchant-orders-list','merchant-order-total','merchant-order-pending','merchant-order-preparing','merchant-order-detail-items','merchant-order-detail-address']) assert.ok(page.includes(`id="${id}"`),id);
  assert.doesNotMatch(page,/10045|أحمد محمد|كمامات طبية|بيانات نموذجية|مثال فقط/);
});

test('merchant reads orders through a scoped RPC and persists only supported status changes',()=>{
  assert.match(behavior,/rpc\('madar_merchant_orders'\)/);
  assert.match(behavior,/rpc\('madar_merchant_update_order'/);
  assert.match(behavior,/await window\.loadMerchantOrders\(\)/);
  assert.match(behavior,/customer_phone/);
  assert.match(migration,/m\.auth_user_id = auth\.uid\(\) and m\.status = 'active'/);
  assert.match(migration,/mp\.merchant_id = merchant/);
  assert.match(migration,/order_id bigint not null references public\.orders\(id\)/);
  assert.match(migration,/p_order_id bigint/);
  assert.match(migration,/grant execute on function public\.madar_merchant_update_order\(bigint,text,text\) to authenticated/);
  assert.match(migration,/returns table \(\s*id bigint/);
  assert.match(migration,/mp\.merchant_id is distinct from merchant/);
  assert.match(migration,/new_status text not null check \(new_status in \('قيد المعالجة','قيد التجهيز'\)\)/);
  assert.match(migration,/revoke all on function public\.madar_merchant_orders\(\) from public, anon/);
  assert.doesNotMatch(migration,/grant .*madar_merchant_order_events.*authenticated/);
});

test('merchant home numbers come from the linked store, products and scoped orders',()=>{
  assert.match(html,/merchant-home-order-count/);
  assert.match(html,/merchant-home-product-count/);
  assert.match(behavior,/from\('madar_merchants'\)/);
  assert.match(behavior,/from\('madar_merchant_products'\)/);
  assert.match(behavior,/loadMerchantHome/);
  assert.match(html,/الدفع والتوصيل غير مفعّلين/);
});

test('owner dashboard directs to real merchant and order modules, while unsupported services stay explicit',()=>{
  const ownerStart=html.indexOf('id="owner-dashboard-main-content"');
  const ownerEnd=html.indexOf('<section id="owner-reports-module"',ownerStart);
  const owner=html.slice(ownerStart,ownerEnd);
  assert.match(owner,/openOwnerOrders\(\)/);
  assert.match(owner,/openOwnerMerchants\(\)/);
  assert.match(owner,/لا يوجد مزود دفع أو توصيل أو مصدر بلاغات متصل/);
  assert.match(owner,/owner-stats-section/);
  assert.match(owner,/owner-weekly-card/);
  assert.match(owner,/owner-requests-section/);
  assert.match(owner,/owner-report-card/);
  assert.match(owner,/owner-orders-card/);
  assert.doesNotMatch(owner,/1,250,000|32 تاجر|1,240 زبون|متجر النور للعطور|125,000 د\.ع/);
  assert.match(html,/owner-role-verified|madar_is_owner|openOwnerOrders/);
});

test('role UI restoration preserves established customer and merchant card patterns',()=>{
  assert.match(html,/id="customer-address-form" class="seller-page"/);
  assert.match(html,/id="customer-favorites-list" class="products-grid"/);
  assert.match(html,/card\.className='product-card'/);
  assert.doesNotMatch(html,/customer-favorite-card|merchant-real-order/);
  assert.match(behavior,/card\.className='mo-order-card'/);
  assert.match(behavior,/mo-order-thumb/);
});

 test('merchant order detail prints a real invoice from the selected scoped order',()=>{
  assert.match(page,/طباعة فاتورة الطلب/);
  assert.match(behavior,/printMerchantActiveOrderInvoice/);
  assert.match(behavior,/فاتورة طلب/);
  assert.match(behavior,/selected\.merchant_total/);
  assert.match(behavior,/selected\.customer_address/);
  assert.match(behavior,/الدفع والتوصيل غير مفعّلين/);
});

test('merchant section route remains in the established navigation',()=>{
  const nav=html.match(/<nav class="merchant-bottom-nav" id="merchantNav"[\s\S]*?<\/nav>/)?.[0]||'';
  assert.equal([...nav.matchAll(/data-merchant-page=/g)].length,5);
  for(const id of ['page-merchant-home','page-merchant-products','page-merchant-orders','page-merchant-wallet','page-merchant-account']) assert.ok(html.includes(`id="${id}"`));
});
