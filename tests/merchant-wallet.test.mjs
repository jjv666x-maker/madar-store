import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { calculateMerchantWallet, loadMerchantWallet } = require('../merchant-wallet.js');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const source = await readFile(new URL('../merchant-wallet.js', import.meta.url), 'utf8');
const start = html.indexOf('<div id="page-merchant-wallet"');
const end = html.indexOf('<div id="page-merchant-account"', start);
const wallet = html.slice(start, end);

function fakeDocument() {
  const elements = {};
  for (const id of [
    'merchant-wallet-status', 'merchant-wallet-gross', 'merchant-wallet-order-count',
    'merchant-wallet-commission', 'merchant-wallet-net', 'merchant-wallet-commission-label',
    'merchant-wallet-list', 'merchant-wallet-empty'
  ]) {
    elements[id] = {
      textContent: '',
      innerHTML: '',
      hidden: false,
      classList: { add() {}, remove() {} }
    };
  }
  return { elements, getElementById(id) { return elements[id] || null; } };
}

function fakeClient({ user = { id: 'merchant-user-1' }, merchant = null, orders = [] } = {}) {
  const trace = [];
  const query = {
    select(columns) { trace.push(['select', columns]); return query; },
    eq(column, value) { trace.push(['eq', column, value]); return query; },
    async maybeSingle() { trace.push(['maybeSingle']); return { data: merchant, error: null }; }
  };
  return {
    trace,
    client: {
      auth: { async getSession() { trace.push(['getSession']); return { data: { session: user ? { user } : null }, error: null }; } },
      from(table) { trace.push(['from', table]); return query; },
      async rpc(name) { trace.push(['rpc', name]); return { data: orders, error: null }; }
    }
  };
}

test('wallet derives gross, commission and estimated net only from scoped merchant orders', () => {
  const summary = calculateMerchantWallet([
    { merchant_total: 10000, status: 'بانتظار التأكيد' },
    { merchant_total: '5000.25', status: 'قيد التجهيز' }
  ], 10);
  assert.equal(summary.orderCount, 2);
  assert.equal(summary.gross, 15000.25);
  assert.equal(summary.commission, 1500.025);
  assert.equal(summary.net, 13500.225);
  assert.equal(summary.commissionPercent, 10);
});

test('wallet leaves commission and net unavailable when the owner has not set a rate', () => {
  const summary = calculateMerchantWallet([{ merchant_total: 20000 }], null);
  assert.equal(summary.gross, 20000);
  assert.equal(summary.commission, null);
  assert.equal(summary.net, null);
  assert.equal(summary.commissionPercent, null);
});

test('wallet page loads the linked merchant and scoped orders without demo finance values', async () => {
  const doc = fakeDocument();
  const { client, trace } = fakeClient({
    merchant: { id: 'store-1', auth_user_id: 'merchant-user-1', store_name: 'متجر MADAR الحقيقي', status: 'active', commission_percent: 10 },
    orders: [{ id: 1, order_number: 'MD-TEST-1', merchant_total: 10000, status: 'قيد التجهيز', created_at: '2026-11-20T00:00:00Z' }]
  });
  await loadMerchantWallet(client, doc);
  assert.equal(doc.elements['merchant-wallet-gross'].textContent, '10,000 د.ع');
  assert.equal(doc.elements['merchant-wallet-commission'].textContent, '1,000 د.ع');
  assert.equal(doc.elements['merchant-wallet-net'].textContent, '9,000 د.ع');
  assert.match(doc.elements['merchant-wallet-list'].innerHTML, /MD-TEST-1/);
  assert.match(doc.elements['merchant-wallet-status'].textContent, /متجر MADAR الحقيقي/);
  assert.deepEqual(trace.slice(0, 5), [['getSession'], ['from', 'madar_merchants'], ['select', 'id,store_name,status,commission_percent'], ['eq', 'auth_user_id', 'merchant-user-1'], ['eq', 'status', 'active']]);
  assert.ok(trace.some(([name, value]) => name === 'rpc' && value === 'madar_merchant_orders'));
  assert.doesNotMatch(source, /madar_merchant_settlements|rpc\(['"]madar_.*withdraw|rpc\(['"]madar_.*payment|createPayment/);
});

test('wallet HTML exposes real reserve totals and a disabled withdrawal action', () => {
  for (const id of [
    'merchant-wallet-status', 'merchant-wallet-gross', 'merchant-wallet-order-count',
    'merchant-wallet-commission', 'merchant-wallet-net', 'merchant-wallet-commission-label',
    'merchant-wallet-list', 'merchant-wallet-empty'
  ]) assert.ok(wallet.includes(`id="${id}"`), id);
  assert.match(wallet, /طلب سحب — غير متاح/);
  assert.match(wallet, /disabled/);
  assert.doesNotMatch(wallet, /850,000|3,010,000|2,160,000|رصيد نموذجي|سجل معاملات نموذجي|760,000|150,000/);
  assert.ok(html.includes('if (pageId === \'page-merchant-wallet\') window.loadMerchantWallet?.(roleClients.merchant);'));
  assert.ok(html.includes('merchant-wallet.js'));
});
