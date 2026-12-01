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

test('owner merchant overview has one clear screen title and a distinct summary heading', () => {
  assert.equal((ownerMerchants.match(/id="owner-merchants-title">إدارة التجار/g) || []).length, 1);
  assert.match(ownerMerchants, /<h1>نظرة عامة<\/h1>/);
  assert.match(ownerMerchants, /ملخص السجلات المحفوظة في منصة MADAR/);
  assert.match(ownerMerchants, /data-merchant-tab="overview"/);
});

test('owner dashboard activity remains sourced from saved records and wraps date/status on phones', () => {
  assert.match(merchant, /if\(state\.activity\.length\)\{\s*el\.className='merchant-admin-activity-list'/);
  assert.match(merchant, /el\.className='merchant-admin-empty'/);
  assert.match(merchant, /new Date\(x\.occurred_at\)\.toLocaleString\('ar-IQ'\)/);
  assert.match(layoutRules, /\.owner-merchants-module \.merchant-admin-activity-list\{display:flex;flex-direction:column;align-items:stretch/);
  assert.match(layoutRules, /\.owner-merchants-module \.merchant-admin-activity-row\{display:grid/);
  assert.match(layoutRules, /grid-template-columns:24px minmax\(0,1fr\)/);
  assert.match(layoutRules, /time\{grid-column:2;min-width:0;font-size:11px;line-height:1\.5;white-space:normal;overflow-wrap:anywhere\}/);
  assert.match(layoutRules, /@media\(max-width:360px\)/);
  assert.match(ownerMerchants, /إجراءات مسجلة في قاعدة البيانات/);
});

test('dashboard keeps true settlement qualification and existing navigation/actions', () => {
  assert.match(ownerMerchants, /من سجلات التسويات المحفوظة/);
  assert.match(merchant, /المبيعات من فترات التسوية فقط/);
  for (const tab of ['overview','merchants','applications','profile','products','settlements']) {
    assert.match(ownerMerchants, new RegExp(`data-merchant-tab="${tab}"`));
  }
  assert.match(ownerMerchants, /onclick="closeOwnerMerchants\(\)"/);
  assert.match(ownerMerchants, /onclick="loadOwnerMerchants\(\)"/);
  assert.match(merchant, /classList\.add\('owner-merchants-open'\)/);
  assert.match(merchant, /classList\.remove\('owner-merchants-open'\)/);
  assert.match(layoutRules, /\.owner-dashboard-page\.owner-merchants-open \.owner-dashboard-content\{padding-bottom:24px\}/);
  assert.match(layoutRules, /\.owner-merchants-module\{min-height:0;overflow-x:clip/);
  assert.match(layoutRules, /\.owner-merchants-module \.merchant-admin-card-heading span\{max-width:100%;font-size:11px/);
});
