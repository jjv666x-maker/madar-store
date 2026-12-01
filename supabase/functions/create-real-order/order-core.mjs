export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function canonicalizeItems(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 30) {
    throw new Error('أضف من 1 إلى 30 منتجًا صالحًا.');
  }
  const merged = new Map();
  for (const row of input) {
    if (!row || typeof row.product_id !== 'string' || !UUID_RE.test(row.product_id)) {
      throw new Error('معرّف أحد المنتجات غير صالح.');
    }
    if (!Number.isSafeInteger(row.qty) || row.qty < 1 || row.qty > 99) {
      throw new Error('كمية أحد المنتجات غير صالحة.');
    }
    const id = row.product_id.toLowerCase();
    const qty = (merged.get(id) || 0) + row.qty;
    if (qty > 99) throw new Error('الكمية الإجمالية للمنتج تتجاوز الحد المسموح.');
    merged.set(id, qty);
  }
  return [...merged].map(([product_id, qty]) => ({ product_id, qty })).sort((a, b) => a.product_id.localeCompare(b.product_id));
}

export function priceToMinorUnits(value) {
  const text = String(value);
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(text)) throw new Error('سعر المنتج غير صالح.');
  const [whole, fraction = ''] = text.split('.');
  const cents = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
  if (cents <= 0n) throw new Error('سعر المنتج غير صالح.');
  return cents;
}

export function buildOrderSnapshot(items, productsById, stockByMerchantProductId = new Map()) {
  let total = 0n;
  const stockMap = new Map(
    [...stockByMerchantProductId.entries()].map(([id, value]) => [String(id).toLowerCase(), value])
  );
  const snapshot = items.map(({ product_id, qty }) => {
    const product = productsById.get(product_id);
    if (!product || product.is_published !== true) throw new Error('منتج غير متاح للطلب.');
    const merchantProductId = typeof product.merchant_product_id === 'string'
      ? product.merchant_product_id.toLowerCase()
      : '';
    if (merchantProductId && stockMap.has(merchantProductId)) {
      const stock = stockMap.get(merchantProductId);
      if (!Number.isSafeInteger(stock) || stock < 0) throw new Error('كمية المخزون غير صالحة.');
      if (qty > stock) throw new Error(`الكمية المطلوبة غير متوفرة للمنتج «${String(product.name || 'غير المسمى')}».`);
    }
    const unit = priceToMinorUnits(product.price_iqd);
    const line = unit * BigInt(qty);
    total += line;
    return {
      product_id,
      name: product.name,
      qty,
      unit_price: formatMinorUnits(unit),
      line_total: formatMinorUnits(line),
    };
  });
  return { items: snapshot, total_price: formatMinorUnits(total) };
}

function formatMinorUnits(value) {
  const whole = value / 100n;
  const fraction = String(value % 100n).padStart(2, '0');
  return `${whole}.${fraction}`;
}
export function validateDeliveryDetails(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('بيانات التوصيل غير مكتملة.');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
  const address = typeof input.address === 'string' ? input.address.trim() : '';
  const phoneDigits = phone.replace(/\D/g, '');
  if (name.length < 2 || name.length > 120) throw new Error('اسم المستلم غير صالح.');
  if (phone.length < 7 || phone.length > 30 || phoneDigits.length < 7 || !/^[+0-9()\s.-]+$/.test(phone)) throw new Error('رقم الهاتف غير صالح.');
  if (address.length < 5 || address.length > 500) throw new Error('عنوان التوصيل غير صالح.');
  return { name, phone, address };
}

// --- Inventory ledger (seven-system #2) — append-only movement model ---
export const INVENTORY_MOVEMENT_TYPES = ['RESTOCK', 'RESERVE', 'RELEASE', 'FULFILL', 'RETURN', 'ADJUST'];
export const RESERVE_TTL_MINUTES = 30;

export function inventoryAvailableFromBuckets(buckets) {
  const pick = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const b = buckets || {};
  return Math.max(0, pick(b.onHand) - pick(b.reserved) - pick(b.damaged) - pick(b.safety));
}

export function availableFromMovements(movements) {
  const rows = Array.isArray(movements) ? movements : [];
  let onHand = 0, reserved = 0, damaged = 0, safety = 0, quarantine = 0;
  for (const row of rows) {
    const qty = Number(row && row.qty) || 0;
    const type = String((row && row.type) || '').toUpperCase();
    if (!INVENTORY_MOVEMENT_TYPES.includes(type)) throw new Error('نوع حركة المخزون غير صالح.');
    if (type === 'RESTOCK') onHand += qty;
    else if (type === 'RESERVE') reserved += qty;
    else if (type === 'RELEASE') reserved -= qty;
    else if (type === 'FULFILL') reserved -= qty;
    else if (type === 'RETURN') quarantine += qty;
    else if (type === 'ADJUST') onHand += qty;
    if (row && row.damaged) damaged += qty;
  }
  reserved = Math.max(0, reserved);
  return { available: inventoryAvailableFromBuckets({ onHand, reserved, damaged, safety }), onHand, reserved, quarantine };
}

export function validateReservation(available, qty, requestId) {
  if (!Number.isSafeInteger(available) || available < 0) throw new Error('المتاح غير صالح.');
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > 99) throw new Error('الكمية غير صالحة.');
  if (typeof requestId !== 'string' || !UUID_RE.test(requestId)) throw new Error('معرّف الطلب غير صالح.');
  if (qty > available) throw new Error('الكمية المطلوبة غير متوفرة.');
  return { ok: true, ttlMinutes: RESERVE_TTL_MINUTES, requestId: requestId.toLowerCase() };
}
