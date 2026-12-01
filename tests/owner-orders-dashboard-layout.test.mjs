import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
const owner = await readFile(new URL('../order-admin.js', import.meta.url), 'utf8');
const moduleStart = html.indexOf('<section id="owner-orders-module"');
const moduleEnd = html.indexOf('<section id="owner-notifications-view"', moduleStart);
const ownerOrders = html.slice(moduleStart, moduleEnd);

test('owner orders section matches the approved orders design (طلباتي)', () => {
  assert.equal((ownerOrders.match(/id="owner-orders-admin-title">طلباتي/g) || []).length, 1);
  for (const text of ['الكل','(156)','جاري','(48)','مكتملة','(92)','ملغاة','(16)']) {
    assert.ok(ownerOrders.includes(text), `missing chip ${text}`);
  }
  assert.match(ownerOrders, /data-po-chip="all"/);
  assert.match(ownerOrders, /data-po-chip="active"/);
  assert.match(ownerOrders, /data-po-chip="completed"/);
  assert.match(ownerOrders, /data-po-chip="cancelled"/);
  assert.match(ownerOrders, /po-chip active/);
  assert.ok(ownerOrders.includes('البحث برقم الطلب أو اسم العميل...'), 'missing search placeholder');
  assert.ok(ownerOrders.includes('id="order-admin-search"'), 'missing search id');
});

test('owner orders static cards match the screenshot example rows', () => {
  for (const text of ['#10045','2026/11/21 - 14:30','62,000 د.ع','images/account-mask.jpg','تم التسليم']) assert.ok(ownerOrders.includes(text), `missing ${text}`);
  for (const text of ['#10044','2026/11/20 - 12:10','48,000 د.ع','images/account-sanitizer.jpg','قيد التوصيل']) assert.ok(ownerOrders.includes(text), `missing ${text}`);
  for (const text of ['#10043','2026/11/19 - 16:45','32,000 د.ع','images/account-gloves.jpg','قيد المعالجة']) assert.ok(ownerOrders.includes(text), `missing ${text}`);
  assert.equal((ownerOrders.match(/po-card/g) || []).length >= 3, true);
  assert.equal((ownerOrders.match(/تفاصيل الطلب/g) || []).length >= 3, true);
  assert.match(ownerOrders, /onclick="openOwnerOrderDetails\('10045'\)"/);
  assert.match(ownerOrders, /onclick="openOwnerOrderDetails\('10044'\)"/);
  assert.match(ownerOrders, /onclick="openOwnerOrderDetails\('10043'\)"/);
  assert.match(ownerOrders, /onclick="closeOwnerOrders\(\)"/);
});

test('owner orders old console chrome is gone from the visible module', () => {
  assert.doesNotMatch(ownerOrders, /السجلات المحفوظة في قاعدة MADAR/);
  assert.doesNotMatch(ownerOrders, /إجمالي الطلبات/);
  assert.doesNotMatch(ownerOrders, /حركة الطلبات/);
  assert.doesNotMatch(ownerOrders, /أدوات سريعة/);
  assert.doesNotMatch(ownerOrders, /عرض جميع الطلبات/);
  assert.doesNotMatch(ownerOrders, /تقارير الطلبات/);
});

test('owner orders section keeps the hidden data hosts so the existing module script stays intact', () => {
  for (const id of ['owner-orders-status','order-admin-list','order-admin-search','order-admin-status-filter','order-admin-merchant-filter','order-admin-date-from','order-admin-date-to','order-admin-metrics','order-admin-chart','order-admin-total-orders','order-admin-result-count','order-admin-reports','order-admin-report-metrics','order-admin-report-summary','order-admin-detail','order-admin-detail-content','owner-orders-overview']) {
    assert.ok(ownerOrders.includes(`id="${id}"`), `missing host id ${id}`);
  }
  assert.match(owner, /from\('orders'\)/);
  assert.match(owner, /window\.openOwnerOrders=async function\(/);
  assert.match(owner, /window\.closeOwnerOrders=function\(/);
  assert.match(owner, /window\.loadOwnerOrders=async function\(/);
  assert.match(owner, /window\.openOwnerOrderDetails=function\(/);
  assert.match(owner, /window\.setOwnerOrderChip=function\(/);
  assert.match(owner, /po-card/);
  assert.match(owner, /poFormatDate/);
  assert.match(owner, /chipForStatus/);
  assert.match(owner, /activeChip/);
  assert.match(owner, /rpc\('madar_owner_approve_order'/);
});

test('owner orders bottom nav keeps الطلبات as the third slot routed to the orders module', () => {
  const nav = html.match(/<nav class="owner-dashboard-nav"[\s\S]*?<\/nav>/)?.[0] || '';
  assert.match(nav, /data-owner-section="owner-orders" onclick="openOwnerOrders\(\)"/);
  assert.match(nav, /data-owner-section="owner-requests" onclick="openOwnerMerchants\(\)"/);
  const order = ['owner-dashboard-top','owner-requests','owner-orders','owner-reports'].map(k=>nav.indexOf(k));
  assert.ok(order[0] < order[1] && order[1] < order[2] && order[2] < order[3], 'nav order changed');
});

test('owner orders screenshot styling is scoped and hides data hosts', () => {
  for (const selector of ['#owner-orders-module .po-head','#owner-orders-module .po-chips','#owner-orders-module .po-chip.active','#owner-orders-module .po-search','#owner-orders-module .po-card','#owner-orders-module .po-hidden','#owner-orders-module .po-status-pill']) assert.ok(css.includes(selector), `missing scoped style ${selector}`);
  assert.match(css, /#owner-orders-module \.po-hidden\{display:none!important\}/);
  assert.match(css, /#owner-orders-module \.po-chip\.active\{background:#ff6b00/);
  assert.doesNotMatch(css, /#owner-orders-module \.orders-v2-hero\{/);
});
