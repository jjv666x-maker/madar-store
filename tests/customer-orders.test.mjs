import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const ordersPage = html.match(/<div id="page-account-orders"[\s\S]*?<\/div>\s*<div id="page-account-order-details"[\s\S]*?<\/div>\s*<!-- ================= صفحة عناوين التوصيل/)?.[0] || '';
const accountOrderCode = html.slice(html.indexOf('function clearlySyntheticOrder'), html.indexOf('async function confirmRealOrder'));

test('customer order screens contain no hardcoded sample purchases', () => {
  assert.ok(ordersPage.includes('accountOrdersList'));
  assert.ok(ordersPage.includes('accountOrderDetailsContent'));
  assert.doesNotMatch(ordersPage, /طلب توضيحي|كمامات طبية عالية الجودة|قفازات طبية|معقم يدين|account-mask\.jpg|\(مثال\)/);
});

test('customer order history reads only the authenticated user scope', () => {
  assert.match(accountOrderCode, /from\('orders'\)[\s\S]*?select\('id,order_number,total_price,status,created_at,items'\)[\s\S]*?\.eq\('customer_id', user\.id\)[\s\S]*?\.order\('created_at'/);
  assert.match(accountOrderCode, /\.eq\('id', selectedAccountOrderId\)[\s\S]*?\.eq\('customer_id', user\.id\)[\s\S]*?\.maybeSingle\(\)/);
  assert.match(accountOrderCode, /clearlySyntheticOrder\(order\)/);
  assert.match(accountOrderCode, /textContent\s*=/);
  assert.doesNotMatch(accountOrderCode, /\.insert\(|\.update\(|\.delete\(|innerHTML/);
});

test('known TEST order numbers are not presented as customer purchases', () => {
  const source = accountOrderCode.match(/function clearlySyntheticOrder\(order\)\s*\{[\s\S]*?\n        \}/)?.[0];
  assert.ok(source, 'synthetic-order guard is present');
  const clearlySyntheticOrder = new Function(`${source}; return clearlySyntheticOrder;`)();
  assert.equal(clearlySyntheticOrder({order_number:'TEST-123'}), true);
  assert.equal(clearlySyntheticOrder({order_number:'test_123'}), true);
  assert.equal(clearlySyntheticOrder({order_number:'MAD-123'}), false);
});
