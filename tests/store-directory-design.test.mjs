import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
const section = (id, nextId) => html.slice(html.indexOf(`<div id="${id}"`), html.indexOf(`<div id="${nextId}"`, html.indexOf(`<div id="${id}"`)));
const stores = section('page-stores-main', 'page-store-details');

test('stores directory header matches the approved list reference', () => {
  assert.match(stores, /header-rtl-badge/);
  assert.match(stores, />RTL</);
  assert.match(stores, /اكتشف أفضل المتاجر القريبة منك/);
  assert.match(stores, /متاجر نشطة/);
  assert.match(stores, /عرض الكل/);
  assert.match(stores, /storeCategoryTabs/);
  assert.match(stores, /storesDirectory/);
});

test('stores directory cards stay real-data only and match the white-card design', () => {
  assert.match(html, /function renderStoreCategoryCard\(store\)/);
  assert.match(html, /store-card-logo/);
  assert.match(html, /store-card-name/);
  assert.match(html, /store-card-category/);
  assert.match(html, /store-card-meta/);
  assert.match(html, /store-card-view/);
  assert.match(html, /منتج منشور/);
  assert.match(html, /عرض المتجر/);
  assert.match(css, /\.customer-store-directory \.store-card-large\s*\{[^}]*background:\s*#fff/s);
  assert.match(css, /\.customer-store-directory \.cat-tab\.active\s*\{[^}]*background:\s*var\(--store-orange\)/s);
  assert.match(css, /\.customer-store-directory \.store-card-large \.store-card-logo\s*\{[^}]*border-radius:\s*50%/s);
  assert.match(css, /\.customer-store-directory \.store-card-large \.store-card-view\s*\{[^}]*background:\s*var\(--store-orange\)/s);
  assert.match(css, /body:has\(#page-stores-main\.active\) \.madar-role-switcher/);
  assert.match(css, /#bottomNav\.store-context \.nav-item\.active, #bottomNav\.store-context \.nav-item\.active i\s*\{\s*color:\s*#1a2235;/);
});

test('stores directory invents no ratings, prices or fake stores', () => {
  assert.doesNotMatch(stores, /4\.8|4\.7|متجر النور|أميرة الورد/);
  assert.doesNotMatch(stores, /Bakery|Fruits|مخبز المدينة/);
});
