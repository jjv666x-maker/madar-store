import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { loadMerchantAccountProfile, statusLabel, validateProfileInput, updateOwnMerchantProfile } = require('../merchant-account.js');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const source = await readFile(new URL('../merchant-account.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261201100000_merchant_self_service_profile.sql', import.meta.url), 'utf8');
const oldPolicy = await readFile(new URL('../supabase/migrations/20261130110000_merchant_product_workflow.sql', import.meta.url), 'utf8');

function fakeDocument() {
  const elements = {
    'merchant-real-profile-content': { innerHTML: '', cleared: false, replaceChildren() { this.innerHTML = ''; this.cleared = true; } },
    'merchant-profile-status': { textContent: '', hidden: false, classList: { values: new Set(), add(v) { this.values.add(v); }, remove(v) { this.values.delete(v); } } }
  };
  return { elements, getElementById(id) { return elements[id] || null; } };
}

function fakeClient({ user = { id: 'merchant-user-1' }, merchant = null, productsCount = 0, merchantError = null, productsError = null } = {}) {
  const trace = [];
  const client = {
    auth: { async getSession() { trace.push(['auth.getSession']); return { data: { session: user ? { user } : null }, error: null }; } },
    from(table) {
      trace.push(['from', table]);
      const query = {
        select(columns, options) { trace.push(['select', table, columns, options]); return query; },
        eq(column, value) { trace.push(['eq', table, column, value]); return query; },
        async maybeSingle() { trace.push(['maybeSingle', table]); return { data: merchant, error: merchantError }; },
        then(resolve) { trace.push(['then', table]); resolve({ count: productsCount, error: productsError }); }
      };
      return query;
    },
    async rpc(name, args) { trace.push(['rpc', name, args]); return { data: null, error: new Error('unexpected write') }; }
  };
  return { client, trace };
}

const merchantRow = {
  id: 'store-1', auth_user_id: 'merchant-user-1', store_name: 'متجر MADAR الحقيقي', owner_name: 'اسم من السجل',
  phone: '07700000000', email: 'owner@example.test', category: 'إلكترونيات', city: 'بغداد', address: 'العنوان المسجل',
  status: 'active', commission_percent: null
};

test('merchant account reads only the authenticated user linked merchant and its product count', async () => {
  const doc = fakeDocument();
  const { client, trace } = fakeClient({ merchant: merchantRow, productsCount: 3 });
  await loadMerchantAccountProfile(client, doc);
  const content = doc.elements['merchant-real-profile-content'].innerHTML;
  assert.match(content, /متجر MADAR الحقيقي/);
  assert.match(content, /اسم من السجل/);
  assert.match(content, /العنوان المسجل/);
  assert.match(content, /نشط/);
  assert.match(content, /3/);
  assert.match(content, /غير محددة/);
  assert.doesNotMatch(content, /صيدلية مدار الطبية|4\.8|via\.placeholder|متجر نموذجي/);
  assert.ok(trace.some(row => row[0] === 'eq' && row[2] === 'auth_user_id' && row[3] === 'merchant-user-1'));
  assert.ok(trace.some(row => row[0] === 'eq' && row[2] === 'merchant_id' && row[3] === 'store-1'));
  assert.equal(trace.some(row => row[0] === 'rpc'), false);
});

test('unlinked and signed-out accounts show an honest empty state', async () => {
  for (const options of [{ merchant: null }, { user: null }]) {
    const doc = fakeDocument();
    const { client } = fakeClient(options);
    await loadMerchantAccountProfile(client, doc);
    assert.equal(doc.elements['merchant-real-profile-content'].innerHTML, '');
    assert.match(doc.elements['merchant-profile-status'].textContent, /سجّل الدخول|لا يوجد ملف متجر/);
  }
});

test('profile loading errors fail closed without sample values', async () => {
  const doc = fakeDocument();
  const { client } = fakeClient({ merchantError: new Error('permission denied') });
  await loadMerchantAccountProfile(client, doc);
  assert.equal(doc.elements['merchant-real-profile-content'].innerHTML, '');
  assert.match(doc.elements['merchant-profile-status'].textContent, /تعذر تحميل/);
  assert.ok(doc.elements['merchant-profile-status'].classList.values.has('is-error'));
});

test('only approved business profile fields are editable; account, status, commission and logo remain read-only', () => {
  assert.match(html, /pageId === 'page-merchant-account'[\s\S]*?loadMerchantAccountProfile\?\.\(roleClients\.merchant\)/);
  assert.match(html, /<script src="merchant-account\.js"><\/script>/);
  for (const field of ['store_name', 'category', 'city', 'address']) assert.ok(source.includes(`profileField('${field}'`));
  for (const field of ['owner_name', 'phone', 'email', 'status', 'commission_percent', 'auth_user_id']) assert.equal(source.includes(`profileField('${field}'`), false);
  assert.doesNotMatch(source, /type="file"|\.storage\.from\(/);
  assert.match(source, /data-merchant-action="save"/);
  assert.match(source, /const editable = merchant\.status === 'active'/);
  assert.match(oldPolicy, /create policy madar_merchants_linked_merchant_read on public\.madar_merchants\s+for select to authenticated using \(auth_user_id = \(select auth\.uid\(\)\)\)/);
  assert.doesNotMatch(oldPolicy, /create policy [^;]*madar_merchants[^;]*for update to authenticated/i);
});

test('profile input validation matches backend field bounds and trims values', () => {
  assert.deepEqual(validateProfileInput({ store_name: '  متجر  ', category: ' عام ', city: ' بغداد ', address: ' شارع  ' }), {
    store_name: 'متجر', category: 'عام', city: 'بغداد', address: 'شارع'
  });
  assert.throws(() => validateProfileInput({ store_name: '', category: 'عام', city: 'بغداد', address: '' }));
  assert.throws(() => validateProfileInput({ store_name: 'x'.repeat(161), category: 'عام', city: 'بغداد', address: '' }));
  assert.throws(() => validateProfileInput({ store_name: 'م', category: 'x'.repeat(101), city: 'بغداد', address: '' }));
  assert.throws(() => validateProfileInput({ store_name: 'م', category: 'عام', city: '', address: '' }));
  assert.throws(() => validateProfileInput({ store_name: 'م', category: 'عام', city: 'بغداد', address: 'x'.repeat(501) }));
});

test('save uses only the narrow authenticated self-profile RPC and requires returned saved values', async () => {
  const calls = [];
  const client = { async rpc(name, args) {
    calls.push({ name, args });
    return { data: [{ id: 'store-1', ...argsToRow(args) }], error: null };
  } };
  const saved = await updateOwnMerchantProfile(client, { store_name: ' متجر جديد ', category: 'أغذية', city: 'الموصل', address: '' });
  assert.equal(saved.store_name, 'متجر جديد');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'madar_update_my_store_profile');
  assert.deepEqual(calls[0].args, { p_store_name: 'متجر جديد', p_category: 'أغذية', p_city: 'الموصل', p_address: '' });
  await assert.rejects(() => updateOwnMerchantProfile({ rpc: async () => ({ data: null, error: new Error('migration missing') }) }, {
    store_name: 'م', category: 'عام', city: 'بغداد', address: ''
  }));
  await assert.rejects(() => updateOwnMerchantProfile({ rpc: async () => ({ data: [], error: null }) }, {
    store_name: 'م', category: 'عام', city: 'بغداد', address: ''
  }), /profile_save_not_confirmed/);
});

function argsToRow(args) {
  return { store_name: args.p_store_name, category: args.p_category, city: args.p_city, address: args.p_address };
}

test('local migration grants only authenticated execution and scopes edits to the caller own active row', () => {
  assert.match(migration, /security definer\s+set search_path = ''/i);
  assert.match(migration, /current_user_id uuid := auth\.uid\(\)/);
  assert.match(migration, /where m\.auth_user_id = current_user_id\s+and m\.status = 'active'/);
  assert.match(migration, /revoke all on function public\.madar_update_my_store_profile\(text,text,text,text\) from public, anon/i);
  assert.match(migration, /grant execute on function public\.madar_update_my_store_profile\(text,text,text,text\) to authenticated/i);
  assert.match(migration, /set store_name = btrim\(p_store_name\),\s+category = btrim\(p_category\),\s+city = btrim\(p_city\),\s+address = btrim\(p_address\)/i);
  const changedColumns = migration.match(/set ([\s\S]*?)where m\.auth_user_id/i)?.[1] || '';
  assert.ok(changedColumns);
  assert.doesNotMatch(changedColumns, /(?:status|commission_percent|auth_user_id|phone|email|owner_name)\s*=/i);
  assert.doesNotMatch(migration, /create policy|grant update|storage\.buckets|storage\.objects/i);
});

test('profile view remains isolated from other routes and never presents invented rating or logo', () => {
  const start = html.indexOf('<div id="page-merchant-account"');
  const end = html.indexOf('<div id="page-forgot-pass-1"', start);
  assert.ok(start >= 0 && end > start);
  const page = html.slice(start, end);
  assert.match(page, /merchant-real-profile-content/);
  assert.doesNotMatch(page, /4\.8|صيدلية مدار الطبية|via\.placeholder|متجر نموذجي/);
  assert.match(html, /id="page-merchant-products"/);
  assert.match(html, /id="page-merchant-orders"/);
  assert.match(html, /id="page-owner-dashboard"/);
  assert.match(html, /id="page-stores-main"/);
  assert.equal(statusLabel('active'), 'نشط');
  assert.equal(statusLabel('unmapped-status'), 'غير محددة');
});
