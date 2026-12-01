import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const owner = await readFile(new URL('../order-admin.js', import.meta.url), 'utf8');
const storefrontMigration = await readFile(new URL('../supabase/migrations/20261130180000_customer_storefront_and_owner_order_approval.sql', import.meta.url), 'utf8');
const merchantMigration = await readFile(new URL('../supabase/migrations/20261130150000_real_customer_account_and_merchant_orders.sql', import.meta.url), 'utf8');
const id = '34bd6e4d-394c-418e-b97c-928cd7d63e1d';

function sliceBetween(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `source block exists: ${start}`);
  return source.slice(from, to);
}
function element() { return { innerHTML: '', textContent: '', hidden: true, attrs: {}, dataset:{}, setAttribute(k,v){this.attrs[k]=v;}, insertAdjacentHTML(_where,html){this.innerHTML+=html;}, scrollIntoView(){}, classList:{toggle(){}} }; }

function cartHarness() {
  const elements = new Map(['headerCartBadge','bottomCartBadge','headerCartButton','cartItemsContainer','subTotal','totalAmount'].map(key=>[key,element()]));
  const storage = new Map();
  const toasts=[];
  const context = vm.createContext({
    cart: [], productsData:[{id,name:'Kitr',price:2000,image:'https://img.example/kitr.webp'}],
    document:{getElementById:key=>elements.get(key)||null,querySelector:()=>({setAttribute(k,v){this[k]=v;}})},
    localStorage:{setItem(k,v){storage.set(k,v);},getItem:k=>storage.get(k)||null,removeItem:k=>storage.delete(k)},
    getPendingRealRequest:()=>null,showToast:m=>toasts.push(m),escapeHtml:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;'),
    formatIQD:n=>`${n} د.ع`,updateTotals(n){elements.get('subTotal').textContent=String(n);elements.get('totalAmount').textContent=String(n);},
    console
  });
  const blocks = [
    sliceBetween(html,'function updateCartBadge() {','function saveCartLocally()'),
    sliceBetween(html,'function saveCartLocally() {','function restoreCartLocally()'),
    sliceBetween(html,'function addToCart(name, price, productId, quantity = 1) {','function buyNow(name, price, productId, quantity = 1) {'),
    sliceBetween(html,'function buyNow(name, price, productId, quantity = 1) {','function renderCart() {'),
    sliceBetween(html,'function renderCart() {','// تغيير كمية منتج في السلة'),
    sliceBetween(html,'function changeCartQty(index, change) {','// إزالة منتج من السلة'),
    sliceBetween(html,'function removeFromCart(index) {','// تحديث الإجماليات في الواجهة')
  ];
  vm.runInContext(`const CART_STORAGE_KEY = 'madar_store_cart_v1';\n${blocks.join('\n')}`,context);
  return {context,elements,storage,toasts};
}

test('cart add, quantity, remove, persistent photo and both badges work with local mocks',()=>{
  const {context,elements,storage}=cartHarness();
  assert.equal(vm.runInContext(`addToCart('wrong label',1,'${id}',2)`,context),true);
  assert.deepEqual(JSON.parse(storage.get('madar_store_cart_v1')), [{productId:id,name:'Kitr',price:2000,image:'https://img.example/kitr.webp',qty:2}]);
  assert.equal(elements.get('headerCartBadge').textContent,'2');
  assert.equal(elements.get('bottomCartBadge').textContent,'2');
  vm.runInContext('changeCartQty(0,1)',context);
  assert.equal(elements.get('headerCartBadge').textContent,'3');
  vm.runInContext('renderCart()',context);
  assert.match(elements.get('cartItemsContainer').innerHTML,/src="https:\/\/img\.example\/kitr\.webp"/);
  vm.runInContext('removeFromCart(0)',context);
  assert.equal(elements.get('headerCartBadge').hidden,true);
  assert.equal(elements.get('bottomCartBadge').hidden,true);
  assert.deepEqual(JSON.parse(storage.get('madar_store_cart_v1')),[]);
});

test('customer store cards, details, search and cart use live backend data only',async()=>{
  const names=['homeStoresList','storesDirectory','storeDirectoryCount','storeCategoryTabs','selectedStoreName','selectedStoreCategory','selectedStoreCity','selectedStoreProductCount','selectedStoreMeta','selectedStoreCover','selectedStoreMetaTags','storeDetailProductsGrid','storeDetailCartCount','storeSearchInput','storeSearchResults'];
  const els=new Map(names.map(k=>[k,element()]));
  els.get('storeSearchInput').value='Kitr';
  const routes=[];
  const calls=[];
  const tabButtons=[element(),element(),element()];
  const panels=['products','info','reviews'].map(name=>{const item=element();item.dataset.storeDetailPanel=name;return item;});
  const ctx=vm.createContext({
    storesData:[],storesLoaded:false,storesLoadError:false,selectedStoreId:'',selectedStoreCategory:'الكل',selectedStoreProductCategory:'الكل',storeSearchMode:'all',selectedStoreInfoTab:'about',cart:[],productsLoaded:true,productsLoadError:false,
    productsData:[{id,name:'Kitr',category:'Gh',price:2000,image:'https://img.example/kitr.webp'}],
    document:{getElementById:k=>els.get(k)||null,querySelector:s=>s==='#page-store-details .tab-btn'?tabButtons[0]:null,querySelectorAll:s=>s==='#page-store-details .tab-btn'?tabButtons:s==='#page-store-details [data-store-detail-panel]'?panels:[]},
    supabaseClient:{rpc:async name=>({data:[{id,store_name:'متجر حقيقي',category:'عناية',city:'الموصل',product_count:1,cover_image_url:'https://img.example/store.webp',product_ids:[id]}],error:null})},
    escapeHtml:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;'),
    navigateTo:r=>routes.push(r),addToCart:(...args)=>{calls.push(args);return true;},formatIQD:n=>`${n} د.ع`,window:{scrollTo(){}},console
  });
  vm.runInContext(sliceBetween(html,'function storeById(storeId) {','async function shareSelectedStore()'),ctx);
  await vm.runInContext('loadPublicStores()',ctx);
  assert.match(els.get('homeStoresList').innerHTML,/متجر حقيقي/);
  assert.match(els.get('storesDirectory').innerHTML,/1 منتج منشور/);
  assert.match(els.get('storesDirectory').innerHTML,/store.webp/);
  vm.runInContext(`openStoreDetails('${id}')`,ctx);
  assert.equal(els.get('selectedStoreName').textContent,'متجر حقيقي');
  assert.equal(els.get('selectedStoreCity').textContent,'الموصل');
  assert.equal(els.get('selectedStoreProductCount').textContent,'1');
  assert.equal(els.get('selectedStoreCover').src,'https://img.example/store.webp');
  await vm.runInContext('openSelectedStoreProducts()',ctx);
  assert.deepEqual(routes,['page-store-details','page-store-details']);
  assert.match(els.get('storeDetailProductsGrid').innerHTML,/src="https:\/\/img\.example\/kitr\.webp"/);
  assert.match(els.get('storeDetailProductsGrid').innerHTML,/openProductDetails/);
  assert.match(els.get('storeDetailProductsGrid').innerHTML,/addStoreProductToCart/);
  assert.equal(vm.runInContext(`addStoreProductToCart('${id}')`,ctx),true);
  assert.deepEqual(calls, [['Kitr',2000,id,1]]);
  await vm.runInContext('renderStoreSearchResults()',ctx);
  assert.match(els.get('storeSearchResults').innerHTML,/Kitr/);
  assert.doesNotMatch(els.get('storeSearchResults').innerHTML,/متجر حقيقي/);
});

test('order submission stays authenticated/idempotent; owner approval is narrow and merchant view is scoped',()=>{
  const edge = html.slice(html.indexOf("functions.invoke('create-real-order'"),html.indexOf("functions.invoke('create-real-order'")+700);
  assert.match(html,/functions\.invoke\('create-real-order'/);
  assert.match(edge,/request_id/);
  assert.match(owner,/rpc\('madar_owner_approve_order',\{p_order_id:String\(id\)\}\)/);
  assert.match(owner,/order\.status!=='بانتظار التأكيد'/);
  assert.match(storefrontMigration,/if not public\.madar_is_owner\(\) then/);
  assert.match(storefrontMigration,/current_status is distinct from 'بانتظار التأكيد'/);
  assert.match(storefrontMigration,/set status = 'قيد المعالجة'/);
  assert.match(storefrontMigration,/revoke all on function public\.madar_owner_approve_order\(bigint\) from public, anon/);
  assert.match(storefrontMigration,/grant execute on function public\.madar_owner_approve_order\(bigint\) to authenticated/);
  assert.match(storefrontMigration,/grant execute on function public\.madar_public_storefronts\(\) to anon, authenticated/);
  assert.match(merchantMigration,/m\.auth_user_id = auth\.uid\(\) and m\.status = 'active'/);
  assert.match(merchantMigration,/not exists \([\s\S]*?mp\.merchant_id is distinct from merchant/);
  assert.match(owner,/لا يوجد مزوّد دفع أو توصيل أو إشعارات متصل/);
});

test('signed-in checkout hides stale email/password labels',async()=>{
  const ids=['orderEmailAuthCard','orderAuthStatus','orderEmailField','orderPasswordField','orderSignupNameWrap','orderAuthSubmit','orderAuthToggle','orderAuthSignout','customerOrderName'];
  const nodes=new Map(ids.map(k=>[k,{hidden:false,textContent:'',value:'',autocomplete:''}]));
  const ctx=vm.createContext({document:{getElementById:k=>nodes.get(k)||null},orderAuthMode:'signin'});
  vm.runInContext(sliceBetween(html,'async function updateOrderAuthUI(session) {','async function submitOrderCustomerAuth()'),ctx);
  await vm.runInContext(`updateOrderAuthUI({user:{email:'buyer@example.test',is_anonymous:false,user_metadata:{full_name:'Buyer'}}})`,ctx);
  assert.equal(nodes.get('orderEmailAuthCard').hidden,true);
  assert.equal(nodes.get('orderEmailField').hidden,true);
  assert.equal(nodes.get('orderPasswordField').hidden,true);
  assert.equal(nodes.get('orderAuthSignout').hidden,false);
  assert.equal(nodes.get('customerOrderName').value,'Buyer');
  await vm.runInContext('updateOrderAuthUI(null)',ctx);
  assert.equal(nodes.get('orderEmailAuthCard').hidden,false);
  assert.equal(nodes.get('orderEmailField').hidden,false);
  assert.equal(nodes.get('orderPasswordField').hidden,false);
});

test('real order request submits only canonical product IDs and reuses idempotency key after uncertain response',async()=>{
  const nodes=new Map(['customerOrderName','customerOrderPhone','customerOrderAddress','confirmRealOrderBtn','orderEmailAuthCard'].map(k=>[k,{value:'',disabled:false,scrollIntoView(){}}]));
  nodes.get('customerOrderName').value='Buyer One';
  nodes.get('customerOrderPhone').value='07701234567';
  nodes.get('customerOrderAddress').value='Baghdad, Street 1';
  const storage=new Map([['madar_store_cart_v1',JSON.stringify([{productId:id,name:'Client fake',price:1,qty:2}])]]);
  const calls=[];
  let attempt=0;
  const ctx=vm.createContext({
    cart:[{productId:id,name:'Client fake',price:1,qty:2}],
    document:{getElementById:k=>nodes.get(k)||null},
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    crypto:{randomUUID:()=> 'req-unique-0001'},
    supabaseClient:{auth:{getSession:async()=>({data:{session:{user:{id:'customer-1',is_anonymous:false}}}})},functions:{invoke:async(name,opts)=>{calls.push({name,body:opts.body});attempt++;return attempt===1?{data:null,error:new Error('temporary response loss')}:{data:{id:'417',order_number:'MD-417'},error:null};}}},
    showToast:()=>{},renderCart:()=>{},navigateTo:()=>{},setTimeout:fn=>fn(),console:{error(){}}
  });
  const blocks=sliceBetween(html,'function canonicalRealItems(input) {','async function loadSavedRealOrder()')+'\n'+sliceBetween(html,'async function confirmRealOrder() {','if (supabaseClient) {');
  vm.runInContext(`const REAL_ORDER_ID_KEY='madar_store_real_order_id_v1'; const REAL_ORDER_REQUEST_KEY='madar_store_real_order_request_v1'; const CART_STORAGE_KEY='madar_store_cart_v1';\n${blocks}`,ctx);
  await vm.runInContext('confirmRealOrder()',ctx);
  const pending=JSON.parse(storage.get('madar_store_real_order_request_v1'));
  assert.equal(pending.request_id,'req-unique-0001');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].body.items)),[{product_id:id,qty:2}]);
  assert.equal(calls[0].body.customer.name,'Buyer One');
  assert.equal(nodes.get('confirmRealOrderBtn').disabled,false);
  assert.equal(ctx.cart.length,1,'cart retained when server response is uncertain');
  await vm.runInContext('confirmRealOrder()',ctx);
  assert.equal(calls[1].body.request_id,calls[0].body.request_id);
  assert.equal(storage.get('madar_store_real_order_id_v1'),'417');
  assert.equal(storage.has('madar_store_real_order_request_v1'),false);
  assert.equal(storage.has('madar_store_cart_v1'),false);
  assert.equal(ctx.cart.length,0);
});
