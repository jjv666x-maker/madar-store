import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
const merchant = await readFile(new URL('../merchant-admin.js', import.meta.url), 'utf8');
const moduleStart = html.indexOf('<section id="owner-merchants-module"');
const moduleEnd = html.indexOf('<section id="owner-orders-module"', moduleStart);
const ownerMerchants = html.slice(moduleStart, moduleEnd);
const layoutRules = css.slice(css.indexOf('/* Owner merchant dashboard: prevent repeated heading'));

test('owner merchants section matches the approved merchant dashboard design', () => {
  assert.equal((ownerMerchants.match(/id="owner-merchants-title">لوحة التاجر/g) || []).length, 1);
  for (const text of ['متجر الأمل الطبي','images/merchant-store.jpg','تاجر معتمد','4.8','fa-circle-check','fa-crown','fa-star']) {
    assert.ok(ownerMerchants.includes(text), `missing ${text}`);
  }
  for (const text of ['المبيعات','12,850','د.ع','الطلبات','156','طلب','المنتجات','48','منتج']) {
    assert.ok(ownerMerchants.includes(text), `missing stat ${text}`);
  }
  for (const text of ['أداء متجرك هذا الشهر','+18%','fa-arrow-up','md-perf-chart']) {
    assert.ok(ownerMerchants.includes(text), `missing performance ${text}`);
  }
  for (const text of ['منتجاتي','طلباتي','إحصائياتي','عروضي','التقييمات','الدعم']) {
    assert.ok(ownerMerchants.includes(text), `missing action ${text}`);
  }
  for (const text of ['كن أفضل مع MADAR','احصل على مزايا التاجر المميز']) {
    assert.ok(ownerMerchants.includes(text), `missing banner ${text}`);
  }
});

test('owner merchants quick actions keep the existing routing and the old admin header is gone', () => {
  assert.doesNotMatch(ownerMerchants, /إدارة التجار/);
  assert.doesNotMatch(ownerMerchants, /merchant-admin-tabs/);
  assert.doesNotMatch(ownerMerchants, /نظرة عامة/);
  assert.match(ownerMerchants, /onclick="closeOwnerMerchants\(\)"/);
  assert.match(ownerMerchants, /onclick="openOwnerOrders\(\)"/);
  assert.match(ownerMerchants, /onclick="openOwnerNotifications\(\)"/);
  assert.match(html, /data-owner-section="owner-requests" onclick="openOwnerMerchants\(\)"/);
});

test('owner merchants section keeps the hidden data hosts so the existing module script stays intact', () => {
  for (const id of ['merchant-admin-status','merchant-admin-metrics','merchant-admin-chart','merchant-admin-activity','merchant-admin-list','merchant-app-list','merchant-product-list','merchant-settlement-metrics','merchant-settlement-list','merchant-profile-content','merchant-admin-detail','merchant-admin-detail-body']) {
    assert.ok(ownerMerchants.includes(`id="${id}"`), `missing host id ${id}`);
  }
  assert.match(merchant, /window\.openOwnerMerchants = async function\(\)/);
  assert.match(merchant, /window\.closeOwnerMerchants = function\(\)/);
  assert.match(merchant, /classList\.add\('owner-merchants-open'\)/);
  assert.match(merchant, /classList\.remove\('owner-merchants-open'\)/);
});

test('dashboard activity remains sourced from saved records and wraps date/status on phones', () => {
  assert.match(merchant, /if\(state\.activity\.length\)\{\s*el\.className='merchant-admin-activity-list'/);
  assert.match(merchant, /el\.className='merchant-admin-empty'/);
  assert.match(merchant, /new Date\(x\.occurred_at\)\.toLocaleString\('ar-IQ'\)/);
  assert.match(layoutRules, /\.owner-merchants-module \.merchant-admin-activity-list\{display:flex;flex-direction:column;align-items:stretch/);
  assert.match(layoutRules, /\.owner-merchants-module \.merchant-admin-activity-row\{display:grid/);
  assert.match(layoutRules, /grid-template-columns:24px minmax\(0,1fr\)/);
  assert.match(layoutRules, /time\{grid-column:2;min-width:0;font-size:11px;line-height:1\.5;white-space:normal;overflow-wrap:anywhere\}/);
  assert.match(layoutRules, /@media\(max-width:360px\)/);
});

test('dashboard keeps true settlement qualification and existing navigation actions', () => {
  assert.match(merchant, /المبيعات من فترات التسوية فقط/);
  assert.match(layoutRules, /\.owner-dashboard-page\.owner-merchants-open \.owner-dashboard-content\{padding-bottom:24px\}/);
  assert.match(layoutRules, /\.owner-merchants-module\{min-height:0;overflow-x:clip/);
  assert.match(layoutRules, /\.owner-merchants-module \.merchant-admin-card-heading span\{max-width:100%;font-size:11px/);
});
