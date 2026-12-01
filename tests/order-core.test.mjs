import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOrderSnapshot, canonicalizeItems, priceToMinorUnits, validateDeliveryDetails } from '../supabase/functions/create-real-order/order-core.mjs';

const id1 = '34bd6e4d-394c-418e-b97c-928cd7d63e1d';
const id2 = '34bd6e4d-394c-418e-b97c-928cd7d63e2d';

test('canonicalizes UUID items and merges duplicate product quantities', () => {
  assert.deepEqual(canonicalizeItems([{ product_id: id1.toUpperCase(), qty: 2 }, { product_id: id1, qty: 3 }]), [{ product_id: id1, qty: 5 }]);
});

test('rejects numeric IDs, malformed UUIDs, empty carts and invalid quantities', () => {
  for (const items of [[], [{ product_id: 1, qty: 1 }], [{ product_id: id1, qty: 0 }], [{ product_id: id1, qty: 1.2 }], [{ product_id: id1, qty: 100 }]]) {
    assert.throws(() => canonicalizeItems(items));
  }
});

test('calculates snapshot prices from product rows using integer minor units', () => {
  const normalized = canonicalizeItems([{ product_id: id1, qty: 2 }, { product_id: id2, qty: 1 }]);
  const result = buildOrderSnapshot(normalized, new Map([
    [id1, { id: id1, name: 'A', price_iqd: '15000.25', is_published: true }],
    [id2, { id: id2, name: 'B', price_iqd: '999.90', is_published: true }],
  ]));
  assert.equal(result.total_price, '31000.40');
});

test('linked merchant stock rejects out-of-stock and over-quantity order items', () => {
  const product = { id: id1, name: 'A', price_iqd: '15000.00', is_published: true, merchant_product_id: id1 };
  const stock = new Map([[id1.toUpperCase(), 2]]);
  assert.throws(
    () => buildOrderSnapshot([{ product_id: id1, qty: 3 }], new Map([[id1, product]]), stock),
    /الكمية المطلوبة غير متوفرة/
  );
  assert.equal(buildOrderSnapshot([{ product_id: id1, qty: 2 }], new Map([[id1, product]]), stock).total_price, '30000.00');
  assert.equal(buildOrderSnapshot([{ product_id: id1, qty: 1 }], new Map([[id1, { ...product, merchant_product_id: null }]])).total_price, '15000.00');
});

test('rejects unpublished/missing products and invalid prices', () => {
  assert.throws(() => buildOrderSnapshot([{ product_id: id1, qty: 1 }], new Map([[id1, { name: 'A', price_iqd: '1.00', is_published: false }]])));
  assert.throws(() => priceToMinorUnits('1.001'));
  assert.throws(() => priceToMinorUnits('-10'));
});

test('validates and trims customer delivery data before persistence', () => {
  assert.deepEqual(validateDeliveryDetails({ name: '  Sara H  ', phone: '+964 770-123-4567', address: '  Mosul, Al-Majmua, Street 2  ' }), { name: 'Sara H', phone: '+964 770-123-4567', address: 'Mosul, Al-Majmua, Street 2' });
  for (const customer of [null, { name: 'A', phone: '1234567', address: 'Street 1' }, { name: 'Sara', phone: '123', address: 'Street 1' }, { name: 'Sara', phone: '+9641234567', address: 'x' }]) {
    assert.throws(() => validateDeliveryDetails(customer));
  }
});
