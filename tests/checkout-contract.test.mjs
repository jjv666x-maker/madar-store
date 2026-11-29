import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('checkout reads published catalog and invokes only real order endpoint', () => {
  assert.match(html, /from\('products'\)[\s\S]*?eq\('is_published', true\)/);
  assert.match(html, /functions\.invoke\('create-real-order'/);
  assert.match(html, /auth\.signUp\(\{ email, password/);
  assert.match(html, /auth\.signInWithPassword\(\{ email, password \}/);
  assert.match(html, /customerOrderAddress/);
  assert.match(html, /customerOrderPhone/);
  assert.match(html, /customerOrderName/);
  assert.match(html, /body:\s*\{\s*request_id:\s*requestId,\s*items:\s*requestedItems,\s*customer\s*\}/);
  assert.doesNotMatch(html, /functions\.invoke\('create-test-order'/);
  assert.doesNotMatch(html, /customer_name:\s*['"]TEST/);
});

test('checkout does not add an invented delivery fee to total', () => {
  assert.doesNotMatch(html, /DELIVERY_FEE\s*=\s*6046/);
  assert.match(html, /المجموع قبل التوصيل/);
});
