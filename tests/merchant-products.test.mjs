import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('<div id="page-merchant-products"');
const end = html.indexOf('<div id="page-merchant-orders"', start);
const products = html.slice(start, end);

test('merchant Products contains the eight requested linked views in one section', () => {
  assert.ok(start >= 0 && end > start);
  const views = [...products.matchAll(/data-mp-view="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(views, ['list', 'add', 'details', 'edit', 'categories', 'stock', 'status', 'stats']);
  for (const view of ['categories', 'stock', 'status', 'stats']) {
    assert.match(products, new RegExp(`merchantProductsShow\\('${view}'\\)`));
  }
});

test('product entry form covers images, details, category, price, stock and identifiers', () => {
  for (const text of ['type="file" accept="image/*"', 'اسم المنتج', 'الوصف التفصيلي', 'التصنيف الفرعي', 'سعر البيع', 'سعر الجملة', 'الكمية المتوفرة', 'SKU', 'الباركود', 'حفظ كمسودة', 'إرسال للمراجعة']) {
    assert.ok(products.includes(text), `missing ${text}`);
  }
});

test('status view represents all states, rejection reason and resubmission path', () => {
  for (const status of ['published', 'pending', 'suspended', 'rejected', 'draft']) assert.match(products, new RegExp(`data-status="${status}"`));
  assert.match(products, /سبب الرفض/);
  assert.match(products, /تعديل وإعادة إرسال/);
  assert.match(products, /إعادة الإرسال للمراجعة/);
});

test('stock and statistics show requested controls while clearly identifying sample data', () => {
  for (const text of ['سجل حركات المخزون', 'نافد', 'تأكيد الطلب', 'data-stats-days="7"', 'data-stats-days="30"', 'data-stats-days="90"', 'الأكثر مبيعاً', 'الأقل حركة', 'بيانات نموذجية']) assert.ok(products.includes(text), `missing ${text}`);
});

test('merchant-only scope and non-persistent demo safeguards remain explicit', () => {
  assert.match(products, /قسم المنتجات للتاجر فقط/);
  assert.match(products, /غير متصلة بقاعدة البيانات/);
  assert.match(products, /لم يُحذف شيء أو يُمس سجل الطلبات/);
  const nav = html.match(/<nav class="merchant-bottom-nav" id="merchantNav"[\s\S]*?<\/nav>/)?.[0] || '';
  assert.equal([...nav.matchAll(/data-merchant-page=/g)].length, 5);
  assert.match(html, /page-merchant-orders/);
});
