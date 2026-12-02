import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('customer home has circular category row once and sections grid of 8 distinct tiles', () => {
  const circularCount = (html.match(/class="madar-circular-row"/g) || []).length;
  assert.equal(circularCount, 1, 'circular row appears once');
  // old duplicate categories block removed
  assert.doesNotMatch(html, /<div class="categories">/);
  const tiles = [...html.matchAll(/class="madar-tile" onclick="openMadarSection\('([^']+)'\)/g)].map(m => m[1]);
  assert.deepEqual(tiles, ['stores', 'cars', 'motorcycles', 'realestate', 'phones', 'fashion', 'beauty', 'furniture']);
});

test('bottom nav untouched: five items with original labels/order', () => {
  const nav = html.slice(html.indexOf('<nav class="bottom-nav"'), html.indexOf('</nav>', html.indexOf('<nav class="bottom-nav"')));
  const labels = [...nav.matchAll(/<span>([^<]+)<\/span>/g)].map(m => m[1]);
  assert.deepEqual(labels, ['الرئيسية', 'المتاجر', 'طلباتي', 'حسابي']);
  assert.match(nav, /page-home.*page-stores-main.*page-cart.*page-account-orders.*page-account/s);
});

test('V3 wiring functions exist and use real store data only', () => {
  for (const fn of ['function openMadarSection', 'function formatStoreRelativeTime', 'function renderStoreProductChips', 'function selectStoreProductChip', 'function toggleFollowSelectedStore', 'function updateStoreCardRealData', 'function updateStoreFollowButton']) {
    assert.match(html, new RegExp(fn));
  }
  assert.match(html, /storeCardStats/);
  assert.match(html, /storeCardVerified/);
  assert.match(html, /storeCardCall/);
});

test('no fake numbers, branding or invented offers in customer V3', () => {
  assert.doesNotMatch(html, /3\.44|879\.8K|AHLAN31|Qi Card|سفر بالأقساط|OpenSooq|السوق المفتوح/);
  assert.match(html, /madarPromoSlot/);
  // promo slot stays hidden until real offers exist
  assert.match(html, /id="madarPromoSlot"[^>]*hidden/);
});

test('owner merchant and orders sections preserved', () => {
  assert.match(html, /id="owner-merchants-module"/);
  assert.match(html, /id="owner-orders-module"/);
});
