/* MADAR seven systems — real-data logic only.
   No payment, delivery, SMS or gateway is claimed here.
   Payment/delivery dependent features return disabled states. */
(function (root) {
  'use strict';

  var ESCROW_PAYMENT_ENABLED = false;

  var ESCROW_STATUSES = ['PENDING', 'HELD', 'RELEASED', 'FROZEN', 'REFUNDED', 'DISABLED'];
  var INVENTORY_MOVEMENT_TYPES = ['RESTOCK', 'RESERVE', 'RELEASE', 'FULFILL', 'RETURN', 'ADJUST'];
  var RESERVE_TTL_MINUTES = 30;

  function parseNumber(value) {
    if (value == null || value === '') return null;
    var n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function escrowStatusForOrder(orderStatus, paymentEnabled) {
    if (!paymentEnabled && !ESCROW_PAYMENT_ENABLED) {
      return { status: 'DISABLED', label: 'MADAR Protect — غير مفعّل؛ الدفع غير متوفر، لا تُحجز أموال ولا تُطلق.', held: false };
    }
    var map = {
      'بانتظار التأكيد': 'PENDING',
      'قيد المعالجة': 'PENDING',
      'قيد التجهيز': 'HELD',
      'تم الاستلام': 'HELD',
      'قيد التوصيل': 'HELD',
      'تم التوصيل': 'RELEASED',
      'مكتمل': 'RELEASED',
      'ملغي': 'REFUNDED',
      'مرفوض': 'REFUNDED',
      'نزاع مفتوح': 'FROZEN'
    };
    var status = map[String(orderStatus || '')] || 'PENDING';
    return { status: status, label: 'MADAR Protect', held: status === 'HELD' };
  }

  function inventoryAvailable(buckets) {
    var b = buckets || {};
    var onHand = parseNumber(b.onHand) || 0;
    var reserved = parseNumber(b.reserved) || 0;
    var damaged = parseNumber(b.damaged) || 0;
    var safety = parseNumber(b.safety) || 0;
    return Math.max(0, onHand - reserved - damaged - safety);
  }

  function availableFromMovements(movements) {
    var rows = Array.isArray(movements) ? movements : [];
    var onHand = 0, reserved = 0, damaged = 0, safety = 0, quarantine = 0;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i] || {};
      var qty = parseNumber(row.qty) || 0;
      var type = String(row.type || '').toUpperCase();
      if (!INVENTORY_MOVEMENT_TYPES.includes(type)) throw new Error('نوع حركة المخزون غير صالح.');
      if (type === 'RESTOCK') onHand += qty;
      else if (type === 'RESERVE') reserved += qty;
      else if (type === 'RELEASE') reserved -= qty;
      else if (type === 'FULFILL') reserved -= qty;
      else if (type === 'RETURN') quarantine += qty;
      else if (type === 'ADJUST') onHand += qty;
      if (row.damaged) damaged += qty;
    }
    return { available: inventoryAvailable({ onHand: onHand, reserved: Math.max(0, reserved), damaged: damaged, safety: safety }), onHand: onHand, reserved: Math.max(0, reserved), quarantine: quarantine };
  }

  function validateReservation(available, qty, requestId) {
    var a = parseNumber(available);
    var q = parseNumber(qty);
    if (a == null || q == null || !Number.isSafeInteger(q) || q < 1) throw new Error('الكمية أو المتاح غير صالح.');
    if (typeof requestId !== 'string' || requestId.length < 8) throw new Error('معرّف الطلب غير صالح.');
    if (q > a) throw new Error('الكمية المطلوبة غير متوفرة.');
    return { ok: true, ttlMinutes: RESERVE_TTL_MINUTES, requestId: requestId };
  }

  function canAccess(actor, resource) {
    actor = actor || {};
    resource = resource || {};
    var role = String(actor.role || '').toLowerCase();
    if (!['customer', 'merchant', 'owner'].includes(role)) return { allowed: false, reason: 'الدور غير معروف.' };
    if (role === 'owner') {
      if (resource.financial) return { allowed: true, reason: 'المالك يرى الكل؛ التعديل المالي يتطلب Audit Log.', needsAudit: true };
      return { allowed: true, reason: 'المالك يرى كل السجلات.' };
    }
    if (role === 'merchant') {
      if (resource.merchantId && String(actor.merchantId) !== String(resource.merchantId)) return { allowed: false, reason: 'تاجر A لا يرى بيانات تاجر B.' };
      if (resource.state && ['مؤكد', 'مكتمل', 'مدفوع'].includes(String(resource.state))) return { allowed: true, reason: 'ملكية المتجر والحالة تسمحان بالقراءة.' };
      return { allowed: true, reason: 'السجل يخص متجر التاجر.' };
    }
    if (role === 'customer') {
      if (resource.customerId && String(actor.userId) !== String(resource.customerId)) return { allowed: false, reason: 'الزبون يرى طلباته فقط.' };
      return { allowed: true, reason: 'الطلب يخص الزبون.' };
    }
    return { allowed: false, reason: 'مرفوض.' };
  }

  function merchantHealth(orders) {
    var rows = Array.isArray(orders) ? orders : [];
    var total = rows.length;
    if (total < 5) return { score: null, band: null, total: total, reason: 'بيانات غير كافية؛ يلزم 5 طلبات حقيقية على الأقل.' };
    var cancelled = 0, delivered = 0, late = 0, withTracking = 0, trackedTotal = 0;
    for (var i = 0; i < rows.length; i++) {
      var s = String(rows[i] && rows[i].status || '');
      if (s === 'ملغي' || s === 'مرفوض') cancelled++;
      if (s === 'تم التوصيل' || s === 'مكتمل') delivered++;
      if (rows[i] && rows[i].late_shipment === true) late++;
      if (rows[i] && rows[i].has_tracking !== undefined) { trackedTotal++; if (rows[i].has_tracking === true) withTracking++; }
    }
    var odr = (cancelled / total) * 100;
    var lateRate = (late / total) * 100;
    var trackingRate = trackedTotal ? (withTracking / trackedTotal) * 100 : null;
    var score = 1000;
    score -= Math.max(0, (odr - 1)) * 120;
    score -= Math.max(0, (lateRate - 4)) * 80;
    score -= Math.max(0, (100 - (trackingRate == null ? 100 : trackingRate)) - 5) * 5;
    score = Math.round(Math.max(0, Math.min(1000, score)));
    var band = score >= 800 ? 'صحي' : score >= 400 ? 'جيد' : score >= 100 ? 'خطر' : 'غير صحي';
    var sanction = band === 'صحي' ? 'ظهور أولاً' : band === 'جيد' ? 'طبيعي' : band === 'خطر' ? 'تحذير وتقليل ظهور' : 'إيقاف مؤقت ومراجعة';
    return { score: score, band: band, sanction: sanction, total: total, cancelled: cancelled, delivered: delivered, odr: odr, lateRate: lateRate, trackingRate: trackingRate };
  }

  function bayesianAverage(ratings, priorCount, priorMean) {
    var list = Array.isArray(ratings) ? ratings.filter(function (r) { return r != null && Number(r) >= 1 && Number(r) <= 5; }) : [];
    if (!list.length) return null;
    var pc = priorCount == null ? 5 : Number(priorCount);
    var pm = priorMean == null ? 3 : Number(priorMean);
    var sum = list.reduce(function (a, b) { return a + Number(b); }, 0);
    return (sum + pc * pm) / (list.length + pc);
  }

  function canRate(order, alreadyRated) {
    if (!order) return { allowed: false, reason: 'الطلب غير متاح.' };
    var s = String(order.status || '');
    if (s !== 'تم التوصيل' && s !== 'مكتمل') return { allowed: false, reason: 'التقييم متاح بعد التسليم فقط.' };
    if (alreadyRated) return { allowed: false, reason: 'تقييم واحد لكل طلب.' };
    return { allowed: true, reason: 'طلب حقيقي مسلّم.' };
  }

  function dailyStage(orderStatus) {
    var s = String(orderStatus || '');
    var map = {
      'بانتظار التأكيد': { stage: 'قبل البيع', label: 'بانتظار تأكيد التاجر' },
      'قيد المعالجة': { stage: 'أثناء البيع', label: 'قيد المعالجة وحجز المخزون' },
      'قيد التجهيز': { stage: 'أثناء البيع', label: 'قيد التجهيز' },
      'قيد التوصيل': { stage: 'أثناء البيع', label: 'قيد التوصيل — بخدمة توصيل غير مفعّلة بعد' },
      'تم التوصيل': { stage: 'بعد البيع', label: 'تم التوصيل؛ فترة الإرجاع والتسوية' },
      'مكتمل': { stage: 'بعد البيع', label: 'اكتمل؛ قابل للتقييم' },
      'ملغي': { stage: 'عند المشكلة', label: 'ملغي' },
      'مرفوض': { stage: 'عند المشكلة', label: 'مرفوض' },
      'نزاع مفتوح': { stage: 'عند المشكلة', label: 'نزاع مفتوح — تجميد' }
    };
    return map[s] || { stage: 'قبل البيع', label: s || 'حالة غير معروفة' };
  }

  function financialEntries(order, commissionPercent, paymentEnabled) {
    if (!paymentEnabled && !ESCROW_PAYMENT_ENABLED) return { entries: [], disabled: true, reason: 'الدفع غير مفعّل؛ لا تُسجّل حركات مالية حقيقية.' };
    var total = parseNumber(order && (order.total_price || order.merchant_total));
    if (total == null || total <= 0) return { entries: [], disabled: true, reason: 'مبلغ غير صالح.' };
    var rate = parseNumber(commissionPercent);
    var fee = rate != null && rate >= 0 && rate <= 100 ? total * rate / 100 : null;
    var entries = [{ type: 'capture', amount: total }, { type: 'escrow_hold', amount: total }];
    if (fee != null) entries.push({ type: 'fee', amount: fee });
    entries.push({ type: 'payout', amount: fee == null ? null : total - fee });
    return { entries: entries, disabled: false, appendOnly: true };
  }

  root.MadarSystems = {
    ESCROW_STATUSES: ESCROW_STATUSES,
    INVENTORY_MOVEMENT_TYPES: INVENTORY_MOVEMENT_TYPES,
    RESERVE_TTL_MINUTES: RESERVE_TTL_MINUTES,
    escrowStatusForOrder: escrowStatusForOrder,
    inventoryAvailable: inventoryAvailable,
    availableFromMovements: availableFromMovements,
    validateReservation: validateReservation,
    canAccess: canAccess,
    merchantHealth: merchantHealth,
    bayesianAverage: bayesianAverage,
    canRate: canRate,
    dailyStage: dailyStage,
    financialEntries: financialEntries
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.MadarSystems;
  }
})(typeof window !== 'undefined' ? window : globalThis);
