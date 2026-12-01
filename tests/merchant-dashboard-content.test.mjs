import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
const start = html.indexOf('<div id="page-merchant-home"');
const end = html.indexOf('<div id="page-merchant-products"', start);
const page = html.slice(start, end);
const styleStart = css.indexOf('/* Merchant home dashboard: clearer hierarchy and metric explanations. */');
const dashboardCss = css.slice(styleStart);

test('merchant dashboard explains live metrics and preserves their data bindings', () => {
  assert.ok(start >= 0 && end > start);
  assert.match(page, /id="merchant-home-order-count"/);
  assert.match(page, /طلبات المنشورة من متجرك|طلبات[\s\S]{0,100}منتجات منشورة من متجرك/);
  assert.match(page, /id="merchant-home-product-count"[\s\S]*?المنتجات المسجّلة[\s\S]*?بجميع حالات النشر/);
  assert.match(page, /id="merchant-home-pending-count"[\s\S]*?بانتظار تأكيدك[\s\S]*?طلبات تحتاج مراجعتك/);
  assert.doesNotMatch(page, /1,250,000|أحمد محمد|125,000 د\.ع|توصيل خلال|أرباح اليوم/);
  assert.match(html, /document\.getElementById\('merchant-home-order-count'\)\.textContent=String\(list\.length\)/);
  assert.match(html, /document\.getElementById\('merchant-home-pending-count'\)\.textContent=String\(list\.filter\(x=>x\.status==='بانتظار التأكيد'\)\.length\)/);
  assert.match(html, /document\.getElementById\('merchant-home-product-count'\)\.textContent=String\(productCount\?\?0\)/);
});

test('merchant dashboard actions stay linked to existing product and order screens', () => {
  assert.match(page, /onclick="navigateTo\('page-merchant-products'\)"/);
  assert.match(page, /إدارة المنتجات[\s\S]*?أضف منتجاتك وراجع حالتها/);
  assert.match(page, /onclick="navigateTo\('page-merchant-orders'\)"/);
  assert.match(page, /مراجعة الطلبات[\s\S]*?افتح طلبات متجرك وحدّث الحالات المتاحة/);
  assert.match(page, /الدفع والتوصيل غير مفعّلين؛ لذلك لا تُعرض أرباح أو حالة توصيل/);
});

test('dashboard layout styling stays scoped and adapts to narrow phones', () => {
  assert.ok(styleStart >= 0);
  assert.doesNotMatch(dashboardCss, /(^|\n)\.(merchant-[^{]+|page|body|button)\s*\{/);
  assert.match(dashboardCss, /#page-merchant-home/);
  assert.match(dashboardCss, /@media\s*\(max-width:\s*380px\)/);
  assert.match(page, /aria-labelledby="merchant-home-summary-title"/);
  assert.match(page, /aria-labelledby="merchant-home-actions-title"/);
});
