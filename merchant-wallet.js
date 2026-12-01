/* Merchant finance summary derived only from the linked store row and
   the server-scoped merchant order RPC. No wallet balance, withdrawal,
   payment or settlement claim is made here. */
(function (root) {
  'use strict';

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function parseAmount(value) {
    if (value == null || value === '') return null;
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : null;
  }

  function formatMoney(value) {
    const amount = parseAmount(value);
    if (amount == null) return '—';
    return `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} د.ع`;
  }

  function formatDate(value) {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleDateString('ar-IQ') : 'غير متاح';
  }

  function statusLabel(value) {
    return String(value || 'غير محددة');
  }

  function calculateMerchantHealth(orders) {
    const rows = Array.isArray(orders) ? orders : [];
    const total = rows.length;
    if (total < 5) return { score: null, band: null, total, reason: 'بيانات غير كافية؛ يلزم 5 طلبات حقيقية على الأقل.' };
    let cancelled = 0, delivered = 0, late = 0, withTracking = 0, trackedTotal = 0;
    for (const order of rows) {
      const s = String(order && order.status || '');
      if (s === 'ملغي' || s === 'مرفوض') cancelled++;
      if (s === 'تم التوصيل' || s === 'مكتمل') delivered++;
      if (order && order.late_shipment === true) late++;
      if (order && order.has_tracking !== undefined) { trackedTotal++; if (order.has_tracking === true) withTracking++; }
    }
    const odr = (cancelled / total) * 100;
    const lateRate = (late / total) * 100;
    const trackingRate = trackedTotal ? (withTracking / trackedTotal) * 100 : null;
    let score = 1000;
    score -= Math.max(0, (odr - 1)) * 120;
    score -= Math.max(0, (lateRate - 4)) * 80;
    score -= Math.max(0, (100 - (trackingRate == null ? 100 : trackingRate)) - 5) * 5;
    score = Math.round(Math.max(0, Math.min(1000, score)));
    const band = score >= 800 ? 'صحي' : score >= 400 ? 'جيد' : score >= 100 ? 'خطر' : 'غير صحي';
    const sanction = band === 'صحي' ? 'ظهور أولاً' : band === 'جيد' ? 'طبيعي' : band === 'خطر' ? 'تحذير وتقليل ظهور' : 'إيقاف مؤقت ومراجعة';
    return { score, band, sanction, total, cancelled, delivered, odr, lateRate, trackingRate };
  }

  function applySevenSystems(documentRef, orders, commissionPercent) {
    if (!documentRef) return;
    const health = calculateMerchantHealth(orders);
    setText(documentRef, 'merchant-health-score', health.score == null ? 'غير متاح — لا توجد بيانات كافية' : `${health.score} / 1000`);
    setText(documentRef, 'merchant-health-band', health.score == null ? (health.reason || 'غير متاح') : `${health.band} — ${health.sanction} · ODR ${health.odr.toFixed(1)}% · شحن متأخر ${health.lateRate.toFixed(1)}%${health.trackingRate == null ? ' · تتبع غير متاح' : ` · تتبع ${health.trackingRate.toFixed(1)}%`}`);
    setText(documentRef, 'merchant-protect-note', 'MADAR Protect — ضمان الدفع معطل حتى تتوفر بوابة دفع حقيقية؛ لا تُحجز أموال ولا تُطلق ولا تُخصم فعليًا.');
    setText(documentRef, 'merchant-ledger-note', 'الدفتر المالي وسجل حركات المخزون (RESTOCK/RESERVE/RELEASE/FULFILL/RETURN) محضّران في المستودع فقط؛ لا يعملان حيًا حتى يُطبق الترحيل وتُعاد نشر دالة الطلب.');
  }

  function calculateMerchantWallet(orders, commissionPercent) {
    const rows = Array.isArray(orders) ? orders : [];
    let gross = 0;
    for (const order of rows) {
      const total = parseAmount(order?.merchant_total);
      if (total != null && total > 0) gross += total;
    }
    const rate = commissionPercent == null || commissionPercent === '' ? null : Number(commissionPercent);
    const hasRate = Number.isFinite(rate) && rate >= 0 && rate <= 100;
    const commission = hasRate ? gross * rate / 100 : null;
    return {
      orderCount: rows.length,
      gross,
      commissionPercent: hasRate ? rate : null,
      commission,
      net: commission == null ? null : gross - commission,
      entries: rows
    };
  }

  function transactionHtml(order, commissionPercent) {
    const total = parseAmount(order?.merchant_total);
    const shownTotal = total == null ? '—' : `+${total.toLocaleString('en-US', { maximumFractionDigits: 2 })} د.ع`;
    const date = formatDate(order?.created_at);
    const status = statusLabel(order?.status);
    const orderNumber = order?.order_number || order?.id || '—';
    const commission = total != null && commissionPercent != null ? total * commissionPercent / 100 : null;
    const commissionText = commission == null ? 'العمولة غير متاحة؛ لم يحدد المالك نسبتها.' : `العمولة التقديرية: ${formatMoney(commission)}`;
    return `<div class="merchant-transaction">
      <span class="icon green"><i class="fa-solid fa-cart-shopping"></i></span>
      <div>
        <strong>طلب #${escapeHtml(orderNumber)}</strong>
        <small>${escapeHtml(date)} · ${escapeHtml(status)}</small>
        <small>${escapeHtml(commissionText)}</small>
      </div>
      <b class="positive">${escapeHtml(shownTotal)}</b>
    </div>`;
  }

  function setText(documentRef, id, value) {
    const element = documentRef?.getElementById(id);
    if (element) element.textContent = value;
  }

  function applySummary(documentRef, summary) {
    setText(documentRef, 'merchant-wallet-gross', formatMoney(summary.gross));
    setText(documentRef, 'merchant-wallet-order-count', `${summary.orderCount} طلب مسجل من متجرك`);
    setText(documentRef, 'merchant-wallet-commission', summary.commission == null ? 'غير متاح' : formatMoney(summary.commission));
    setText(documentRef, 'merchant-wallet-net', summary.net == null ? 'غير متاح' : formatMoney(summary.net));
    setText(documentRef, 'merchant-wallet-commission-label', summary.commissionPercent == null ? 'العمولة لم يحددها المالك بعد' : `عمولة المنصة ${summary.commissionPercent}%`);
    const list = documentRef?.getElementById('merchant-wallet-list');
    if (list) list.innerHTML = summary.entries.map(order => transactionHtml(order, summary.commissionPercent)).join('');
    const empty = documentRef?.getElementById('merchant-wallet-empty');
    if (empty) empty.hidden = summary.entries.length > 0;
    applySevenSystems(documentRef, Array.isArray(summary.entries) ? summary.entries : [], summary.commissionPercent);
  }

  function applyEmpty(documentRef) {
    setText(documentRef, 'merchant-wallet-gross', '—');
    setText(documentRef, 'merchant-wallet-order-count', '—');
    setText(documentRef, 'merchant-wallet-commission', '—');
    setText(documentRef, 'merchant-wallet-net', '—');
    setText(documentRef, 'merchant-wallet-commission-label', 'العمولة غير محددة');
    const list = documentRef?.getElementById('merchant-wallet-list');
    if (list) list.innerHTML = '';
    const empty = documentRef?.getElementById('merchant-wallet-empty');
    if (empty) empty.hidden = false;
    applySevenSystems(documentRef, [], null);
  }

  function setStatus(documentRef, text, error = false) {
    const status = documentRef?.getElementById('merchant-wallet-status');
    if (!status) return;
    status.textContent = text;
    status.hidden = false;
    if (status.classList) {
      status.classList.remove('is-error');
      if (error) status.classList.add('is-error');
    }
  }

  async function loadMerchantWallet(client, documentRef = root.document) {
    if (!documentRef?.getElementById('merchant-wallet-status')) return;
    applyEmpty(documentRef);
    setStatus(documentRef, 'جار تحميل ماليتك من سجلات متجرك وطلباته…');

    if (!client?.auth) {
      setStatus(documentRef, 'خدمة محفظة التاجر غير متاحة الآن.', true);
      return;
    }

    try {
      const { data: authData, error: authError } = await client.auth.getSession();
      const user = authData?.session?.user;
      if (authError || !user || user.is_anonymous) {
        setStatus(documentRef, 'سجّل الدخول بحساب التاجر المرتبط لعرض ملخصه المالي.');
        return;
      }

      const [merchantResult, ordersResult] = await Promise.all([
        client.from('madar_merchants')
          .select('id,store_name,status,commission_percent')
          .eq('auth_user_id', user.id)
          .eq('status', 'active')
          .maybeSingle(),
        client.rpc('madar_merchant_orders')
      ]);

      if (merchantResult.error || ordersResult.error || !merchantResult.data) throw new Error('wallet_load_failed');
      const merchant = merchantResult.data;
      if (merchant.auth_user_id && merchant.auth_user_id !== user.id) throw new Error('wallet_scope_failed');

      const summary = calculateMerchantWallet(Array.isArray(ordersResult.data) ? ordersResult.data : [], merchant.commission_percent);
      applySummary(documentRef, summary);
      setStatus(documentRef, summary.orderCount
        ? `عُرضت مالية ${summary.orderCount} طلب مسجل لمتجر ${merchant.store_name} قبل التسوية. لا يعني الصافي التقديري سحبًا أو دفعًا منفذًا.`
        : 'لا توجد طلبات مسجلة لمتجرك بعد.');
    } catch (_) {
      applyEmpty(documentRef);
      setStatus(documentRef, 'تعذر تحميل الملخص المالي؛ تحقق من الاتصال وصلاحية حساب التاجر.', true);
    }
  }

  root.loadMerchantWallet = function (merchantClient) {
    return loadMerchantWallet(merchantClient);
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { calculateMerchantWallet, calculateMerchantHealth, formatMoney, loadMerchantWallet };
  }
})(typeof window !== 'undefined' ? window : globalThis);
