/* Read-only owner order console. It only reads the existing public.orders shape;
   unsupported commerce actions remain visibly unavailable until a verified backend exists. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = value => value == null || value === '' || !Number.isFinite(Number(value)) ? '—' : `${Number(value).toLocaleString('en-US')} د.ع`;
  const statusNames = new Map([
    ['قيد التحضير','قيد التحضير'],['قيد المعالجة','قيد المعالجة'],['قيد التجهيز','قيد التجهيز'],['قيد التوصيل','قيد التوصيل'],['تم التسليم','تم التسليم'],['ملغى','ملغى'],['ملغاة','ملغاة'],
    ['processing','قيد المعالجة'],['pending','بانتظار المعالجة'],['preparing','قيد التجهيز'],['out_for_delivery','قيد التوصيل'],['delivered','تم التسليم'],['cancelled','ملغى'],['canceled','ملغى']
  ]);
  const statusIcon = value => ({'قيد التحضير':'fa-hourglass-half','قيد المعالجة':'fa-gear','قيد التجهيز':'fa-box','قيد التوصيل':'fa-truck-fast','تم التسليم':'fa-circle-check','ملغى':'fa-circle-xmark','ملغاة':'fa-circle-xmark',processing:'fa-gear',pending:'fa-hourglass-half',preparing:'fa-box',out_for_delivery:'fa-truck-fast',delivered:'fa-circle-check',cancelled:'fa-circle-xmark',canceled:'fa-circle-xmark'})[value] || 'fa-circle-info';
  const statusLabel = value => statusNames.get(String(value || '')) || String(value || 'غير محددة');
  const state = {orders:[],loaded:false,loading:false,activeId:null,activeChip:'all'};
  const chipForStatus = value => { const s=String(value||''); if(['تم التسليم','delivered','مكتمل','مكتملة','completed'].includes(s)) return 'completed'; if(['ملغى','ملغاة','cancelled','canceled'].includes(s)) return 'cancelled'; return 'active'; };
  const poPillClass = value => { const s=String(value||''); if(s==='تم التسليم'||s==='delivered') return 'po-green'; if(s==='قيد التوصيل'||s==='out_for_delivery') return 'po-blue'; if(['ملغى','ملغاة','cancelled','canceled'].includes(s)) return 'po-red'; return 'po-orange'; };
  function poFormatDate(v){ const d=new Date(v); if(!Number.isFinite(d.getTime())) return '—'; const pad=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}/${pad(d.getMonth()+1)}/${pad(d.getDate())} - ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  function updateChipCounts(){ if(!state.loaded) return; const counts={all:state.orders.length,active:0,completed:0,cancelled:0}; state.orders.forEach(o=>{ counts[chipForStatus(o.status)]++; }); document.querySelectorAll('.po-chip').forEach(btn=>{ const span=btn.querySelector('span'); const key=btn.dataset?.poChip; if(span&&counts[key]!=null) span.textContent=`(${counts[key]})`; }); }
  window.setOwnerOrderChip=function(chip,btn){ state.activeChip=['all','active','completed','cancelled'].includes(chip)?chip:'all'; document.querySelectorAll('.po-chip').forEach(b=>b.classList.toggle('active',b.dataset?.poChip===state.activeChip)); renderAll(); };

  function setStatus(message, error=false){const el=$('owner-orders-status');if(!el)return;el.textContent=message||'';el.classList.toggle('is-error',error);el.hidden=!message;}
  async function verifyOwner(){
    if(!supabaseClient)return false;
    try{
      const {data:sessionData,error:sessionError}=await supabaseClient.auth.getSession();
      if(sessionError||!sessionData?.session?.user)return false;
      const {data,error}=await supabaseClient.rpc('madar_is_owner');
      ownerRoleVerified=!error&&data===true;return ownerRoleVerified;
    }catch(_){return false;}
  }
  function hideOtherViews(){
    for(const id of ['owner-product-management','owner-merchants-module','owner-notifications-view']){const el=$(id);if(el)el.hidden=true;}
    for(const el of document.querySelectorAll('.owner-dashboard-header,#owner-dashboard-main-content,.owner-dashboard-demo-banner'))el.hidden=true;
  }
  window.openOwnerOrders=async function(orderId=null){
    if(!(await verifyOwner())){navigateTo('page-owner-login');return;}
    hideOtherViews();$('owner-orders-module').hidden=false;
    document.querySelectorAll('.owner-dashboard-nav button').forEach(b=>b.classList.toggle('active',b.dataset.ownerSection==='owner-orders'));
    $('owner-orders-module').scrollIntoView({behavior:'smooth',block:'start'});
    await window.loadOwnerOrders();
    if(orderId)window.openOwnerOrderDetails(orderId);
  };
  window.closeOwnerOrders=function(){
    $('owner-orders-module').hidden=true;
    for(const el of document.querySelectorAll('.owner-dashboard-header,#owner-dashboard-main-content,.owner-dashboard-demo-banner'))el.hidden=false;
    document.querySelectorAll('.owner-dashboard-nav button').forEach((b,i)=>b.classList.toggle('active',i===0));
    if(ownerRoleVerified&&typeof loadOwnerProductsPanel==='function')loadOwnerProductsPanel();
    state.activeId=null;window.scrollTo(0,0);
  };
  async function readAllOrders(){
    const result=[];
    for(let offset=0; ;offset+=250){
      const {data,error}=await supabaseClient.from('orders')
        .select('id,order_number,total_price,customer_name,customer_address,customer_phone,status,created_at,items')
        .order('created_at',{ascending:false}).range(offset,offset+249);
      if(error)throw error;
      const page=Array.isArray(data)?data:[];result.push(...page);
      if(page.length<250)return result;
    }
  }
  window.loadOwnerOrders=async function(){
    if(state.loading)return;state.loading=true;state.loaded=false;setStatus('جار تحميل الطلبات المحفوظة…');
    try{
      if(!(await verifyOwner()))throw new Error('owner');
      state.orders=await readAllOrders();state.loaded=true;populateStatusFilter();renderAll();
      setStatus(state.orders.length?'':'لا توجد طلبات محفوظة في قاعدة MADAR.');
    }catch(error){
      state.orders=[];state.loaded=false;
      $('order-admin-metrics').innerHTML='';$('order-admin-chart').innerHTML='<div class="order-admin-empty">تعذر تحميل بيانات الطلبات بصلاحية المالك الآمنة.</div>';
      $('order-admin-list').innerHTML='<div class="order-admin-empty">لم تُعرض أي بيانات؛ تعذرت قراءة الطلبات بصلاحية المالك.</div>';
      $('order-admin-total-orders').textContent='—';$('order-admin-result-count').textContent='—';
      $('order-admin-report-metrics').innerHTML='';$('order-admin-report-summary').textContent='التقرير غير متاح حتى نجاح قراءة الطلبات بصلاحية المالك.';
      setStatus(error?.message==='owner'?'تعذر إثبات صلاحية المالك.':'تعذرت قراءة الطلبات؛ لم يُفترض أن القائمة فارغة.',true);
    }finally{state.loading=false;}
  };
  function dateOnly(value){const d=new Date(value);return Number.isFinite(d.getTime())?`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`:'';}
  function visibleOrders(){
    const q=($('order-admin-search')?.value||'').trim().toLocaleLowerCase('ar'),status=$('order-admin-status-filter')?.value||'all';
    const from=$('order-admin-date-from')?.value||'',to=$('order-admin-date-to')?.value||'';
    return state.orders.filter(o=>{
      const hay=`${o.order_number||''} ${o.customer_name||''} ${o.customer_phone||''}`.toLocaleLowerCase('ar'),day=dateOnly(o.created_at);
      const chipOk=state.activeChip==='all'||chipForStatus(o.status)===state.activeChip;
      return chipOk&&(!q||hay.includes(q))&&(status==='all'||String(o.status||'')===status)&&(!from||day>=from)&&(!to||day<=to);
    });
  }
  function populateStatusFilter(){
    const select=$('order-admin-status-filter');if(!select)return;const prior=select.value;
    const statuses=[...new Set(state.orders.map(o=>String(o.status||'')).filter(Boolean))].sort((a,b)=>statusLabel(a).localeCompare(statusLabel(b),'ar'));
    select.innerHTML='<option value="all">كل الحالات المحفوظة</option>'+statuses.map(s=>`<option value="${esc(s)}">${esc(statusLabel(s))}</option>`).join('');
    if(statuses.includes(prior))select.value=prior;
  }
  function metric(icon,title,value,color){return `<article class="order-admin-metric ${color||''}"><span class="order-admin-metric-icon"><i class="fa-solid ${icon}"></i></span><div><b>${esc(title)}</b><strong>${esc(value)}</strong></div></article>`;}
  function renderMetrics(rows){
    const total=$('order-admin-total-orders');if(total)total.textContent=(state.loaded?state.orders.length:rows.length).toLocaleString('en-US');
    const counts=new Map();rows.forEach(o=>counts.set(String(o.status||'غير محددة'),(counts.get(String(o.status||'غير محددة'))||0)+1));
    const palette=['orange','blue','green','red'];
    $('order-admin-metrics').innerHTML=[metric('fa-bag-shopping','إجمالي الطلبات',rows.length,'orange'),...[...counts.entries()].map(([s,n],i)=>metric(statusIcon(s),statusLabel(s),n,palette[i%palette.length]))].join('');
  }
  function renderChart(rows){
    const now=new Date(),months=[];for(let i=5;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);months.push({key:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`,label:d.toLocaleDateString('ar-IQ',{month:'short'})});}
    const counts=new Map(months.map(m=>[m.key,0]));rows.forEach(o=>{const k=dateOnly(o.created_at).slice(0,7);if(counts.has(k))counts.set(k,counts.get(k)+1);});
    const max=Math.max(1,...counts.values());
    $('order-admin-chart').innerHTML=rows.length?`<div class="order-admin-bars">${months.map(m=>`<div class="order-admin-bar" title="${esc(m.label)}: ${counts.get(m.key)} طلب"><i style="--bar-height:${Math.max(4,counts.get(m.key)/max*100)}%"></i><span>${esc(m.label)}</span></div>`).join('')}</div><div class="order-admin-chart-legend"><span><i></i> الطلبات المسجلة · آخر ستة أشهر</span></div>`:'<div class="order-admin-empty">سيظهر الرسم عند توفر سجلات حقيقية.</div>';
  }
  function renderReports(rows){
    const groups=new Map();rows.forEach(o=>groups.set(statusLabel(o.status||'غير محددة'),(groups.get(statusLabel(o.status||'غير محددة'))||0)+1));
    $('order-admin-report-metrics').innerHTML=[metric('fa-bag-shopping','الطلبات المصفّاة',rows.length,'orange'),metric('fa-filter','حالات ظاهرة',groups.size,'blue')].join('');
    $('order-admin-report-summary').textContent=rows.length?`ملخص السجلات المطابقة للفلاتر: ${rows.length} طلب. التاجر والخصومات ورسوم التوصيل والعمولات والاستردادات غير متاحة في مخطط الطلبات الحالي.`:'لا توجد سجلات مطابقة للتقرير.';
  }
  function renderAll(){const rows=visibleOrders();renderMetrics(rows);renderChart(rows);renderReports(rows);renderRows(rows);updateChipCounts();}
  function formatDate(v){const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleString('ar-IQ',{dateStyle:'medium',timeStyle:'short'}):'—';}
  function renderRows(rows){
    $('order-admin-result-count').textContent=String(rows.length);
    if(!rows.length){$('order-admin-list').innerHTML=`<div class="order-admin-empty">${state.loaded?(state.orders.length?'لا توجد نتائج مطابقة للفلاتر.':'لا توجد طلبات محفوظة حتى الآن.'):'لا توجد بيانات للعرض.'}</div>`;return;}
    $('order-admin-list').innerHTML=rows.map(o=>`<article class="po-card"><div class="po-thumb"><i class="fa-solid fa-bag-shopping"></i></div><div class="po-info"><div class="po-top"><span class="po-status-pill ${poPillClass(String(o.status||''))}">${esc(statusLabel(o.status))}</span><strong class="po-num">#${esc(o.order_number ?? o.id)}</strong></div><div class="po-date" dir="ltr">${esc(poFormatDate(o.created_at))}</div><div class="po-bottom"><button type="button" class="po-details" onclick="openOwnerOrderDetails('${esc(o.id)}')">تفاصيل الطلب</button><strong class="po-price">${esc(money(o.total_price))}</strong></div></div></article>`).join('');
  }
  function parseItems(value){
    let items=value; if(typeof items==='string'){try{items=JSON.parse(items);}catch(_){return null;}}
    return items;
  }
  function renderItems(value){
    const parsed=parseItems(value);if(parsed==null)return '<div class="order-admin-empty">صيغة تفاصيل الأصناف غير قابلة للعرض.</div>';
    if(Array.isArray(parsed)&&!parsed.length)return '<div class="order-admin-empty">لا توجد تفاصيل أصناف محفوظة لهذا الطلب.</div>';
    if(parsed&&typeof parsed==='object'){
      const list=Array.isArray(parsed)?parsed:[parsed];
      return `<div class="order-admin-items">${list.slice(0,100).map((item,index)=>{
        if(item&&typeof item==='object'&&!Array.isArray(item))return `<article><strong>الصنف ${index+1}</strong><dl>${Object.entries(item).map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(typeof v==='object'&&v!==null?JSON.stringify(v):v)}</dd></div>`).join('')}</dl></article>`;
        return `<article><strong>الصنف ${index+1}</strong><span>${esc(item)}</span></article>`;
      }).join('')}</div>`;
    }
    return `<div class="order-admin-empty">${esc(parsed)}</div>`;
  }
  window.openOwnerOrderDetails=function(id){
    const o=state.orders.find(x=>String(x.id)===String(id));if(!o)return;
    state.activeId=String(id);$('owner-orders-overview').hidden=true;$('order-admin-list').parentElement.hidden=true;$('order-admin-detail').hidden=false;$('order-admin-reports').hidden=true;
    const phone=String(o.customer_phone||'').replace(/[^+0-9]/g,'');
    const map=o.customer_address?`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(String(o.customer_address))}`:null;
    $('order-admin-detail-content').innerHTML=`<div class="order-admin-detail-banner"><div><strong id="order-admin-detail-title">طلب #${esc(o.order_number ?? o.id)}</strong><div><small>${esc(formatDate(o.created_at))}</small></div></div><span class="order-admin-row-status"><i class="fa-solid ${statusIcon(String(o.status||''))}"></i>${esc(statusLabel(o.status))}</span></div>
      <section class="order-admin-detail-card"><h4>بيانات العميل في سجل الطلب</h4><div class="order-admin-detail-grid"><div class="order-admin-detail-field"><small>الاسم</small><strong>${esc(o.customer_name||'—')}</strong></div><div class="order-admin-detail-field"><small>الهاتف</small>${phone?`<a dir="ltr" href="tel:${esc(phone)}">${esc(o.customer_phone)}</a>`:'<strong>—</strong>'}</div><div class="order-admin-detail-field"><small>عنوان التوصيل</small><strong>${esc(o.customer_address||'—')}</strong></div></div><p class="order-admin-map-note">لا يوجد ملف عميل منفصل أو ربط موثّق بملف العميل؛ هذه بيانات لقطة الطلب فقط.</p></section>
      <section class="order-admin-detail-card"><h4>التاجر</h4><div class="order-admin-empty">لا يوجد معرّف أو رابط تاجر في مخطط orders الحالي؛ ملف التاجر غير متاح لهذا الطلب.</div></section>
      <section class="order-admin-detail-card"><h4>محتويات الطلب المحفوظة</h4>${renderItems(o.items)}<div class="order-admin-total"><div class="grand"><span>الإجمالي المسجل</span><strong>${esc(money(o.total_price))}</strong></div><p>لا تتوفر حقول منفصلة مؤكدة للخصم أو رسوم التوصيل أو العمولة.</p></div></section>
      <section class="order-admin-detail-card"><h4>التوصيل والتتبع</h4>${map?`<p class="order-admin-map-note">العنوان المسجل ليس تتبعًا مباشرًا للمندوب. <a href="${esc(map)}" target="_blank" rel="noopener noreferrer">فتح عنوان التوصيل على الخريطة</a></p>`:'<div class="order-admin-empty">لا يوجد عنوان محفوظ. بيانات المندوب وموقعه ومراحل التوصيل غير مرتبطة.</div>'}</section>
      <section class="order-admin-detail-card"><h4>موافقة الطلب</h4>${o.status==='بانتظار التأكيد' && /^\d+$/.test(String(o.id)) ? `<p>الطلب محفوظ وينتظر قرار المالك. الاعتماد يغيّر حالته إلى «قيد المعالجة» فقط؛ لا ينفّذ دفعًا أو توصيلًا ولا يرسل إشعارًا.</p><button type="button" class="order-admin-approve" onclick="approveOwnerOrder('${esc(o.id)}')">اعتماد الطلب</button>` : `<div class="order-admin-empty">${esc(statusLabel(o.status))} · لا يوجد إجراء اعتماد لهذا الطلب.</div>`}<div id="owner-order-approval-status" role="status" aria-live="polite"></div></section>
      <section class="order-admin-detail-card"><h4>الدفع والتوصيل والإشعارات</h4><div class="order-admin-empty">لا يوجد مزوّد دفع أو توصيل أو إشعارات متصل؛ تغيير الحالة لا يعني تحصيلًا أو تسليمًا.</div></section>
      <section class="order-admin-detail-card"><h4>سجل العمليات</h4><div class="order-admin-empty">لا يوجد سجل عمليات منفصل مرتبط بالطلبات في المخطط الحالي.</div></section>`;
    $('order-admin-detail').scrollIntoView({behavior:'smooth',block:'start'});
  };
  window.approveOwnerOrder=async function(id){
    const order=state.orders.find(row=>String(row.id)===String(id));
    if(!order||order.status!=='بانتظار التأكيد'||!/^\d+$/.test(String(id))){setStatus('هذا الطلب غير موجود أو لم يعد ينتظر الاعتماد.',true);return;}
    const button=$('order-admin-detail-content')?.querySelector('.order-admin-approve');
    if(button){button.disabled=true;button.textContent='جار الاعتماد…';}
    try{
      if(!(await verifyOwner()))throw new Error('owner');
      if(!supabaseClient?.rpc)throw new Error('rpc');
      const {data,error}=await supabaseClient.rpc('madar_owner_approve_order',{p_order_id:String(id)});
      if(error)throw error;
      if(data!=='قيد المعالجة')throw new Error('unexpected');
      order.status=data;
      renderAll();
      window.openOwnerOrderDetails(id);
      setStatus(`تم اعتماد الطلب #${order.order_number ?? order.id}؛ حالته الآن قيد المعالجة.`,false);
    }catch(error){
      const message=error?.message==='owner'?'تعذر إثبات صلاحية المالك؛ لم يتغير الطلب.':'تعذر اعتماد الطلب؛ لم يُفترض نجاح التغيير.';
      setStatus(message,true);
      window.openOwnerOrderDetails(id);
    }
  };
  window.closeOrderDetails=function(){state.activeId=null;$('order-admin-detail').hidden=true;$('order-admin-reports').hidden=false;$('owner-orders-overview').hidden=false;$('order-admin-list').parentElement.hidden=false;renderAll();};
  window.printActiveOrderInvoice=function(){
    const o=state.orders.find(x=>String(x.id)===state.activeId);if(!o)return;
    const html=printDocument(`ملخص الطلب #${o.order_number ?? o.id}`,`<p>الحالة: ${esc(statusLabel(o.status))}</p><p>التاريخ: ${esc(formatDate(o.created_at))}</p><p>العميل: ${esc(o.customer_name||'—')} · ${esc(o.customer_phone||'—')}</p><p>عنوان التوصيل: ${esc(o.customer_address||'—')}</p>${renderItems(o.items)}<h2>الإجمالي المسجل: ${esc(money(o.total_price))}</h2><p>الخصومات ورسوم التوصيل والعمولات غير متاحة كلٌّ على حدة.</p>`);
    printFrame(html);
  };
  function csvCell(value){let s=String(value??'');if(/^[\s]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
  function downloadCsv(filename,rows){const csv='\ufeff'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  window.exportOwnerOrders=function(){const rows=visibleOrders();if(!state.loaded){setStatus('لا يمكن التصدير قبل نجاح قراءة الطلبات.',true);return;}if(!rows.length){setStatus('لا توجد طلبات مطابقة للتصدير.');return;}downloadCsv('madar-orders.csv',[['رقم الطلب','الحالة','التاريخ','اسم العميل','هاتف العميل','عنوان التوصيل','الإجمالي د.ع'],...rows.map(o=>[o.order_number,statusLabel(o.status),o.created_at,o.customer_name,o.customer_phone,o.customer_address,o.total_price])]);};
  function printDocument(title,body){return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#18233d}h1{font-size:22px}table{width:100%;border-collapse:collapse}th,td{padding:8px;border:1px solid #ccd2dd;text-align:right}article,dl{margin:8px 0;padding:8px;border:1px solid #ddd}dt{font-weight:bold}dd{margin:2px 0 8px}@media print{body{padding:8px}}</style><h1>${esc(title)}</h1>${body}</html>`;}
  function printFrame(html){
    const frame=document.createElement('iframe');frame.setAttribute('title','معاينة الطباعة');frame.style.cssText='position:fixed;width:0;height:0;border:0;right:0;bottom:0';document.body.appendChild(frame);
    let printed=false;const print=()=>{if(printed)return;printed=true;try{frame.contentWindow.focus();frame.contentWindow.print();}catch(_){setStatus('تعذرت الطباعة في هذا المتصفح.',true);}setTimeout(()=>frame.remove(),1000);};
    frame.onload=print;const doc=frame.contentDocument;doc.open();doc.write(html);doc.close();
    if(doc.readyState==='complete')setTimeout(print,0);
  }
  window.printOwnerOrderReport=function(){const rows=visibleOrders();if(!state.loaded){setStatus('لا يمكن الطباعة قبل نجاح قراءة الطلبات.',true);return;}if(!rows.length){setStatus('لا توجد طلبات مطابقة للطباعة.');return;}const table=`<table><thead><tr><th>رقم الطلب</th><th>الحالة</th><th>التاريخ</th><th>العميل</th><th>الهاتف</th><th>الإجمالي</th></tr></thead><tbody>${rows.map(o=>`<tr><td>#${esc(o.order_number ?? o.id)}</td><td>${esc(statusLabel(o.status))}</td><td>${esc(formatDate(o.created_at))}</td><td>${esc(o.customer_name)}</td><td>${esc(o.customer_phone)}</td><td>${esc(money(o.total_price))}</td></tr>`).join('')}</tbody></table>`;printFrame(printDocument('تقرير الطلبات المحفوظة',table));};
  function refreshFilters(){renderAll();}
  document.addEventListener('DOMContentLoaded',()=>{
    for(const id of ['order-admin-search'])$(id)?.addEventListener('input',refreshFilters);
    for(const id of ['order-admin-status-filter','order-admin-date-from','order-admin-date-to'])$(id)?.addEventListener('change',refreshFilters);
    const merchant=$('order-admin-merchant-filter');if(merchant){merchant.disabled=true;merchant.title='لا يوجد ربط تاجر موثق في جدول orders الحالي';merchant.innerHTML='<option value="all">التاجر غير مرتبط</option>';}
  });
})();
