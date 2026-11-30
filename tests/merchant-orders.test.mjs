import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('<div id="page-merchant-orders"');
const end = html.indexOf('<div id="page-merchant-wallet"', start);
const orders = html.slice(start, end);
const scriptStart = html.indexOf('// Merchant Orders prototype: sample-only in-memory interactions; never calls Supabase or storage.');
const scriptEnd = html.indexOf('</script>', scriptStart);
const behavior = html.slice(scriptStart, scriptEnd);

test('all eight requested Orders screens live within the existing merchant Orders page', () => {
  assert.ok(start >= 0 && end > start);
  const views = [...orders.matchAll(/data-mo-view="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(views, ['dashboard', 'list', 'details', 'tracking', 'update', 'manage', 'cancel', 'reports']);
  assert.match(html, /id="page-merchant-orders" class="page merchant-ui merchant-dashboard-page"/);
});

test('dashboard and list include sample totals, trend, search, status filters and recent orders', () => {
  for (const text of ['mo-summary-grid', 'mo-chart', 'data-mo-recent', 'id="mo-search"', 'merchantOrdersFilter()', 'data-mo-filter="جديد"', 'data-mo-filter="قيد المعالجة"']) {
    assert.ok(orders.includes(text), `missing ${text}`);
  }
});

test('order details and tracking show customer, shop, line items, totals and illustrative route', () => {
  for (const text of ['معلومات العميل — مثال', 'معلومات المتجر', 'المنتجات (2) — أمثلة', 'المجموع الفرعي', 'الإجمالي', 'data-mo-view="tracking"', 'mo-map-illustration', 'لا يوجد موقع حي']) {
    assert.ok(orders.includes(text), `missing ${text}`);
  }
});

test('status form and order actions are present, with cancellation reason fields', () => {
  for (const text of ['data-mo-view="update"', 'mo-next-status', 'mo-status-note', 'merchantOrdersUpdateStatus()', 'قبول الطلب', 'رفض الطلب', 'تجهيز الطلب', 'إرسال للتوصيل', 'تم التسليم — معاينة', 'إلغاء الطلب', 'mo-cancel-reason', 'mo-cancel-note']) {
    assert.ok(orders.includes(text), `missing ${text}`);
  }
});

test('reports expose 7/30/90 day controls and illustrative summary/top products', () => {
  for (const text of ['data-mo-period="7"', 'data-mo-period="30"', 'data-mo-period="90"', 'merchantOrdersSetPeriod(', 'data-mo-report-orders', 'data-mo-report-sales', 'أكثر المنتجات مبيعاً']) {
    assert.ok(orders.includes(text), `missing ${text}`);
  }
});

test('sample interactions are local-only and do not call Supabase, storage, or external services', () => {
  assert.match(orders, /لا توجد قراءة أو كتابة لبيانات حقيقية/);
  assert.match(orders, /لا يُحفظ بعد إغلاق الصفحة/);
  assert.match(orders, /لن تتغير قاعدة البيانات/);
  assert.doesNotMatch(behavior, /supabaseClient|\.from\(|\.rpc\(|\.functions|localStorage|sessionStorage|fetch\(/);
  assert.match(behavior, /let selected=orders\[0\]/);
});

test('the existing five-tab merchant navigation and non-merchant page boundaries stay intact', () => {
  const nav = html.match(/<nav class="merchant-bottom-nav" id="merchantNav"[\s\S]*?<\/nav>/)?.[0] || '';
  assert.equal([...nav.matchAll(/data-merchant-page=/g)].length, 5);
  for (const id of ['page-merchant-home', 'page-merchant-products', 'page-merchant-orders', 'page-merchant-wallet', 'page-merchant-account', 'page-home', 'page-owner-dashboard']) {
    assert.ok(html.includes(`id="${id}"`), `missing ${id}`);
  }
  const productsStart = html.indexOf('<div id="page-merchant-products"');
  const productsEnd = html.indexOf('<div id="page-merchant-orders"', productsStart);
  const products = html.slice(productsStart, productsEnd);
  assert.ok(products.includes('data-mp-view="list"'));
  assert.doesNotMatch(products, /data-mo-view=/);
});

test('Orders header follows the reference icon direction and preserves the merchant tab bar', () => {
  assert.match(html, /#page-merchant-orders \.merchant-app-header\{direction:ltr;/);
  assert.match(html, /headerButtons\[0\]\.hidden=view==='dashboard'/);
  assert.match(html, /headerButtons\[1\]\.querySelector\('i'\)\.className=view==='dashboard'\?'fa-solid fa-store':'fa-solid fa-arrow-right'/);
  assert.match(html, /body:has\(#page-merchant-orders\.active\) #merchantNav button\.active\{color:#f58216;/);
});
