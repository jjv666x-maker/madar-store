import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
const merchant = await readFile(new URL('../merchant-admin.js', import.meta.url), 'utf8');
const ownerPanel = html.slice(html.indexOf('async function loadOwnerProductsPanel()'), html.indexOf('async function saveOwnerProduct(event)'));
const notificationCode = html.slice(html.indexOf('async function readOwnerCount('), html.indexOf('async function openOwnerAccount()'));
const productRender = merchant.slice(merchant.indexOf('window.renderMerchantProducts=function()'), merchant.indexOf('window.renderMerchantSettlements=function()'));

test('owner platform product creation/publishing is retained and list uses saved image and details only', () => {
  assert.match(html, /id="owner-product-form"[^>]*onsubmit="saveOwnerProduct\(event\)"/);
  assert.match(html, /انشره في واجهة المتجر بعد الحفظ/);
  assert.match(html, /async function saveOwnerProduct\(event\)/);
  assert.match(ownerPanel, /from\('products'\)/);
  assert.match(ownerPanel, /is\('merchant_product_id', null\)/);
  assert.match(ownerPanel, /image_url,description,is_published/);
  assert.match(ownerPanel, /row\.image_url/);
  assert.match(ownerPanel, /row\.description/);
  assert.match(ownerPanel, /owner-product-list-details/);
  assert.match(ownerPanel, /onerror=/);
  assert.doesNotMatch(ownerPanel, /via\.placeholder|seed|sample|mock/i);
});

test('owner merchant product review shows actual thumbnails and opens sourced record details', () => {
  assert.match(productRender, /safeImageUrl\(p\.image_url\)/);
  assert.match(productRender, /showMerchantProductDetails\('\$\{esc\(p\.id\)\}'\)/);
  assert.match(productRender, /reviewMerchantProduct\('\$\{esc\(p\.id\)\}','approved'\)/);
  assert.match(productRender, /reviewMerchantProduct\('\$\{esc\(p\.id\)\}','rejected'\)/);
  assert.match(merchant, /window\.showMerchantProductDetails=function\(id\)/);
  assert.match(merchant, /p\.reviewer_note/);
  assert.match(merchant, /p\.created_at/);
  assert.match(merchant, /new URL\(String\(value\|\|''\)\)/);
  assert.match(merchant, /src=\"\$\{esc\(image\)\}\"/);
  assert.doesNotMatch(productRender, /via\.placeholder|static product/i);
});

test('owner alert counts come from owner-authorized persisted records and failures never become zero', () => {
  for (const table of ["'orders'", "'madar_merchant_applications'", "'madar_merchant_products'", "'madar_merchants'"]) assert.ok(notificationCode.includes(table), `missing source ${table}`);
  assert.match(notificationCode, /verifyOwnerForProductAccess\(\)/);
  assert.match(notificationCode, /count:'exact', head:true/);
  assert.match(notificationCode, /'بانتظار التأكيد'/);
  assert.match(notificationCode, /\['pending','paused','suspended'\]/);
  assert.match(notificationCode, /count === null/);
  assert.match(notificationCode, /anyFailure \? null/);
  assert.match(notificationCode, /مصدر البلاغات غير موصول/);
  assert.match(notificationCode, /لا توجد إشعارات دفع\/فورية/);
  assert.doesNotMatch(notificationCode, /\.insert\(|\.update\(|\.delete\(/);
});

test('owner alert actions route to their corresponding real filtered sections', () => {
  assert.match(notificationCode, /await openOwnerOrders\(\)/);
  assert.match(notificationCode, /filter\.value = 'بانتظار التأكيد'/);
  assert.match(notificationCode, /await openOwnerMerchants\(\)/);
  assert.ok(notificationCode.includes("kind === 'application' || activityKind === 'application' ? 'applications'"));
  assert.ok(notificationCode.includes("kind === 'product' || activityKind === 'product' ? 'products'"));
  assert.match(notificationCode, /filter\.value = 'pending'/);
  assert.match(notificationCode, /showApplicationDetails\(recordId\)/);
  assert.match(notificationCode, /showMerchantProductDetails\(recordId\)/);
  assert.match(notificationCode, /showMerchantDetails\(recordId\)/);
});

test('new styling stays within the owner product and notification views', () => {
  for (const selector of ['#page-owner-dashboard .owner-product-list-card','#page-owner-dashboard .owner-notification-badge','.owner-merchants-module .merchant-admin-product-preview','.owner-merchants-module .merchant-admin-product-row']) assert.ok(css.includes(selector), `missing scoped style ${selector}`);
  assert.doesNotMatch(css, /(^|\n)\.merchant-admin-product-preview\s*\{/);
  assert.doesNotMatch(css, /(^|\n)\.owner-product-list-card\s*\{/);
});

test('owner merchant product renderer displays a saved photo, status actions, and escaped record details', async () => {
  const { runInNewContext } = await import('node:vm');
  const host = { innerHTML:'' }, detailBody = { innerHTML:'' }, dialog = { showModal(){ this.open=true; } };
  const elements = {
    'merchant-product-list':host,
    'merchant-product-search':{value:''},
    'merchant-product-filter':{value:'all'},
    'merchant-admin-detail-body':detailBody,
    'merchant-admin-detail':dialog
  };
  const context = {
    window:{}, document:{getElementById:id=>elements[id]},
    state:{selectedMerchantId:null,dataAvailable:true,merchants:[{id:'m1',store_name:'متجر فعلي'}],products:[{id:'p1',merchant_id:'m1',name:'<منتج>',category:'غذاء',price_iqd:1200,image_url:'https://images.example/item.jpg',status:'pending',reviewer_note:'ملاحظة محفوظة',created_at:'2026-12-01T08:00:00Z'}]},
    $:id=>elements[id], esc:value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
    iqd:value=>`${Number(value).toLocaleString('en-US')} د.ع`, safeImageUrl:value=>{try{const u=new URL(String(value||''));return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}},
    statusText:value=>value==='pending'?'بانتظار المراجعة':value, noRows:text=>text
  };
  const start=merchant.indexOf('  window.renderMerchantProducts=function(){');
  const end=merchant.indexOf('  window.renderMerchantSettlements=function(){',start);
  assert.ok(start>=0&&end>start);
  runInNewContext(merchant.slice(start,end),context);
  context.window.renderMerchantProducts();
  assert.match(host.innerHTML,/src="https:\/\/images\.example\/item\.jpg"/);
  assert.match(host.innerHTML,/onerror=/);
  assert.match(host.innerHTML,/reviewMerchantProduct\('p1','approved'\)/);
  context.window.showMerchantProductDetails('p1');
  assert.match(detailBody.innerHTML,/&lt;منتج&gt;/);
  assert.match(detailBody.innerHTML,/ملاحظة محفوظة/);
  assert.equal(dialog.open,true);
  context.state.products[0].image_url='javascript:alert(1)';
  context.window.renderMerchantProducts();
  assert.doesNotMatch(host.innerHTML,/javascript:/);
  assert.match(host.innerHTML,/merchant-admin-product-placeholder/);
});

test('notification loader aggregates real counts, hides partial totals, and never invents report records', async () => {
  const { runInNewContext } = await import('node:vm');
  async function run(counts) {
    const list={innerHTML:''}, status={textContent:''}, empty={hidden:false};
    const badge={hidden:true,textContent:'',attrs:{},setAttribute(k,v){this.attrs[k]=v;}};
    const filters=Array.from({length:4},()=>({dataset:{notificationFilter:'all'},classList:{toggle(){}}}));
    const elements={'owner-notification-list':list,'owner-notifications-status':status,'owner-notifications-empty':empty,'owner-notification-badge':badge};
    const client={from(table){return {select(){const q={table,field:null,eq(field,value){this.field=value;return this;},in(field,value){this.field=value;return this;},order(){return this;},limit(){return this;},then(resolve){if(table==='madar_merchant_activity'){resolve({data:counts.activity||[],error:null});return;}resolve({count:counts[table],error:counts[table]===undefined?new Error('unavailable'):null});}};return q;}};}};
    const context={window:{},document:{getElementById:id=>elements[id],querySelectorAll:selector=>selector==='.owner-notification-filters button'?filters:[]},supabaseClient:client,verifyOwnerForProductAccess:async()=>true,escapeHtml:value=>String(value??'').replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[c]))};
    const start=html.indexOf('        const ownerNotificationCounts =');
    const end=html.indexOf('        async function openOwnerAccount()',start);
    assert.ok(start>=0&&end>start);
    runInNewContext(html.slice(start,end),context);
    await context.loadOwnerNotifications();
    return {list,status,badge,empty};
  }
  const success=await run({orders:2,madar_merchant_applications:1,madar_merchant_products:3,madar_merchants:4,activity:[{entity_type:'product',entity_id:'product-42',action:'updated',previous_status:'pending',new_status:'approved',occurred_at:'2026-12-01T08:00:00Z'}]});
  assert.equal(success.badge.hidden,false);
  assert.equal(success.badge.textContent,'10');
  assert.match(success.list.innerHTML,/2 سجلًا محفوظًا/);
  assert.match(success.list.innerHTML,/3 منتجًا محفوظًا/);
  assert.match(success.list.innerHTML,/مصدر البلاغات غير موصول/);
  assert.match(success.list.innerHTML,/آخر إجراءات التجار المسجلة/);
  assert.match(success.list.innerHTML,/تعديل منتج/);
  assert.match(success.list.innerHTML,/openOwnerNotificationTarget\('activity-product','product-42'\)/);
  assert.doesNotMatch(success.list.innerHTML,/بلاغات[^<]*<b class="owner-notification-count">/);
  const partial=await run({orders:2,madar_merchant_applications:null,madar_merchant_products:0,madar_merchants:0});
  assert.equal(partial.badge.hidden,true);
  assert.match(partial.status.textContent,/الأعداد غير المكتملة مخفية/);
  assert.match(partial.list.innerHTML,/تعذرت قراءة سجل طلبات التجار/);
  assert.doesNotMatch(partial.list.innerHTML,/0 سجلًا محفوظًا/);
});

test('activity shortcuts open the matching owner detail from the saved activity ID', async () => {
  const { runInNewContext } = await import('node:vm');
  const calls=[];
  const elements={
    'order-admin-status-filter':{options:[],value:'',dispatchEvent(){}},
    'merchant-app-filter':{options:[{value:'pending'}],value:'all',dispatchEvent(){calls.push('application-filter');}},
    'merchant-product-filter':{options:[{value:'pending'}],value:'all',dispatchEvent(){calls.push('product-filter');}}
  };
  const context={
    closeOwnerNotifications(){calls.push('close');},
    openOwnerOrders:async()=>calls.push('orders'),
    openOwnerMerchants:async()=>calls.push('merchants'),
    showMerchantTab:tab=>calls.push(`tab:${tab}`),
    showApplicationDetails:id=>calls.push(`application:${id}`),
    showMerchantProductDetails:id=>calls.push(`product:${id}`),
    showMerchantDetails:id=>calls.push(`merchant:${id}`),
    document:{getElementById:id=>elements[id]},
    Event:class {constructor(type){this.type=type;}}
  };
  const start=html.indexOf('        async function openOwnerNotificationTarget(');
  const end=html.indexOf('        async function openOwnerAccount()',start);
  assert.ok(start>=0&&end>start);
  runInNewContext(html.slice(start,end),context);
  await context.openOwnerNotificationTarget('activity-application','application-42');
  assert.deepEqual(calls,['close','merchants','tab:applications','application:application-42']);
  calls.length=0;
  await context.openOwnerNotificationTarget('activity-product','product-42');
  assert.deepEqual(calls,['close','merchants','tab:products','product:product-42']);
  calls.length=0;
  await context.openOwnerNotificationTarget('activity-merchant','merchant-42');
  assert.deepEqual(calls,['close','merchants','tab:merchants','merchant:merchant-42']);
});
