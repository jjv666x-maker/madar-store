/* Authenticated merchant account/profile read and narrow own-store profile edit. */
(function (root) {
  'use strict';

  const statusLabels = {
    active: 'نشط',
    pending: 'بانتظار المراجعة',
    paused: 'موقوف مؤقتًا',
    suspended: 'معلّق',
    closed: 'مغلق'
  };

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function display(value) {
    return value == null || String(value).trim() === '' ? 'غير مسجل' : String(value);
  }

  function statusLabel(value) {
    return statusLabels[value] || 'غير محددة';
  }

  function validateProfileInput(values) {
    const fields = {
      store_name: String(values.store_name ?? '').trim(),
      category: String(values.category ?? '').trim(),
      city: String(values.city ?? '').trim(),
      address: String(values.address ?? '').trim()
    };
    if (fields.store_name.length < 1 || fields.store_name.length > 160) throw new Error('store_name');
    if (fields.category.length < 1 || fields.category.length > 100) throw new Error('category');
    if (fields.city.length < 1 || fields.city.length > 100) throw new Error('city');
    if (fields.address.length > 500) throw new Error('address');
    return fields;
  }

  async function updateOwnMerchantProfile(client, values) {
    if (typeof client?.rpc !== 'function') throw new Error('profile_service_unavailable');
    const fields = validateProfileInput(values);
    const { data, error } = await client.rpc('madar_update_my_store_profile', {
      p_store_name: fields.store_name,
      p_category: fields.category,
      p_city: fields.city,
      p_address: fields.address
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || row.store_name !== fields.store_name || row.category !== fields.category ||
        row.city !== fields.city || row.address !== fields.address) {
      throw new Error('profile_save_not_confirmed');
    }
    return row;
  }

  function profileField(name, label, value, maxLength, required = true) {
    return `<label style="display:block;margin:10px 0;text-align:right;color:#5d6678;font-size:12px;font-weight:800">${label}
      <input name="${name}" type="text" value="${escapeHtml(value)}" maxlength="${maxLength}"${required ? ' required' : ''}
        style="display:block;box-sizing:border-box;width:100%;min-height:44px;margin-top:5px;padding:10px 12px;border:1px solid #dfe3e7;border-radius:11px;background:#fbfcfe;color:#1d2b44;font:inherit;font-size:13px">
    </label>`;
  }

  function renderProfile(host, merchant, productCount, client, status) {
    const fields = [
      ['اسم المالك', merchant.owner_name],
      ['الهاتف', merchant.phone],
      ['البريد الإلكتروني', merchant.email],
      ['حالة المتجر', statusLabel(merchant.status)],
      ['عمولة المنصة', merchant.commission_percent == null ? 'غير محددة' : `${merchant.commission_percent}%`],
      ['المنتجات المسجلة', productCount == null ? 'غير متاح' : Number(productCount).toLocaleString('en-US')]
    ];
    const editable = merchant.status === 'active';
    host.innerHTML = `
      <section class="merchant-profile-card merchant-real-profile" aria-label="ملف المتجر الحقيقي">
        <span class="merchant-real-profile-avatar" aria-hidden="true" style="display:grid;place-items:center;width:78px;height:78px;margin:0 auto 8px;border:3px solid #eee;border-radius:50%;background:#f4f7f9;color:#687484;font-size:28px"><i class="fa-solid fa-store"></i></span>
        <small style="display:block;margin-bottom:8px;color:#7b8491;font-size:10px">لا توجد صورة شعار محفوظة لهذا المتجر</small>
        <h2>${escapeHtml(display(merchant.store_name))}</h2>
        <span class="merchant-status">${escapeHtml(statusLabel(merchant.status))}</span>
        <dl class="merchant-real-profile-fields" style="margin:14px 0 0;text-align:right">
          <div style="display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-bottom:1px solid #edf0f1"><dt style="color:#69757b">اسم المتجر</dt><dd style="margin:0;overflow-wrap:anywhere;text-align:left">${escapeHtml(display(merchant.store_name))}</dd></div>
          <div style="display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-bottom:1px solid #edf0f1"><dt style="color:#69757b">الفئة</dt><dd style="margin:0;overflow-wrap:anywhere;text-align:left">${escapeHtml(display(merchant.category))}</dd></div>
          <div style="display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-bottom:1px solid #edf0f1"><dt style="color:#69757b">المدينة</dt><dd style="margin:0;overflow-wrap:anywhere;text-align:left">${escapeHtml(display(merchant.city))}</dd></div>
          <div style="display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-bottom:1px solid #edf0f1"><dt style="color:#69757b">العنوان</dt><dd style="margin:0;overflow-wrap:anywhere;text-align:left">${escapeHtml(display(merchant.address))}</dd></div>
          ${fields.map(([label, value]) => `
          <div style="display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-bottom:1px solid #edf0f1"><dt style="color:#69757b">${escapeHtml(label)}</dt><dd style="margin:0;overflow-wrap:anywhere;text-align:left">${escapeHtml(display(value))}</dd></div>`).join('')}
        </dl>
        <button type="button" class="merchant-outline-button" data-merchant-action="edit"${editable ? '' : ' disabled'} style="margin-top:14px">تعديل بيانات المتجر</button>
        <form data-merchant-profile-form hidden style="margin-top:12px;text-align:right">
          ${profileField('store_name', 'اسم المتجر', merchant.store_name, 160)}
          ${profileField('category', 'الفئة', merchant.category, 100)}
          ${profileField('city', 'المدينة', merchant.city, 100)}
          ${profileField('address', 'العنوان', merchant.address, 500, false)}
          <p style="margin:8px 0;color:#687484;font-size:11px;line-height:1.7">يمكن تعديل بيانات المتجر الأساسية فقط. اسم المالك والهاتف والبريد والحالة والعمولة تبقى للمالك؛ شعار المتجر غير مدعوم في قاعدة البيانات الحالية.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="merchant-primary-button" data-merchant-action="save" type="submit" style="flex:1">حفظ البيانات</button>
            <button class="merchant-outline-button" data-merchant-action="cancel" type="button" style="flex:1">إلغاء</button>
          </div>
        </form>
      </section>`;

    if (typeof host.querySelector !== 'function') return;
    const editButton = host.querySelector('[data-merchant-action="edit"]');
    const form = host.querySelector('[data-merchant-profile-form]');
    const storeNameInput = form?.elements?.namedItem('store_name');
    editButton?.addEventListener('click', () => {
      if (!editable || !form) return;
      form.hidden = false;
      editButton.hidden = true;
      storeNameInput?.focus();
    });
    host.querySelector('[data-merchant-action="cancel"]')?.addEventListener('click', () => {
      form?.reset();
      if (form) form.hidden = true;
      if (editButton) editButton.hidden = false;
      if (status) {
        status.textContent = 'لم تُحفظ تغييرات.';
        status.classList.remove('is-error');
      }
    });
    form?.addEventListener('submit', async event => {
      event.preventDefault();
      const submit = form.querySelector('[data-merchant-action="save"]');
      const values = Object.fromEntries(new FormData(form).entries());
      let normalized;
      try {
        normalized = validateProfileInput(values);
      } catch (_) {
        if (status) {
          status.textContent = 'أكمل اسم المتجر والفئة والمدينة، وتأكد أن طول البيانات ضمن الحدود.';
          status.classList.add('is-error');
        }
        return;
      }
      if (submit) submit.disabled = true;
      if (status) {
        status.textContent = 'جار حفظ بيانات المتجر المرتبط بحسابك…';
        status.classList.remove('is-error');
      }
      try {
        const saved = await updateOwnMerchantProfile(client, normalized);
        Object.assign(merchant, saved);
        renderProfile(host, merchant, productCount, client, status);
        if (status) status.textContent = 'حُفظت بيانات المتجر الحقيقية.';
      } catch (_) {
        if (submit) submit.disabled = false;
        if (status) {
          status.textContent = 'تعذر الحفظ؛ قد لا تكون صلاحية تعديل ملف المتجر مفعّلة بعد.';
          status.classList.add('is-error');
        }
      }
    });
  }

  async function loadMerchantAccountProfile(client, documentRef = root.document) {
    const host = documentRef?.getElementById('merchant-real-profile-content');
    const status = documentRef?.getElementById('merchant-profile-status');
    if (!host || !status) return;

    host.replaceChildren();
    status.textContent = 'جار تحميل ملف المتجر المرتبط بالحساب…';
    status.hidden = false;
    status.classList.remove('is-error');

    if (!client?.auth) {
      status.textContent = 'خدمة حساب التاجر غير متاحة الآن.';
      status.classList.add('is-error');
      return;
    }

    try {
      const { data: authData, error: authError } = await client.auth.getSession();
      const user = authData?.session?.user;
      if (authError || !user || user.is_anonymous) {
        status.textContent = 'سجّل الدخول بحساب التاجر المرتبط لعرض ملف المتجر.';
        return;
      }

      const { data: merchant, error } = await client
        .from('madar_merchants')
        .select('id,store_name,owner_name,phone,email,category,city,address,status,commission_percent,auth_user_id')
        .eq('auth_user_id', user.id)
        .maybeSingle();
      if (error) throw error;
      if (!merchant || merchant.auth_user_id !== user.id) {
        status.textContent = 'لا يوجد ملف متجر مرتبط بهذا الحساب؛ يلزم ربط سجل التاجر من لوحة المالك.';
        return;
      }

      let productCount = null;
      const countResult = await client.from('madar_merchant_products')
        .select('id', { count: 'exact', head: true })
        .eq('merchant_id', merchant.id);
      if (!countResult.error && Number.isFinite(countResult.count)) productCount = countResult.count;

      renderProfile(host, merchant, productCount, client, status);
      status.textContent = productCount == null
        ? 'عُرض ملف المتجر الحقيقي؛ تعذر قراءة عدد المنتجات من صلاحيات الحساب.'
        : 'عُرض ملف المتجر وعدد المنتجات من السجلات المرتبطة بحسابك.';
      status.hidden = false;
    } catch (_) {
      host.replaceChildren();
      status.textContent = 'تعذر تحميل ملف المتجر من قاعدة MADAR؛ لم تُعرض بيانات نموذجية.';
      status.classList.add('is-error');
    }
  }

  root.loadMerchantAccountProfile = function (merchantClient) {
    // Caller supplies the page's existing isolated merchant session, never the customer session.
    return loadMerchantAccountProfile(merchantClient);
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { loadMerchantAccountProfile, renderProfile, statusLabel, display, validateProfileInput, updateOwnMerchantProfile };
  }
})(typeof window !== 'undefined' ? window : globalThis);
