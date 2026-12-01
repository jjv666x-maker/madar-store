import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const section = (id, nextId) => html.slice(html.indexOf(`<div id="${id}"`), html.indexOf(`<div id="${nextId}"`, html.indexOf(`<div id="${id}"`)));
const account = section('page-account', 'page-owner-account');
const addresses = section('page-account-addresses', 'page-account-payments');
const profile = section('page-account-profile', 'page-account-favorites');
const payments = section('page-account-payments', 'page-account-profile');
const favorites = section('page-account-favorites', 'page-offers');
const signup = section('page-customer-signup', 'page-owner-login');
const accountJs = html.slice(html.indexOf('function updateCustomerAccountUI'), html.indexOf('async function loadCustomerAccountOrders'));
const authJs = html.slice(html.indexOf('function customerAuthError'), html.indexOf('// دالة التنقل بين الصفحات'));

test('customer account is personal and omits seller, fake profile and disconnected menus', () => {
  assert.match(account, /customer-account-name/);
  assert.match(account, /customer-account-email/);
  assert.match(account, /customer-journey-title/);
  assert.match(account, /page-account-orders/);
  assert.match(account, /page-account-addresses/);
  assert.doesNotMatch(account, /page-sell-start|page-account-favorites|page-account-payments|example@demo\.test|عضو مميز|اسم تجريبي/);
  assert.doesNotMatch(payments, /25,000|محفظة مدار|Apple Pay|مدى/);
  assert.match(payments, /لا توجد وسيلة دفع/);
  assert.match(favorites, /customer-favorites-list/);
  assert.match(favorites, /customer-favorites-status/);
});

test('customer account shortcuts navigate only to useful customer routes and the journey names real limits', () => {
  assert.match(account, /class="customer-account-shortcuts"/);
  assert.match(account, /navigateTo\('page-home'\).*تصفح المتجر/s);
  assert.match(account, /navigateTo\('page-cart'\).*السلة/s);
  assert.match(account, /navigateTo\('page-account-orders'\).*طلباتي/s);
  assert.match(account, /navigateTo\('page-account-profile'\).*بياناتي/s);
  assert.match(account, /الدفع الإلكتروني وخدمة التوصيل غير مفعّلين/);
  assert.match(account, /خاص بحسابك/);
  assert.doesNotMatch(account, /page-sell-start|page-merchant|page-owner|نشر منتج|رصيد|تقييمات حقيقية/);
  assert.match(html, /#page-account \.customer-shortcut/);
  assert.match(html, /prefers-reduced-motion:reduce/);
});

test('addresses are entered by the customer and loaded from their authenticated account', () => {
  assert.match(addresses, /customer-address-form/);
  assert.match(addresses, /saveCustomerAddress\(event\)/);
  assert.match(html, /madar_customer_addresses/);
  assert.match(html, /customer_id:user\.id/);
  assert.match(html, /deleteCustomerAddress/);
  assert.doesNotMatch(addresses, /حي الوحدة|default_address/);
});

test('favorites persist per customer and display only published catalog products', () => {
  assert.match(html, /madar_customer_favorites/);
  assert.match(html, /loadCustomerFavorites/);
  assert.match(html, /toggleFavorite/);
  assert.match(html, /eq\('is_published',true\)/);
});

test('profile shows only authenticated session data and a real sign-out action', () => {
  assert.match(profile, /customer-profile-name/);
  assert.match(profile, /customer-profile-email/);
  assert.match(profile, /signOutCustomer\(\)/);
  assert.doesNotMatch(profile, /أحمد العتيبي|ahmed\.otaibi@example\.com|عضو مميز|مزايا حصرية|تغيير كلمة المرور|مساعدة والدعم/);
  assert.match(accountJs, /session\?\.user/);
  assert.match(accountJs, /user_metadata\?\.full_name/);
  assert.match(accountJs, /user\?\.email/);
  assert.match(accountJs, /node\.textContent = value/);
  assert.match(accountJs, /auth\.signOut\(\{\s*scope:\s*'local'\s*\}\)/);
});

test('customer authentication uses verified email/password service, not unavailable phone OTP', () => {
  assert.match(html, /id="customer-login-email"[^>]*type="email"/);
  assert.match(authJs, /signInWithPassword\(\{email, password\}\)/);
  assert.match(signup, /id="signup-email"[^>]*type="email"/);
  assert.match(signup, /onsubmit="startCustomerSignup\(event\)"/);
  assert.match(html, /auth\.signUp\(\{email, password, options:\{data:\{full_name:name\}\}\}\)/);
  assert.match(html, /تأكيده قبل تسجيل الدخول|تأكيد إلى بريدك الإلكتروني/);
  assert.doesNotMatch(signup, /signup-phone|customer-otp-preview|SMS|إرسال رمز التحقق/);
  assert.doesNotMatch(authJs, /verifyOtp|\bphone\b/);
});

test('customer order tab opens authenticated My Orders and offers sign-in when logged out', () => {
  assert.match(html, /navigateTo\('page-account-orders', true\); setActiveNav\(this\)/);
  assert.match(html, /page-account-orders', 'page-tracking'/);
  assert.match(html, /سجّل الدخول بالبريد لعرض طلبات حسابك فقط/);
  assert.match(html, /addEventListener\('click', \(\) => navigateTo\('page-customer-login'\)\)/);
});

test('customer Stores fully replaces the old design with live-data screens and working store routes', () => {
  const home = section('page-home', 'page-stores');
  const stores = section('page-stores', 'page-stores-list');
  const storeList = section('page-stores-list', 'page-store-details');
  const storeDetails = section('page-store-details', 'page-store-products');
  const storeProducts = section('page-store-products', 'page-store-search');
  const storeSearch = section('page-store-search', 'page-store-info');
  const storeInfo = section('page-store-info', 'page-product');
  const order = section('page-tracking', 'page-account-main');
  assert.match(home, /المتاجر موصولة|المتاجر/);
  assert.match(home, /العروض والنقاط غير مفعّلة/);
  assert.match(home, /إرسال الطلب لا يعني تحصيل الدفع/);
  assert.doesNotMatch(home, /متجر النور|متجر الأناقة|متجر التقنية|page-rewards|page-offers/);
  assert.equal((html.match(/id="page-stores"/g) || []).length, 1);
  assert.doesNotMatch(html, /id="page-stores-main"|Bakery|Fruits|صيدلية الدواء|مخبز المدينة|متجر الفواكه الطازجة|خبز عادي طازج|4\.8 \(320 تقييم\)|15-25 دقيقة/);
  assert.match(stores, /customer-store-category-grid/);
  assert.match(stores, /openStoreSearch\(\)/);
  assert.match(stores, /openStoreList\(\)/);
  assert.match(storeList, /storeListCategoryTabs|storesList/);
  assert.match(html, /function renderStoreListDirectory\(\)/);
  assert.match(html, /function renderStoreListItem\(store\)/);
  assert.match(storeDetails, /selectedStoreName|storeDetailProductsGrid/);
  assert.match(storeDetails, /openSelectedStoreProducts/);
  assert.match(storeDetails, /navigateTo\('page-cart'\)/);
  assert.match(storeProducts, /storeProductCategoryTabs|storeProductsGrid/);
  assert.match(storeProducts, /storeProductsGrid/);
  assert.match(html, /function addStoreProductToCart\(productId\)/);
  assert.match(html, /onclick=\"openProductDetails\('/);
  assert.match(storeSearch, /storeSearchInput/);
  assert.match(storeSearch, /setStoreSearchMode/);
  assert.match(storeInfo, /storeInfoCity|storeInfoProductCount/);
  assert.match(storeInfo, /showStoreInfoTab/);
  assert.match(storeInfo, /لم تُضف أوقات عمل موثقة/);
  assert.match(html, /madar_public_storefronts/);
  assert.match(html, /productsData\.filter\(product => storeIds\.has\(product\.id\)\)/);
  assert.match(html, /addToCart\(product\.name, product\.price, product\.id, 1\)/);
  for (const id of ['page-offers','page-live-tracking','page-rewards','page-chat','page-reviews','page-driver-details','page-rate-driver','page-report-issue','page-confirm-receipt','page-thankyou']) {
    const start = html.indexOf(`<div id="${id}"`);
    assert.notEqual(start, -1, `${id} exists`);
    const next = html.indexOf('<div id="page-', start + 1);
    const page = html.slice(start, next < 0 ? undefined : next);
    assert.match(page, /القسم غير مفعّل/);
    assert.doesNotMatch(page, /1250 نقطة|خصم 10%|1,246 تقييم|خالد|سائق توضيحي|12 دقيقة|توصيل مجاني/);
  }
  assert.match(order, /التوصيل والتتبع المباشر غير متصلين/);
});
