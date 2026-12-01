import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const systems = require('../madar-systems.js');
const wallet = require('../merchant-wallet.js');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261201140000_madar_seven_systems.sql', import.meta.url), 'utf8');

test('escrow stays disabled without a payment gateway', () => {
  const result = systems.escrowStatusForOrder('قيد التجهيز', false);
  assert.equal(result.status, 'DISABLED');
  assert.equal(result.held, false);
  assert.match(result.label, /غير مفعّل/);
  assert.ok(systems.ESCROW_STATUSES.includes('DISABLED'));
});

test('inventory ledger calculates available from buckets and movements', () => {
  assert.equal(systems.inventoryAvailable({ onHand: 10, reserved: 3, damaged: 1, safety: 2 }), 4);
  const m = systems.availableFromMovements([
    { type: 'RESTOCK', qty: 10 },
    { type: 'RESERVE', qty: 3 },
    { type: 'RETURN', qty: 1 }
  ]);
  assert.equal(m.available, 7);
  assert.equal(m.quarantine, 1);
  assert.throws(() => systems.availableFromMovements([{ type: 'BOGUS', qty: 1 }]));
  assert.deepEqual(systems.validateReservation(5, 2, '34bd6e4d-394c-418e-b97c-928cd7d63e1d'), { ok: true, ttlMinutes: 30, requestId: '34bd6e4d-394c-418e-b97c-928cd7d63e1d' });
  assert.throws(() => systems.validateReservation(1, 2, '34bd6e4d-394c-418e-b97c-928cd7d63e1d'));
});

test('RBAC+ABAC blocks merchant A from merchant B and customers from others orders', () => {
  assert.deepEqual(systems.canAccess({ role: 'merchant', merchantId: 'A' }, { merchantId: 'B' }), { allowed: false, reason: 'تاجر A لا يرى بيانات تاجر B.' });
  assert.equal(systems.canAccess({ role: 'merchant', merchantId: 'A' }, { merchantId: 'A' }).allowed, true);
  assert.equal(systems.canAccess({ role: 'customer', userId: 'u1' }, { customerId: 'u2' }).allowed, false);
  assert.equal(systems.canAccess({ role: 'owner' }, { financial: true }).needsAudit, true);
  assert.equal(systems.canAccess({ role: 'unknown' }, {}).allowed, false);
});

test('merchant health returns unavailable for few orders and bands by real cancel rate', () => {
  assert.equal(systems.merchantHealth([{ status: 'مكتمل' }]).score, null);
  const unhealthy = systems.merchantHealth([
    { status: 'مكتمل' }, { status: 'مكتمل' }, { status: 'مكتمل' }, { status: 'مكتمل' }, { status: 'ملغي' }
  ]);
  assert.equal(unhealthy.total, 5);
  assert.equal(unhealthy.band, 'غير صحي');
  const healthy = systems.merchantHealth([
    { status: 'مكتمل' }, { status: 'مكتمل' }, { status: 'مكتمل' }, { status: 'مكتمل' }, { status: 'مكتمل' }
  ]);
  assert.equal(healthy.band, 'صحي');
});

test('wallet health matches systems health (no invented scores)', () => {
  const orders = [{ status: 'مكتمل' }, { status: 'مكتمل' }, { status: 'مكتمل' }, { status: 'مكتمل' }, { status: 'مكتمل' }];
  assert.deepEqual(wallet.calculateMerchantHealth(orders), systems.merchantHealth(orders));
  assert.equal(wallet.calculateMerchantHealth([{ status: 'مكتمل' }]).score, null);
});

test('ratings require delivered order and bayesian average shrinks small samples', () => {
  assert.equal(systems.canRate({ status: 'قيد التجهيز' }, false).allowed, false);
  assert.equal(systems.canRate({ status: 'تم التوصيل' }, false).allowed, true);
  assert.equal(systems.canRate({ status: 'مكتمل' }, true).allowed, false);
  assert.equal(systems.bayesianAverage([]), null);
  assert.equal(systems.bayesianAverage([5, 5, 5, 5, 5]), 4);
  assert.ok(systems.bayesianAverage([5, 5, 5, 5, 5]) < 5);
});

test('daily stage maps real order statuses', () => {
  assert.deepEqual(systems.dailyStage('بانتظار التأكيد'), { stage: 'قبل البيع', label: 'بانتظار تأكيد التاجر' });
  assert.equal(systems.dailyStage('قيد التجهيز').stage, 'أثناء البيع');
  assert.equal(systems.dailyStage('مكتمل').stage, 'بعد البيع');
  assert.equal(systems.dailyStage('نزاع مفتوح').stage, 'عند المشكلة');
});

test('financial ledger stays disabled without payment and never deletes', () => {
  const result = systems.financialEntries({ total_price: 10000 }, 10, false);
  assert.equal(result.disabled, true);
  assert.deepEqual(result.entries, []);
  assert.match(migration, /entry_type in \('capture','escrow_hold','fee','payout','refund'\)/);
  assert.doesNotMatch(migration, /for delete/i);
});

test('published wallet page shows honest seven-system labels', () => {
  for (const id of ['merchant-health-score', 'merchant-health-band', 'merchant-protect-note', 'merchant-ledger-note']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(html, /MADAR Protect — ضمان الدفع معطل/);
  assert.match(html, /لا تُحجز أموال ولا تُطلق/);
  assert.ok(html.includes('madar-systems.js'));
});

test('migration covers ledger, ratings and audit without live claims', () => {
  for (const table of ['madar_inventory_movements', 'madar_financial_ledger_entries', 'madar_order_ratings', 'madar_audit_log']) {
    assert.ok(migration.includes(table), table);
  }
  assert.match(migration, /prepared only, NOT applied/i);
  assert.ok(migration.includes("escrow_status"));
});
