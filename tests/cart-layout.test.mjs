import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('cart-only layout clears the floating role switcher and gives controls mobile tap targets', () => {
  assert.match(css, /body:has\(#page-cart\.active\) \.madar-role-switcher\s*\{\s*display:none !important;/);
  assert.match(css, /#page-cart \.cart-item\s*\{[^}]*display:grid;[^}]*grid-template-columns:64px minmax\(0,1fr\) auto 34px/s);
  assert.match(css, /#page-cart \.cart-item-qty button,[\s\S]*?#page-cart \.remove-item\s*\{[^}]*width:34px;[^}]*height:34px;[^}]*touch-action:manipulation;/);
  assert.match(css, /@media \(max-width:380px\)\s*\{\s*#page-cart \.cart-item\s*\{\s*grid-template-columns:54px minmax\(0,1fr\) auto 30px;/);
  assert.match(html, /onclick="changeCartQty\(\$\{index\}, -1\)"/);
  assert.match(html, /onclick="changeCartQty\(\$\{index\}, 1\)"/);
  assert.match(html, /onclick="removeFromCart\(\$\{index\}\)"/);
});

test('only the home active-store fallback receives the circular logo treatment', () => {
  assert.match(css, /#page-home \.store-card > \.customer-store-image-fallback\s*\{[^}]*border-radius:50%/s);
  assert.doesNotMatch(css, /#page-stores-main \.store-card-large > \.customer-store-image-fallback\s*\{[^}]*border-radius:50%/s);
});
