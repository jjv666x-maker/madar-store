import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const style = await readFile(new URL('../style.css', import.meta.url), 'utf8');
const admin = await readFile(new URL('../merchant-admin.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261130110000_merchant_product_workflow.sql', import.meta.url), 'utf8');
const stockMigration = await readFile(new URL('../supabase/migrations/20261201120000_merchant_stock_update.sql', import.meta.url), 'utf8');
const start = html.indexOf('<div id="page-merchant-products"');
const end = html.indexOf('<div id="page-merchant-orders"', start);
const products = html.slice(start, end);
const moduleStart = html.indexOf('// Authenticated merchant product management. Database RLS is the authority boundary.');
const moduleEnd = html.indexOf('</script>', moduleStart);
const merchantModule = html.slice(moduleStart, moduleEnd);

test('merchant Products section contains the supplied eight-screen layout with truthful states', () => {
  assert.ok(start >= 0 && end > start);
  for (const view of ['list','add','details','edit','categories','stock','status','stats']) assert.match(products, new RegExp(`data-mp-view="${view}"`));
  for (const text of ['منتجاتي','أدر منتجات متجرك بسهولة واحترافية','إضافة منتج جديد','تفاصيل المنتج','تعديل المنتج','إدارة التصنيفات','إدارة المخزون','حالة المنتجات','إحصائيات المنتجات','الكل','منشور','معلق','مرفوض','mp-product-list','mp-page-status','mp-empty']) assert.ok(products.includes(text), `missing ${text}`);
  assert.match(products, /لا توجد منتجات محفوظة/);
  assert.match(products, /بيانات المبيعات غير موصولة/);
  assert.doesNotMatch(products, /بيانات نموذجية|منتجات تجريبية|قيمة عينة|10045|متجر النور للعطور|via\.placeholder|540,000|4\.8 \(120\)/);
  assert.match(merchantModule, /بانتظار مراجعة المالك قبل ظهوره للزبائن/);
});

test('merchant product form keeps the real add flow and input validation', () => {
  for (const text of ['type="file" accept="image/jpeg,image/png,image/webp"','multiple','اسم المنتج','الوصف التفصيلي','التصنيف','السعر','سعر الجملة','الكمية المتوفرة','SKU','الباركود','حفظ المنتج','إرسال للمراجعة والنشر']) assert.ok(products.includes(text), `missing ${text}`);
  assert.match(merchantModule, /f\.size>5242880/);
  assert.match(merchantModule, /image\/jpeg','image\/png','image\/webp/);
});

test('screens navigate through records loaded from the authenticated merchant scope', () => {
  for (const route of ["merchantProductsShow('add')", "merchantProductsShow('details'", "merchantProductsShow('categories')", "merchantProductsShow('stock')", "merchantProductsShow('status')", "merchantProductsShow('stats')"]) assert.ok(products.includes(route), `missing route ${route}`);
  for (const snippet of [/state\.products\.filter/,/productById\(state\.selectedProductId\)/,/data-mp-category/,/p\.status===filter/,/product\?\.image_url \|\| \(Array\.isArray\(product\?\.image_urls\)/]) assert.match(merchantModule,snippet);
  assert.match(merchantModule, /merchantProductsSetStatusFilter/);
  assert.match(merchantModule, /data-mp-edit/);
  assert.doesNotMatch(merchantModule, /product-placeholder|via\.placeholder|540,000|كمامات طبية عالية الجودة/);
});

test('unsupported edit, delete, category and sales actions cannot mutate production records', () => {
  assert.match(products, /data-mp-view="edit"/);
  assert.match(merchantModule, /تعديل المنتج غير مدعوم حاليًا/);
  assert.match(products, /disabled title="إضافة التصنيفات غير متاحة حاليًا"[^]*?إضافة تصنيف جديد/);
  assert.match(merchantModule, /إيقاف مؤقت/);
  assert.match(merchantModule, /تعديل المنتج غير مدعوم حاليًا/);
  assert.match(merchantModule, /إيقاف المنتج غير موصول/);
  assert.match(merchantModule, /حذف المنتج غير متاح/);
  assert.equal((merchantModule.match(/from\('madar_merchant_products'\)\.insert\(row\)/g)||[]).length,1);
  assert.doesNotMatch(merchantModule, /from\('madar_merchant_products'\)\.(update|delete)\(/);
});

test('stock view marks zero stock as out and saves only through the scoped merchant stock RPC', () => {
  assert.match(products, /id=\"mp-stock-product\"/);
  assert.match(products, /id=\"mp-stock-value\"/);
  assert.match(products, /onclick=\"saveMerchantStock\(this\)\"/);
  assert.match(merchantModule, /rpc\('madar_update_my_merchant_stock'/);
  assert.match(merchantModule, /p_product_id:product\.id,p_stock:value/);
  assert.match(merchantModule, /Number\(data\)!==value/);
  assert.match(merchantModule, /نفد المخزون/);
  assert.match(style, /#page-merchant-products \.mp-stock\.is-out strong/);
  assert.match(stockMigration, /create or replace function public\.madar_update_my_merchant_stock/);
  assert.match(stockMigration, /m\.auth_user_id = current_user_id/);
  assert.match(stockMigration, /m\.status = 'active'/);
  assert.match(stockMigration, /p_stock < 0 or p_stock > 999999/);
  assert.match(stockMigration, /revoke all on function public\.madar_update_my_merchant_stock\(uuid, integer\) from public, anon/);
  assert.match(stockMigration, /grant execute on function public\.madar_update_my_merchant_stock\(uuid, integer\) to authenticated/);
  assert.doesNotMatch(stockMigration, /update public\.products/);
  assert.doesNotMatch(merchantModule, /from\('madar_merchant_products'\)\.update\(/);
});

test('merchant product styles are scoped; other routes remain present', () => {
  for (const id of ['page-home','page-owner-dashboard','page-merchant-orders','page-merchant-wallet','page-merchant-account','merchantNav']) assert.ok(html.includes(id), `unaffected route missing: ${id}`);
  assert.match(style, /#page-merchant-products \.mp-/);
  assert.doesNotMatch(style, /(^|\n)\.mp-/);
});

test('database policies bind reads, writes and uploads to an explicitly mapped active merchant', () => {
  assert.match(migration, /add column if not exists auth_user_id uuid references auth\.users\(id\)/);
  assert.match(migration, /alter column status set default 'pending'/);
  assert.match(migration, /revoke all privileges on public\.madar_merchants, public\.madar_merchant_products from public, anon/);
  assert.match(migration, /m\.auth_user_id = \(select auth\.uid\(\)\) and m\.status = 'active'/);
  assert.match(migration, /status in \('draft','pending','changes_requested'\)/);
  assert.match(migration, /madar-product-images/);
  assert.match(migration, /m\.id::text = \(storage\.foldername\(name\)\)\[1\]/);
  assert.match(migration, /file_size_limit, allowed_mime_types/);
  assert.doesNotMatch(migration, /insert into public\.madar_merchants\s*\(/i);
  assert.doesNotMatch(migration, /insert into public\.madar_merchant_products\s*\(/i);
});

test('only owner review RPC publishes catalog items and rejects incomplete listings', () => {
  assert.match(migration, /if not public\.madar_is_owner\(\) then/);
  assert.match(migration, /product requires a description and uploaded image before publication/);
  assert.match(migration, /insert into public\.products[\s\S]*?is_published\)[\s\S]*?true/);
  assert.match(migration, /revoke all on function public\.madar_review_merchant_product[\s\S]*?from public, anon/);
  assert.match(migration, /grant execute on function public\.madar_review_merchant_product[\s\S]*?to authenticated/);
  assert.match(admin, /rpc\('madar_review_merchant_product'/);
  assert.doesNotMatch(admin, /from\('madar_merchant_products'\)\.update\(\{status/);
});
