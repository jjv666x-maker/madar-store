import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');

test('published catalog exposes accessible loading skeletons without demo products', () => {
  assert.match(html, /id="productsGrid" aria-live="polite" aria-busy="false"/);
  assert.match(html, /function renderProductsLoading\(\)/);
  assert.match(html, /grid\.dataset\.state = 'loading'/);
  assert.match(html, /product-skeleton-image/);
  assert.match(html, /product-state-sr" role="status"/);
});

test('catalog failure has a scoped retry and never falls back to sample listings', () => {
  assert.match(html, /function retryPublishedProducts\(\)[\s\S]*?return loadPublishedProducts\(\)/);
  assert.match(html, /products-load-error" role="alert"/);
  assert.match(html, /onclick="retryPublishedProducts\(\)"/);
  assert.match(html, /لن نعرض بيانات تجريبية مكان المنتجات الحقيقية/);
});

test('empty catalog and no-match search remain distinct, and motion respects accessibility settings', () => {
  assert.match(html, /لا توجد منتجات منشورة بعد/);
  assert.match(html, /لا توجد منتجات مطابقة للبحث/);
  assert.match(css, /#productsGrid \.product-skeleton/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('published database products are not discarded by an undefined test-cart restore hook', () => {
  assert.doesNotMatch(html, /restorePendingTestCart\s*\(/);
  assert.match(html, /renderProducts\(productsData\);\s*restoreCartLocally\(\);/);
});

test('catalog never presents a Google Search results page as a product photograph', () => {
  const guard = html.match(/function isGoogleSearchProductImage\(value\) \{[\s\S]*?\n        \}/)?.[0];
  assert.ok(guard, 'catalog image guard exists');
  const isGoogleSearchProductImage = runInNewContext(`(${guard})`, {
    URL,
    window: { location: { href: 'https://jjv666x-maker.github.io/madar-store/' } }
  });
  assert.equal(isGoogleSearchProductImage('https://www.google.com/search?q=Yikg'), true);
  assert.equal(isGoogleSearchProductImage('https://cdn.example.com/products/item.jpg'), false);
  assert.match(html, /!isGoogleSearchProductImage\(product\.image\)/);
});
