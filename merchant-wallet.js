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
    module.exports = { calculateMerchantWallet, formatMoney, loadMerchantWallet };
  }
})(typeof window !== 'undefined' ? window : globalThis);
