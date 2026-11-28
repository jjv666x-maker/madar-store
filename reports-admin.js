/* Owner complaints workspace. Read-only shell until an authenticated reports source exists. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = {open:false, view:'overview', snapshot:null};
  const views = ['overview','list','detail','process','filters','stats'];
  const loadProducts=window.loadOwnerProductsPanel;
  if(typeof loadProducts==='function'){
    window.loadOwnerProductsPanel=async function(...args){
      const result=await loadProducts.apply(this,args);
      if(state.open&&$('owner-product-management'))$('owner-product-management').hidden=true;
      return result;
    };
  }

  function status(message, error=false) {
    const el=$('reports-admin-status');
    if(!el)return;
    el.textContent=message||'';
    el.classList.toggle('is-error',error);
    el.hidden=!message;
  }
  async function verifyOwner() {
    try {
      if(typeof supabaseClient==='undefined'||!supabaseClient)return false;
      const {data:sessionData,error:sessionError}=await supabaseClient.auth.getSession();
      if(sessionError||!sessionData?.session?.user)return false;
      const {data,error}=await supabaseClient.rpc('madar_is_owner');
      ownerRoleVerified=!error&&data===true;
      return ownerRoleVerified;
    } catch (_) {return false;}
  }
  function setView(name) {
    if(!views.includes(name))return;
    state.view=name;
    document.querySelectorAll('.reports-admin-tabs [data-report-view]').forEach(button=>{
      const active=button.dataset.reportView===name;
      button.classList.toggle('active',active);
      button.setAttribute('aria-current',active?'page':'false');
    });
    document.querySelectorAll('[data-report-panel]').forEach(panel=>{panel.hidden=panel.dataset.reportPanel!==name;});
    $('owner-reports-module')?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function rememberVisibility() {
    const selectors=['.owner-dashboard-header','#owner-dashboard-main-content','.owner-dashboard-demo-banner','#owner-product-management','#owner-merchants-module','#owner-orders-module','#owner-notifications-view','.owner-dashboard-footer'];
    return {items:selectors.map(selector=>({selector,element:document.querySelector(selector),hidden:document.querySelector(selector)?.hidden})),active:[...document.querySelectorAll('.owner-dashboard-nav button')].map(button=>button.classList.contains('active'))};
  }
  window.openOwnerReports=async function(view='overview') {
    if(state.open){setView(view);return;}
    if(!(await verifyOwner())){window.navigateTo('page-owner-login');return;}
    const module=$('owner-reports-module');if(!module)return;
    state.snapshot=rememberVisibility();
    state.snapshot.items.forEach(item=>{if(item.element)item.element.hidden=true;});
    module.hidden=false;state.open=true;
    document.querySelectorAll('.owner-dashboard-nav button').forEach(button=>button.classList.toggle('active',button.dataset.ownerSection==='owner-reports'));
    status('مصدر البلاغات غير مربوط بعد؛ لم تُقرأ أي سجلات أو تُجرَ أي معالجة.');
    setView(view);
  };
  window.closeOwnerReports=function() {
    if(!state.open)return;
    const module=$('owner-reports-module');if(module)module.hidden=true;
    (state.snapshot?.items||[]).forEach(item=>{if(item.element)item.element.hidden=item.hidden;});
    document.querySelectorAll('.owner-dashboard-nav button').forEach((button,index)=>button.classList.toggle('active',Boolean(state.snapshot?.active?.[index])));
    state.snapshot=null;state.open=false;window.scrollTo({top:0,behavior:'smooth'});
  };
  window.openOwnerReportDetails=()=>window.openOwnerReports('detail');
  window.toggleOwnerReportDetails=()=>window.openOwnerReports('overview');
  window.closeOwnerReportDetails=()=>window.closeOwnerReports();
  window.filterOwnerReports=function() {
    const query=($('reports-admin-search')?.value||'').trim();
    const output=$('reports-admin-search-status');
    if(output)output.textContent=query?'لا يمكن البحث حتى يتصل مصدر البلاغات.':'لا توجد سجلات متصلة للبحث فيها.';
    document.querySelectorAll('.reports-admin-row').forEach(row=>row.hidden=Boolean(query&&!row.textContent.toLocaleLowerCase('ar').includes(query.toLocaleLowerCase('ar'))));
  };
  window.applyOwnerReportFilters=function(){status('لا يمكن تطبيق الفلاتر قبل ربط مصدر بلاغات موثوق.',true);};
  window.resetOwnerReportFilters=function(){
    document.querySelectorAll('#owner-reports-module input').forEach(input=>{if(input.type==='search'||input.type==='date')input.value='';});
    document.querySelectorAll('#owner-reports-module select').forEach(select=>select.selectedIndex=0);
    window.filterOwnerReports();status('أُعيدت الفلاتر؛ لا توجد بيانات بلاغات متصلة.');
  };
  window.exportOwnerReports=function(){status('التصدير غير متاح قبل قراءة بلاغات حقيقية.',true);};
  window.printOwnerReports=function(){status('الطباعة غير متاحة قبل قراءة بلاغات حقيقية.',true);};
  document.addEventListener('click',event=>{
    const navButton=event.target.closest('.owner-dashboard-nav button');
    if(state.open&&navButton&&navButton.dataset.ownerSection!=='owner-reports')window.closeOwnerReports();
    const viewButton=event.target.closest('[data-report-view]');
    if(viewButton){event.preventDefault();setView(viewButton.dataset.reportView);}
    const openButton=event.target.closest('[data-report-open]');
    if(openButton){event.preventDefault();setView(openButton.dataset.reportOpen);}
  },true);
  document.addEventListener('input',event=>{if(event.target?.id==='reports-admin-search')window.filterOwnerReports();});
  document.addEventListener('keydown',event=>{if(state.open&&event.key==='Escape')window.closeOwnerReports();});
})();
