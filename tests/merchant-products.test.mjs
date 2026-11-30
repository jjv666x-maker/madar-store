import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const admin = await readFile(new URL('../merchant-admin.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261130110000_merchant_product_workflow.sql', import.meta.url), 'utf8');
const start = html.indexOf('<div id="page-merchant-products"');
const end = html.indexOf('<div id="page-merchant-orders"', start);
const products = html.slice(start, end);
const moduleStart = html.indexOf('// Authenticated merchant product management. Database RLS is the authority boundary.');
const moduleEnd = html.indexOf('</script>', moduleStart);
const merchantModule = html.slice(moduleStart, moduleEnd);

test('merchant product UI retains the existing section and truthful persisted states', () => {
  assert.ok(start >= 0 && end > start);
  for (const text of ['إدارة منتجات متجرك','إضافة منتج جديد','بانتظار المراجعة','منشور','تعديل مطلوب','مرفوض','مسودة','mp-product-list','mp-page-status']) assert.ok(products.includes(text), `missing ${text}`);
  assert.doesNotMatch(products, /بيانات نموذجية|منتجات تجريبية|قيمة عينة|10045|متجر النور للعطور/);
  assert.match(merchantModule, /بانتظار مراجعة المالك قبل ظهوره للزبائن/);
});

test('product form validates real image files and captures the requested product fields', () => {
  for (const text of ['type="file" accept="image/jpeg,image/png,image/webp"','multiple','اسم المنتج','الوصف التفصيلي','التصنيف الرئيسي','سعر البيع','سعر الجملة','الكمية المتوفرة','SKU','الباركود','حفظ كمسودة','إرسال للمراجعة والنشر']) assert.ok(products.includes(text), `missing ${text}`);
  assert.match(merchantModule, /f\.size>5242880/);
  assert.match(merchantModule, /image\/jpeg','image\/png','image\/webp/);
});

test('client reads and writes only the authenticated merchant-mapped rows and real Storage', () => {
  assert.match(merchantModule, /auth\.getSession\(\)/);
  assert.match(merchantModule, /from\('madar_merchants'\)[\s\S]*?eq\('auth_user_id',user\.id\)[\s\S]*?eq\('status','active'\)/);
  assert.match(merchantModule, /from\('madar_merchant_products'\)[\s\S]*?eq\('merchant_id',merchant\.id\)/);
  assert.match(merchantModule, /storage\.from\(bucket\)\.upload\(path,file/);
  assert.match(merchantModule, /getPublicUrl\(path\)/);
  assert.match(merchantModule, /from\('madar_merchant_products'\)\.insert\(row\)/);
  assert.match(merchantModule, /state\.loading=false; await load\(\)/);
  assert.match(merchantModule, /غير مربوط بمتجر تاجر نشط/);
  assert.doesNotMatch(merchantModule, /window\.supabaseClient/);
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
