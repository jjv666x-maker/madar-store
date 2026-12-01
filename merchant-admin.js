/* Owner-only trader administration module. No static/sample merchant data. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeImageUrl = value => { try { const url=new URL(String(value||'')); return ['https:','http:'].includes(url.protocol)?url.href:''; } catch (_) { return ''; } };
  const iqd = value => `${Number(value || 0).toLocaleString('en-US')} د.ع`;
  const labels = {active:'نشط',paused:'موقوف مؤقتًا',suspended:'معلّق',closed:'مغلق',pending:'بانتظار المراجعة',needs_info:'معلومات مطلوبة',approved:'مقبول',rejected:'مرفوض',changes_requested:'تعديل مطلوب',held:'معلّق',paid:'مدفوع'};
  const state = {merchants:[], applications:[], products:[], settlements:[], activity:[], activeTab:'overview', selectedMerchantId:null, dataAvailable:false, loading:false};

  function statusText(s) { return labels[s] || s || '—'; }
  function setStatus(message, error=false) {
    const el=$('merchant-admin-status'); if (!el) return;
    el.textContent=message || ''; el.classList.toggle('is-error',error); el.hidden=!message;
  }
  async function verifyOwner() {
    if (!supabaseClient) return false;
    const {data:sessionData,error:sessionError}=await supabaseClient.auth.getSession();
    if (sessionError || !sessionData?.session?.user) return false;
    const {data,error}=await supabaseClient.rpc('madar_is_owner');
    ownerRoleVerified=!error && data===true;
    return ownerRoleVerified;
  }
  window.openOwnerMerchants = async function() {
    if (!(await verifyOwner())) {
      $('owner-merchants-module').hidden=true;
      setStatus('يلزم تسجيل دخول المالك والتحقق من صلاحية الحساب لعرض هذا القسم.',true);
      navigateTo('page-owner-login');
      return;
    }
    document.querySelector('.owner-dashboard-header').hidden=true;
    $('owner-dashboard-main-content').hidden=true;
    $('owner-product-management').hidden=true;
    document.querySelector('.owner-dashboard-demo-banner').hidden=true;
    if($('owner-orders-module'))$('owner-orders-module').hidden=true;
    $('owner-merchants-module').hidden=false;
    document.querySelector('.owner-dashboard-page')?.classList.add('owner-merchants-open');
    document.querySelectorAll('.owner-dashboard-nav button').forEach(b=>b.classList.toggle('active',b.dataset.ownerSection==='owner-requests'));
    showMerchantTab('overview');
    await window.loadOwnerMerchants();
    $('owner-product-management').hidden=true;
    document.querySelector('.owner-dashboard-demo-banner').hidden=true;
    $('owner-merchants-module').scrollIntoView({behavior:'smooth',block:'start'});
  };
  window.closeOwnerMerchants = function() {
    $('owner-merchants-module').hidden=true;
    document.querySelector('.owner-dashboard-page')?.classList.remove('owner-merchants-open');
    document.querySelector('.owner-dashboard-header').hidden=false;
    $('owner-dashboard-main-content').hidden=false;
    document.querySelector('.owner-dashboard-demo-banner').hidden=false;
    if (ownerRoleVerified) { loadOwnerProductsPanel(); if (typeof loadOwnerNotifications === 'function') loadOwnerNotifications(); }
    document.querySelectorAll('.owner-dashboard-nav button').forEach((b,i)=>b.classList.toggle('active',i===0));
    window.scrollTo(0,0);
  };
  window.showMerchantTab = function(tab,button) {
    if (!['overview','merchants','applications','profile','products','settlements'].includes(tab)) return;
    state.activeTab=tab;
    if (button && tab!=='profile') state.selectedMerchantId=null;
    document.querySelectorAll('.merchant-admin-tabs [role=tab]').forEach(b=>{
      const active=b.dataset.merchantTab===tab; b.classList.toggle('active',active); b.setAttribute('aria-selected',String(active));
    });
    document.querySelectorAll('.merchant-admin-panel').forEach(p=>{
      const active=p.dataset.merchantPanel===tab; p.classList.toggle('active',active); p.hidden=!active;
    });
    if (tab==='profile') renderMerchantProfile(state.selectedMerchantId);
    if (tab==='products') renderMerchantProducts();
    if (tab==='settlements') renderMerchantSettlements();
    if (button) button.blur();
  };
  async function readAllRows(table, orderColumn) {
    const rows=[];
    for (let offset=0;;offset+=500) {
      const {data,error}=await supabaseClient.from(table).select('*').order(orderColumn,{ascending:false}).range(offset,offset+499);
      if(error) throw error;
      const page=data||[]; rows.push(...page);
      if(page.length<500) return rows;
    }
  }
  window.loadOwnerMerchants = async function() {
    if (state.loading) return;
    state.loading=true; setStatus('جار تحميل بيانات التجار المحفوظة…');
    try {
      if (!(await verifyOwner())) throw new Error('owner');
      const [merchants,applications,products,settlements,activity]=await Promise.all([
        readAllRows('madar_merchants','created_at'),
        readAllRows('madar_merchant_applications','submitted_at'),
        readAllRows('madar_merchant_products','created_at'),
        readAllRows('madar_merchant_settlements','period_end'),
        readAllRows('madar_merchant_activity','occurred_at')
      ]);
      state.merchants=merchants; state.applications=applications; state.products=products; state.settlements=settlements; state.activity=activity.slice(0,12); state.dataAvailable=true;
      setStatus(''); renderAll();
    } catch (e) {
      state.merchants=[]; state.applications=[]; state.products=[]; state.settlements=[]; state.activity=[]; state.dataAvailable=false;
      renderAll();
      setStatus(e?.message==='owner'?'تعذر إثبات صلاحية المالك؛ لم تُعرض بيانات التجار.':'تعذر تحميل بيانات قسم التجار. تحقق من تطبيق مخطط madar_merchant_management وسياسات قاعدة MADAR.',true);
    } finally { state.loading=false; }
  };
  function renderAll(){renderMetrics();renderChart();renderActivity();renderMerchantRows();renderMerchantApplications();renderMerchantProducts();renderMerchantSettlements();}
  function metric(icon,title,value,tint='blue',note='') {return `<article class="merchant-admin-metric ${tint}"><span class="merchant-admin-metric-icon"><i class="fa-solid ${icon}"></i></span><div><b>${esc(title)}</b><strong>${esc(value)}</strong>${note?`<small>${esc(note)}</small>`:''}</div></article>`;}
  function renderMetrics(){
    if(!state.dataAvailable){const unknown=[metric('fa-store','إجمالي التجار','—','blue'),metric('fa-circle-check','تجار نشطون','—','green'),metric('fa-clock','طلبات معلّقة','—','orange'),metric('fa-wallet','مستحقات معلّقة','—','peach')];$('merchant-admin-metrics').innerHTML=unknown.join('');$('merchant-settlement-metrics').innerHTML=[metric('fa-arrow-trend-up','إجمالي المبيعات المسجلة','—','peach'),metric('fa-percent','عمولة المنصة المسجلة','—','blue'),metric('fa-clock','مستحقات معلّقة','—','orange'),metric('fa-circle-check','مدفوعات مسجّلة','—','green')].join('');return;}
    const merchants=state.merchants, apps=state.applications, settlements=state.settlements;
    const pending=apps.filter(x=>x.status==='pending').length, active=merchants.filter(x=>x.status==='active').length;
    const held=settlements.filter(x=>x.status==='held'||x.status==='pending').reduce((n,x)=>n+Number(x.amount_due_iqd||0),0);
    const paid=settlements.filter(x=>x.status==='paid').reduce((n,x)=>n+Number(x.amount_due_iqd||0),0);
    const list=[metric('fa-store','إجمالي التجار',merchants.length,'blue'),metric('fa-circle-check','تجار نشطون',active,'green'),metric('fa-clock','طلبات معلّقة',pending,'orange'),metric('fa-wallet','مستحقات معلّقة',iqd(held),'peach')];
    $('merchant-admin-metrics').innerHTML=list.join('');
    $('merchant-settlement-metrics').innerHTML=[metric('fa-arrow-trend-up','إجمالي المبيعات المسجلة',iqd(settlements.reduce((n,x)=>n+Number(x.sales_iqd||0),0)),'peach'),metric('fa-percent','عمولة المنصة المسجلة',iqd(settlements.reduce((n,x)=>n+Number(x.commission_iqd||0),0)),'blue'),metric('fa-clock','مستحقات معلّقة',iqd(held),'orange'),metric('fa-circle-check','مدفوعات مسجّلة',iqd(paid),'green')].join('');
  }
  function renderChart(){
    const box=$('merchant-admin-chart'), byMonth=new Map();
    const bucket=key=>{if(!byMonth.has(key))byMonth.set(key,{sales:0,merchants:0});return byMonth.get(key);};
    state.settlements.forEach(x=>{const d=new Date(`${x.period_end}T00:00:00Z`);if(!Number.isFinite(d.getTime()))return;const key=d.toISOString().slice(0,7);bucket(key).sales+=Number(x.sales_iqd||0);});
    state.merchants.forEach(x=>{const d=new Date(x.created_at);if(!Number.isFinite(d.getTime()))return;const key=d.toISOString().slice(0,7);bucket(key).merchants+=1;});
    const rows=[...byMonth.entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-6);
    if(!rows.length){box.innerHTML=`<div class="merchant-admin-empty">${state.dataAvailable?'لا توجد بيانات محفوظة لعرض نمو التجار والمبيعات بعد.':'تعذر تحميل بيانات الرسم البياني الآن.'}</div>`;return;}
    const maxSales=Math.max(1,...rows.map(([,v])=>v.sales)),maxMerchants=Math.max(1,...rows.map(([,v])=>v.merchants));
    box.innerHTML=`<div class="merchant-admin-bars">${rows.map(([month,v])=>`<div class="merchant-admin-bar-item" title="${esc(month)} · ${esc(iqd(v.sales))} · ${esc(v.merchants)} تاجر جديد"><div class="merchant-admin-bar-pair"><i class="merchant-sales-bar" style="--bar-height:${Math.max(5,Math.round(v.sales/maxSales*100))}%"></i><i class="merchant-count-bar" style="--bar-height:${Math.max(5,Math.round(v.merchants/maxMerchants*100))}%"></i></div><span>${esc(month)}</span></div>`).join('')}</div><div class="merchant-admin-chart-legend"><span><i class="merchant-sales-dot"></i>المبيعات المسجلة</span><span><i class="merchant-count-dot"></i>تجار جدد</span></div><small class="merchant-admin-chart-caption">المبيعات من فترات التسوية فقط؛ الارتفاع النسبي لكل لون مستقل.</small>`;
  }
  function renderActivity(){
    const el=$('merchant-admin-activity');
    if(state.activity.length){
      el.className='merchant-admin-activity-list';
      el.innerHTML=state.activity.map(x=>`<article class="merchant-admin-activity-row"><i class="fa-solid fa-clock-rotate-left"></i><span>${esc(x.entity_type==='merchant'?'تاجر':x.entity_type==='application'?'طلب انضمام':'منتج')} · ${esc(statusText(x.new_status||x.previous_status))}</span><time>${esc(new Date(x.occurred_at).toLocaleString('ar-IQ'))}</time></article>`).join('');
      return;
    }
    el.className='merchant-admin-empty';
    el.innerHTML=state.dataAvailable?'لا توجد نشاطات محفوظة بعد.':'تعذر تحميل النشاطات الآن.';
  }
  function noRows(text){return `<div class="merchant-admin-empty"><i class="fa-regular fa-folder-open"></i><span>${esc(text)}</span></div>`;}
  window.renderMerchantRows=function(){
    const host=$('merchant-admin-list'); if(!host)return;
    const query=($('merchant-admin-search')?.value||'').trim().toLocaleLowerCase('ar'), filter=$('merchant-admin-filter')?.value||'all';
    const rows=state.merchants.filter(m=>(filter==='all'||m.status===filter)&&`${m.store_name} ${m.owner_name} ${m.phone} ${m.city}`.toLocaleLowerCase('ar').includes(query));
    host.innerHTML=`<div class="merchant-admin-list-heading"><h3>قائمة التجار <span>${rows.length}</span></h3><button class="merchant-admin-primary" type="button" onclick="openMerchantCreateDialog()"><i class="fa-solid fa-plus"></i> إضافة متجر</button></div>`+(rows.length?rows.map(m=>`<article class="merchant-admin-row"><span class="merchant-admin-store-icon"><i class="fa-solid fa-store"></i></span><div class="merchant-admin-row-main"><b>${esc(m.store_name)}</b><span>${esc(m.category)} · ${esc(m.city)}</span><small>${esc(m.owner_name)} · ${esc(m.phone)}</small></div><span class="merchant-admin-badge ${esc(m.status)}">${esc(statusText(m.status))}</span><button class="merchant-admin-more" type="button" aria-label="تفاصيل ${esc(m.store_name)}" onclick="showMerchantDetails('${esc(m.id)}')"><i class="fa-solid fa-ellipsis-vertical"></i></button><div class="merchant-admin-row-actions"><button type="button" onclick="showMerchantDetails('${esc(m.id)}')">ملف المتجر</button><button type="button" onclick="changeMerchantStatus('${esc(m.id)}','${m.status==='active'?'paused':'active'}')">${m.status==='active'?'إيقاف مؤقت':'تفعيل'}</button><button type="button" onclick="editMerchantCommission('${esc(m.id)}')">${m.commission_percent==null?'تحديد العمولة':`العمولة ${esc(m.commission_percent)}%`}</button></div></article>`).join(''):noRows(query?'لا توجد نتائج مطابقة.':state.dataAvailable?'لا توجد متاجر محفوظة بعد.':'تعذر تحميل بيانات التجار الآن.'));
  };
  window.renderMerchantApplications=function(){
    const host=$('merchant-app-list');if(!host)return;
    const query=($('merchant-app-search')?.value||'').trim().toLocaleLowerCase('ar'),filter=$('merchant-app-filter')?.value||'all';
    const rows=state.applications.filter(a=>(filter==='all'||a.status===filter)&&`${a.store_name} ${a.owner_name} ${a.phone} ${a.city}`.toLocaleLowerCase('ar').includes(query));
    host.innerHTML=rows.length?rows.map(a=>`<article class="merchant-admin-row merchant-admin-application-row"><span class="merchant-admin-store-icon"><i class="fa-solid fa-store"></i></span><div class="merchant-admin-row-main"><b>${esc(a.store_name)}</b><span>${esc(a.category)} · ${esc(a.city)}</span><small>${esc(a.owner_name)} · ${esc(a.phone)} · ${esc(new Date(a.submitted_at).toLocaleDateString('ar-IQ'))}</small></div><span class="merchant-admin-badge ${esc(a.status)}">${esc(statusText(a.status))}</span><button class="merchant-admin-outline" type="button" onclick="showApplicationDetails('${esc(a.id)}')">مراجعة الطلب</button></article>`).join(''):noRows(query?'لا توجد نتائج مطابقة.':state.dataAvailable?'لا توجد طلبات انضمام محفوظة بعد.':'تعذر تحميل طلبات الانضمام الآن.');
  };
  window.renderMerchantProducts=function(){
    const host=$('merchant-product-list');if(!host)return;
    const query=($('merchant-product-search')?.value||'').trim().toLocaleLowerCase('ar'),filter=$('merchant-product-filter')?.value||'all';
    const names=new Map(state.merchants.map(m=>[m.id,m.store_name]));
    const rows=state.products.filter(p=>(!state.selectedMerchantId||p.merchant_id===state.selectedMerchantId)&&(filter==='all'||p.status===filter)&&`${p.name} ${p.category} ${names.get(p.merchant_id)||''}`.toLocaleLowerCase('ar').includes(query));
    host.innerHTML=rows.length?`<div class="merchant-admin-list-heading"><h3>${state.selectedMerchantId?'منتجات المتجر المختار':'قائمة المنتجات'} <span>${rows.length}</span></h3>${state.selectedMerchantId?'<button class="merchant-admin-outline" type="button" onclick="clearMerchantSelection(1)">عرض الكل</button>':''}</div>`+rows.map(p=>{const image=safeImageUrl(p.image_url);return `<article class="merchant-admin-row merchant-admin-product-row"><button class="merchant-admin-product-preview" type="button" aria-label="تفاصيل ${esc(p.name)}" onclick="showMerchantProductDetails('${esc(p.id)}')">${image?`<img src="${esc(image)}" alt="${esc(p.name)}" loading="lazy" onerror="this.hidden=true;this.nextElementSibling.hidden=false">`:''}<span class="merchant-admin-product-placeholder" ${image?'hidden':''}><i class="fa-solid fa-cube" aria-hidden="true"></i></span></button><div class="merchant-admin-row-main"><b>${esc(p.name)}</b><span>${esc(names.get(p.merchant_id)||'متجر غير معروف')} · ${esc(p.category||'—')}</span><small>${esc(iqd(p.price_iqd))}</small></div><span class="merchant-admin-badge ${esc(p.status)}">${esc(statusText(p.status))}</span><button class="merchant-admin-outline merchant-admin-product-details" type="button" onclick="showMerchantProductDetails('${esc(p.id)}')"><i class="fa-solid fa-circle-info" aria-hidden="true"></i> التفاصيل</button>${p.status==='pending'?`<div class="merchant-admin-row-actions"><button class="merchant-product-approve" type="button" onclick="reviewMerchantProduct('${esc(p.id)}','approved')"><i class="fa-solid fa-check" aria-hidden="true"></i> قبول</button><button class="merchant-product-reject" type="button" onclick="reviewMerchantProduct('${esc(p.id)}','rejected')"><i class="fa-solid fa-xmark" aria-hidden="true"></i> رفض</button><button class="merchant-product-changes" type="button" onclick="reviewMerchantProduct('${esc(p.id)}','changes_requested')"><i class="fa-solid fa-pen" aria-hidden="true"></i> طلب تعديل</button></div>`:''}</article>`;}).join(''):noRows(query?'لا توجد نتائج مطابقة.':state.dataAvailable?'لا توجد منتجات مقدمة للمراجعة بعد.':'تعذر تحميل المنتجات الآن.');
  };
  window.showMerchantProductDetails=function(id){
    const p=state.products.find(x=>String(x.id)===String(id));if(!p)return;
    const merchant=state.merchants.find(x=>x.id===p.merchant_id),image=safeImageUrl(p.image_url);
    const imageMarkup=image?`<img class="merchant-admin-detail-product-image" src="${esc(image)}" alt="${esc(p.name)}" onerror="this.hidden=true">`:'';
    const note=p.reviewer_note?`<div><dt>ملاحظة المراجعة</dt><dd>${esc(p.reviewer_note)}</dd></div>`:'';
    $('merchant-admin-detail-body').innerHTML=`<header class="merchant-admin-detail-head">${imageMarkup}<span class="merchant-admin-product-icon"><i class="fa-solid fa-cube"></i></span><div><h3>${esc(p.name)}</h3><span class="merchant-admin-badge ${esc(p.status)}">${esc(statusText(p.status))}</span></div></header><dl class="merchant-admin-detail-list"><div><dt>المتجر</dt><dd>${esc(merchant?.store_name||'متجر غير معروف')}</dd></div><div><dt>الفئة</dt><dd>${esc(p.category||'—')}</dd></div><div><dt>السعر</dt><dd>${esc(iqd(p.price_iqd))}</dd></div><div><dt>تاريخ الإضافة</dt><dd>${esc(p.created_at?new Date(p.created_at).toLocaleString('ar-IQ'):'—')}</dd></div>${note}</dl>${p.status==='pending'?`<div class="merchant-admin-dialog-actions"><button class="merchant-admin-primary" type="button" onclick="reviewMerchantProduct('${esc(p.id)}','approved')"><i class="fa-solid fa-check"></i> قبول ونشر</button><button class="merchant-admin-danger" type="button" onclick="reviewMerchantProduct('${esc(p.id)}','rejected')"><i class="fa-solid fa-xmark"></i> رفض</button><button class="merchant-admin-outline" type="button" onclick="reviewMerchantProduct('${esc(p.id)}','changes_requested')"><i class="fa-solid fa-pen"></i> طلب تعديل</button></div>`:''}`;
    $('merchant-admin-detail').showModal();
  };
  window.renderMerchantSettlements=function(){
    const host=$('merchant-settlement-list');if(!host)return;
    const range=$('merchant-settlement-range')?.value||'30'; let cutoff=null;
    if(range!=='all'){cutoff=new Date();cutoff.setDate(cutoff.getDate()-Number(range));}
    const names=new Map(state.merchants.map(m=>[m.id,m.store_name]));
    const rows=state.settlements.filter(x=>(!state.selectedMerchantId||x.merchant_id===state.selectedMerchantId)&&(!cutoff||new Date(`${x.period_end}T23:59:59Z`)>=cutoff));
    host.innerHTML=rows.length?`${state.selectedMerchantId?'<div class="merchant-admin-list-heading"><h3>تسويات المتجر المختار</h3><button class="merchant-admin-outline" type="button" onclick="clearMerchantSelection(2)">عرض الكل</button></div>':''}<div class="merchant-admin-settlement-head"><span>المتجر</span><span>المبيعات</span><span>العمولة</span><span>المستحق</span><span>الحالة</span></div>`+rows.map(x=>`<article class="merchant-admin-settlement-row"><b>${esc(names.get(x.merchant_id)||'متجر')}</b><span>${esc(iqd(x.sales_iqd))}</span><span>${esc(iqd(x.commission_iqd))}</span><strong>${esc(iqd(x.amount_due_iqd))}</strong><span class="merchant-admin-badge ${esc(x.status)}">${esc(statusText(x.status))}</span><small>${esc(x.period_start)} — ${esc(x.period_end)}</small></article>`).join(''):noRows(state.dataAvailable?'لا توجد سجلات مستحقات ضمن هذه الفترة.':'تعذر تحميل سجلات المستحقات الآن.');
  };
  function renderMerchantProfile(id){
    const host=$('merchant-profile-content');if(!host)return;
    const m=state.merchants.find(x=>x.id===id);
    if(!m){host.innerHTML='<div class="merchant-admin-empty"><i class="fa-regular fa-folder-open"></i><span>اختر متجرًا من القائمة لعرض ملفه.</span></div>';return;}
    const products=state.products.filter(p=>p.merchant_id===m.id);
    const merchantSettlements=state.settlements.filter(x=>x.merchant_id===m.id);
    const sales=merchantSettlements.reduce((n,x)=>n+Number(x.sales_iqd||0),0);
    const due=merchantSettlements.filter(x=>x.status==='held'||x.status==='pending').reduce((n,x)=>n+Number(x.amount_due_iqd||0),0);
    host.innerHTML=`<article class="merchant-admin-profile-card"><div class="merchant-admin-profile-cover"></div><div class="merchant-admin-profile-body"><div class="merchant-admin-profile-title"><span class="merchant-admin-store-icon"><i class="fa-solid fa-store"></i></span><div><h3>${esc(m.store_name)}</h3><p>${esc(m.category)} · ${esc(m.city)}</p></div></div><span class="merchant-admin-badge ${esc(m.status)}">${esc(statusText(m.status))}</span><dl class="merchant-admin-profile-details"><div><dt>اسم المالك</dt><dd>${esc(m.owner_name)}</dd></div><div><dt>الهاتف</dt><dd dir="ltr">${esc(m.phone)}</dd></div><div><dt>البريد</dt><dd>${esc(m.email||'—')}</dd></div><div><dt>العنوان</dt><dd>${esc(m.address||'—')}</dd></div><div><dt>العمولة المحددة</dt><dd>${m.commission_percent==null?'غير محددة':esc(m.commission_percent)+'%'}</dd></div><div><dt>عدد المنتجات المسجلة</dt><dd>${products.length}</dd></div><div><dt>المبيعات المسجلة</dt><dd>${esc(iqd(sales))}</dd></div><div><dt>المستحقات المعلقة</dt><dd>${esc(iqd(due))}</dd></div><div><dt>تاريخ التسجيل</dt><dd>${esc(m.created_at?new Date(m.created_at).toLocaleDateString('ar-IQ'):'—')}</dd></div></dl><div class="merchant-admin-profile-actions"><button type="button" class="merchant-admin-outline" onclick="showMerchantTab('products')"><i class="fa-solid fa-cubes"></i> منتجات المتجر</button><button type="button" class="merchant-admin-outline" onclick="showMerchantTab('settlements')"><i class="fa-solid fa-wallet"></i> تسوياته المسجلة</button><button type="button" class="merchant-admin-outline" onclick="editMerchantCommission('${esc(m.id)}')"><i class="fa-solid fa-percent"></i> تعديل العمولة</button></div></div></article>`;
  }
  window.showMerchantDetails=function(id){state.selectedMerchantId=id;renderMerchantProfile(id);showMerchantTab('profile');};
  window.clearMerchantSelection=function(section){state.selectedMerchantId=null;if(section===1)renderMerchantProducts();else renderMerchantSettlements();};
  window.changeMerchantStatus=async function(id,status){if(!['active','paused','suspended','closed'].includes(status))return;try{if(!await verifyOwner())throw new Error();const {error}=await supabaseClient.from('madar_merchants').update({status,updated_at:new Date().toISOString()}).eq('id',id);if(error)throw error;await loadOwnerMerchants();}catch(_){setStatus('لم يتغير وضع المتجر؛ تعذر حفظ التعديل في قاعدة البيانات.',true);}};
  window.editMerchantCommission=async function(id){const m=state.merchants.find(x=>x.id===id);if(!m)return;const val=window.prompt('أدخل نسبة العمولة (%) من 0 إلى 100:',m.commission_percent??'');if(val===null)return;const value=val.trim()===''?null:Number(val);if(value!==null&&(!Number.isFinite(value)||value<0||value>100)){setStatus('أدخل نسبة بين 0 و100 أو اتركها فارغة.',true);return;}try{if(!await verifyOwner())throw new Error();const {error}=await supabaseClient.from('madar_merchants').update({commission_percent:value,updated_at:new Date().toISOString()}).eq('id',id);if(error)throw error;await loadOwnerMerchants();}catch(_){setStatus('لم تُحفظ العمولة في قاعدة البيانات.',true);}};
  window.showApplicationDetails=function(id){
    const a=state.applications.find(x=>x.id===id);if(!a)return;
    const docs=Object.entries(a.documents||{}).map(([k,v])=>{const url=typeof v==='string'?v:(v&&typeof v.url==='string'?v.url:null);const link=url&&/^https:\/\//i.test(url)?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">فتح المرفق</a>`:null;return `<div><dt>${esc(k)}</dt><dd>${link|| (v?'مرفق':'غير مرفق')}</dd></div>`;}).join('')||'<div><dt>المستندات</dt><dd>لا توجد بيانات مرفقات محفوظة</dd></div>';
    $('merchant-admin-detail-body').innerHTML=`<header class="merchant-admin-detail-head"><span class="merchant-admin-store-icon"><i class="fa-solid fa-store"></i></span><div><h3>${esc(a.store_name)}</h3><span class="merchant-admin-badge ${esc(a.status)}">${esc(statusText(a.status))}</span></div></header><dl class="merchant-admin-detail-list"><div><dt>مقدم الطلب</dt><dd>${esc(a.owner_name)}</dd></div><div><dt>الهاتف</dt><dd dir="ltr">${esc(a.phone)}</dd></div><div><dt>البريد</dt><dd>${esc(a.email||'—')}</dd></div><div><dt>الفئة والمدينة</dt><dd>${esc(a.category)} · ${esc(a.city)}</dd></div><div><dt>العنوان</dt><dd>${esc(a.address||'—')}</dd></div>${docs}</dl><label class="merchant-admin-dialog-field">ملاحظة الإدارة<textarea id="merchant-app-note" maxlength="4000">${esc(a.admin_note||'')}</textarea></label><label class="merchant-admin-dialog-field">المعلومات المطلوبة من المتقدم<textarea id="merchant-app-request" maxlength="2000">${esc(a.requested_info||'')}</textarea></label><div class="merchant-admin-dialog-actions"><button class="merchant-admin-primary" onclick="reviewMerchantApplication('${esc(a.id)}','approved')">قبول الطلب</button><button class="merchant-admin-outline" onclick="reviewMerchantApplication('${esc(a.id)}','needs_info')">طلب استكمال البيانات</button><button class="merchant-admin-danger" onclick="reviewMerchantApplication('${esc(a.id)}','rejected')">رفض الطلب</button></div>`;
    $('merchant-admin-detail').showModal();
  };
  window.reviewMerchantApplication=async function(id,decision){
    if(!['approved','needs_info','rejected'].includes(decision))return;
    const note=$('merchant-app-note')?.value||'', requested=$('merchant-app-request')?.value||'';
    if(decision==='needs_info'&&!requested.trim()){setStatus('اكتب المعلومات المطلوبة قبل حفظ طلب الاستكمال.',true);return;}
    try{if(!await verifyOwner())throw new Error();const {error}=await supabaseClient.rpc('madar_review_merchant_application',{p_application_id:id,p_decision:decision,p_admin_note:note,p_requested_info:requested});if(error)throw error;$('merchant-admin-detail').close();await loadOwnerMerchants();setStatus(`تم حفظ قرار الطلب: ${statusText(decision)}.`);}catch(_){setStatus('لم يُحفظ القرار. تحقق من وجود ترحيل القسم وصلاحية المالك.',true);}
  };
  window.reviewMerchantProduct=async function(id,status){
    const p=state.products.find(x=>x.id===id);if(!p)return;let note='';
    if(status!=='approved'){note=window.prompt(status==='rejected'?'سبب رفض المنتج:':'ما التعديل المطلوب؟');if(note===null)return;if(!note.trim()){setStatus('اكتب سبب القرار قبل حفظه.',true);return;}}
    try{if(!await verifyOwner())throw new Error();const {error}=await supabaseClient.rpc('madar_review_merchant_product',{p_product_id:id,p_decision:status,p_reviewer_note:note});if(error)throw error;await loadOwnerMerchants();setStatus(status==='approved'?'تمت الموافقة ونُشر المنتج في كتالوج الزبائن.':`تم تسجيل مراجعة المنتج: ${statusText(status)}.`);}catch(_){setStatus('لم تُحفظ مراجعة المنتج.',true);}
  };
  window.openMerchantCreateDialog=function(){
    $('merchant-admin-detail-body').innerHTML=`<h3>إضافة متجر إلى سجل التجار</h3><form id="merchant-create-form" class="merchant-admin-create-form"><label>اسم المتجر<input name="store_name" required maxlength="160"></label><label>اسم المالك<input name="owner_name" required maxlength="160"></label><label>رقم الهاتف<input name="phone" required maxlength="40"></label><label>البريد الإلكتروني (اختياري)<input name="email" type="email" maxlength="254"></label><label>التصنيف<input name="category" required maxlength="100"></label><label>المدينة<input name="city" required maxlength="100"></label><label>العنوان (اختياري)<input name="address" maxlength="500"></label><button class="merchant-admin-primary" type="submit">حفظ المتجر</button></form>`;
    $('merchant-create-form').addEventListener('submit',createMerchant);$('merchant-admin-detail').showModal();
  };
  async function createMerchant(event){event.preventDefault();const data=Object.fromEntries(new FormData(event.currentTarget));Object.keys(data).forEach(k=>data[k]=String(data[k]||'').trim());if(!data.email)delete data.email;if(!data.address)delete data.address;try{if(!await verifyOwner())throw new Error();const {error}=await supabaseClient.from('madar_merchants').insert(data);if(error)throw error;$('merchant-admin-detail').close();await loadOwnerMerchants();showMerchantTab('merchants');setStatus('تم حفظ المتجر في قاعدة البيانات.');}catch(_){setStatus('لم يُحفظ المتجر؛ تحقق من البيانات ومخطط قاعدة البيانات.',true);}}
  window.exportMerchantSettlements=function(){
    if(!state.settlements.length){setStatus('لا توجد سجلات مستحقات لتصديرها.');return;}
    const range=$('merchant-settlement-range')?.value||'30'; let cutoff=null;
    if(range!=='all'){cutoff=new Date();cutoff.setDate(cutoff.getDate()-Number(range));}
    const merchantName=new Map(state.merchants.map(m=>[m.id,m.store_name]));
    const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
    const selected=state.settlements.filter(x=>(!state.selectedMerchantId||x.merchant_id===state.selectedMerchantId)&&(!cutoff||new Date(`${x.period_end}T23:59:59Z`)>=cutoff));
    const rows=[['المتجر','بداية الفترة','نهاية الفترة','المبيعات د.ع','العمولة د.ع','المستحق د.ع','الحالة'],...selected.map(x=>[merchantName.get(x.merchant_id)||'',x.period_start,x.period_end,x.sales_iqd,x.commission_iqd,x.amount_due_iqd,statusText(x.status)])];
    const csv='\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n');const a=document.createElement('a'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.href=url;a.download='madar-merchant-settlements.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  document.addEventListener('DOMContentLoaded',()=>{
    const content=$('owner-dashboard-main-content'); if(content)content.dataset.merchantModule='ready';
    $('owner-merchants-module')?.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('merchant-admin-detail')?.open)closeOwnerMerchants();});
  });
})();
