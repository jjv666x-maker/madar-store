(() => {
  const BUCKET = 'madar-owner-profile-images';
  const MAX_AVATAR_BYTES = 4 * 1024 * 1024;
  const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const byId = id => document.getElementById(id);
  let loadedUserId = '';

  function setProfileStatus(message, isError = false) {
    for (const id of ['owner-account-main-status', 'owner-account-profile-status']) {
      const node = byId(id);
      if (!node) continue;
      node.textContent = message;
      node.classList?.toggle('is-error', Boolean(isError));
      node.hidden = !message;
    }
  }

  function safeAvatarPath(value, userId) {
    if (typeof value !== 'string' || !userId || !value.startsWith(`${userId}/`)) return '';
    if (value.includes('..') || value.startsWith('/') || value.includes('\\')) return '';
    return value;
  }

  async function getAuthorizedOwner() {
    const client = roleClients?.owner;
    if (!client?.auth?.getUser || !client?.rpc) throw new Error('owner_unavailable');
    const { data, error } = await client.auth.getUser();
    const user = data?.user;
    if (error || !user || user.is_anonymous) throw new Error('owner_session');
    const { data: isOwner, error: roleError } = await client.rpc('madar_is_owner');
    if (roleError || isOwner !== true) throw new Error('owner_role');
    return { client, user };
  }

  function setAvatar(imgId, fallbackId, url) {
    const image = byId(imgId);
    const fallback = byId(fallbackId);
    if (!image || !fallback) return;
    image.onerror = () => {
      image.hidden = true;
      image.removeAttribute?.('src');
      fallback.hidden = false;
    };
    if (!url) {
      image.hidden = true;
      image.removeAttribute?.('src');
      fallback.hidden = false;
      return;
    }
    image.src = url;
    image.hidden = false;
    fallback.hidden = true;
  }

  async function signedAvatar(client, user) {
    const path = safeAvatarPath(user.user_metadata?.avatar_path, user.id);
    if (!path || !client.storage?.from) return '';
    const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, 3600);
    if (error || !data?.signedUrl) return '';
    return data.signedUrl;
  }

  function paintProfile(user, imageUrl) {
    const fullName = String(user.user_metadata?.full_name || user.user_metadata?.name || '').trim();
    const email = String(user.email || '').trim();
    const confirmedPhone = user.phone && user.phone_confirmed_at ? String(user.phone) : '';
    for (const id of ['owner-account-main-name', 'owner-account-detail-name']) {
      const node = byId(id);
      if (node) node.textContent = fullName || 'الاسم غير مضاف إلى الحساب';
    }
    const mainEmail = byId('owner-account-main-email');
    if (mainEmail) mainEmail.textContent = email || '';
    const emailNode = byId('owner-account-email');
    if (emailNode) emailNode.textContent = email || 'لا يوجد بريد إلكتروني مرتبط بالحساب';
    const phoneRow = byId('owner-account-phone-row');
    const phoneNode = byId('owner-account-phone');
    if (phoneRow) phoneRow.hidden = !confirmedPhone;
    if (phoneNode) phoneNode.textContent = confirmedPhone;
    const nameInput = byId('owner-account-full-name');
    if (nameInput) nameInput.value = fullName;
    setAvatar('owner-account-avatar-main', 'owner-account-avatar-main-fallback', imageUrl);
    setAvatar('owner-account-avatar-detail', 'owner-account-avatar-detail-fallback', imageUrl);
  }

  window.loadOwnerAccountProfile = async function loadOwnerAccountProfile() {
    setProfileStatus('جار تحميل بيانات حساب المالك…');
    try {
      const { client, user } = await getAuthorizedOwner();
      loadedUserId = user.id;
      const imageUrl = await signedAvatar(client, user);
      paintProfile(user, imageUrl);
      setProfileStatus('');
    } catch (_) {
      loadedUserId = '';
      paintProfile({ id: '', user_metadata: {} }, '');
      setProfileStatus('تعذّر تحميل بيانات حساب المالك؛ لم تُعرض بيانات تجريبية.', true);
    }
  };

  window.saveOwnerAccountProfile = async function saveOwnerAccountProfile(event) {
    event?.preventDefault?.();
    const button = byId('owner-account-save');
    const nameInput = byId('owner-account-full-name');
    const fullName = String(nameInput?.value || '').trim();
    if (fullName.length < 2 || fullName.length > 80) {
      setProfileStatus('اكتب اسمًا من حرفين إلى 80 حرفًا.', true);
      return;
    }
    if (button) button.disabled = true;
    setProfileStatus('جار حفظ الاسم في حساب MADAR…');
    try {
      const { client, user } = await getAuthorizedOwner();
      if (loadedUserId && user.id !== loadedUserId) throw new Error('owner_changed');
      const metadata = { ...(user.user_metadata || {}), full_name: fullName };
      const { data, error } = await client.auth.updateUser({ data: metadata });
      if (error || !data?.user) throw error || new Error('save_failed');
      loadedUserId = data.user.id;
      const imageUrl = await signedAvatar(client, data.user);
      paintProfile(data.user, imageUrl);
      setProfileStatus('حُفظ الاسم في حسابك.');
    } catch (_) {
      setProfileStatus('لم يُحفظ الاسم؛ تحقق من جلسة المالك واتصال الحساب.', true);
    } finally {
      if (button) button.disabled = false;
    }
  };

  window.chooseOwnerAvatar = function chooseOwnerAvatar() {
    byId('owner-account-avatar-file')?.click();
  };

  window.uploadOwnerAvatar = async function uploadOwnerAvatar(event) {
    const input = event?.target;
    const file = input?.files?.[0];
    if (!file) return;
    if (!allowedImageTypes.has(file.type) || file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
      setProfileStatus('اختر صورة JPG أو PNG أو WebP بحجم لا يتجاوز 4 ميغابايت.', true);
      if (input) input.value = '';
      return;
    }
    const button = byId('owner-account-avatar-upload');
    if (button) button.disabled = true;
    setProfileStatus('جار رفع الصورة الخاصة بحسابك…');
    let uploadedPath = '';
    let client;
    try {
      const authorized = await getAuthorizedOwner();
      client = authorized.client;
      const { user } = authorized;
      if (loadedUserId && user.id !== loadedUserId) throw new Error('owner_changed');
      if (!client.storage?.from || !globalThis.crypto?.randomUUID) throw new Error('storage_unavailable');
      const extension = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp';
      uploadedPath = `${user.id}/${globalThis.crypto.randomUUID()}.${extension}`;
      const bucket = client.storage.from(BUCKET);
      const { error: uploadError } = await bucket.upload(uploadedPath, file, {
        cacheControl: '3600',
        contentType: file.type,
        upsert: false
      });
      if (uploadError) throw uploadError;
      const metadata = { ...(user.user_metadata || {}), avatar_path: uploadedPath };
      const { data, error: metadataError } = await client.auth.updateUser({ data: metadata });
      if (metadataError || !data?.user) throw metadataError || new Error('profile_save_failed');
      loadedUserId = data.user.id;
      const imageUrl = await signedAvatar(client, data.user);
      paintProfile(data.user, imageUrl);
      setProfileStatus('رُفعت صورة الحساب وحُفظت بشكل خاص.');
      const previousPath = safeAvatarPath(user.user_metadata?.avatar_path, user.id);
      if (previousPath && previousPath !== uploadedPath) {
        try { await bucket.remove([previousPath]); } catch (_) {}
      }
      uploadedPath = '';
    } catch (_) {
      if (uploadedPath && client?.storage?.from) {
        try { await client.storage.from(BUCKET).remove([uploadedPath]); } catch (_) {}
      }
      setProfileStatus('لم تُحفظ الصورة؛ تحقق من إعداد مخزن الصور الخاص وصلاحية حساب المالك.', true);
    } finally {
      if (button) button.disabled = false;
      if (input) input.value = '';
    }
  };
})();
