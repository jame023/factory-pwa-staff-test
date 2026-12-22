import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), {JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom');
const source=fs.readFileSync(new URL('../pages/delivery/index.js',import.meta.url),'utf8').replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
const settle=()=>new Promise(setImmediate);
function environment(listDeliveries) {
  const dom=new JSDOM('<main></main>',{url:'https://example.invalid/#/executive/delivery'}),w=dom.window;
  const root=w.document.querySelector('main'),controller=new w.AbortController(),modals=[],calls=[];
  const scope=vm.createContext({document:w.document,window:w,Intl,Date,Set,Map,URL:w.URL,FormData:w.FormData,setTimeout,clearTimeout,
    APP_MODE:'supabase-line',canEnterData:()=>false,
    escapeHtml:value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])),
    thaiDateTime:value=>String(value),
    deliveryApi:{listDeliveries:filters=>{calls.push(filters);return listDeliveries(filters);}},
    showStatusModal:options=>{modals.push(options);return {update(){},close(){}};}});
  vm.runInContext(source,scope);
  return {dom,w,root,controller,modals,calls,render:()=>scope.render(root,{user:{id:'manager',role:'executive'},signal:controller.signal,showToast(){}}),close(){controller.abort();w.close();}};
}
const record={id:'delivery-1',product:'Safe product',billNumber:'SD123456789',quantity:4,dateTime:'2026-12-07T01:00:00Z',status:'ส่งสำเร็จ'};
test('initial pending delivery history stays inline and never opens a global modal',async()=>{
  let finish;const h=environment(()=>new Promise(resolve=>{finish=resolve;}));await h.render();
  assert.ok(h.root.querySelector('[data-delivery-history] .page-loading'));
  assert.equal(h.modals.length,0);assert.equal(h.root.querySelector('dialog'),null);
  finish({rows:[record],total:1});await settle();
  assert.equal(h.root.querySelector('[data-delivery-history] .page-loading'),null);
  assert.equal(h.root.querySelectorAll('[data-delivery-record]').length,1);
  assert.match(h.root.textContent,/Safe product/);assert.equal(h.modals.length,0);h.close();
});
test('filter-driven history reload shows inline progress and does not open a modal',async()=>{
  let finish;const h=environment(()=>h.calls.length===1?Promise.resolve({rows:[],total:0}):new Promise(resolve=>{finish=resolve;}));
  await h.render();await settle();
  const form=h.root.querySelector('#delivery-filters');form.elements.query.value='SD123456789';form.elements.from.value='2026-12-01';
  form.dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(h.calls.length,2);assert.equal(h.calls[1].query,'SD123456789');assert.equal(h.calls[1].from,'2026-12-01');
  assert.ok(h.root.querySelector('[data-delivery-history] .page-loading'));assert.equal(h.modals.length,0);
  finish({rows:[record],total:1});await settle();
  assert.equal(h.root.querySelectorAll('[data-delivery-record]').length,1);assert.equal(h.modals.length,0);h.close();
});
test('a late history success or failure cannot paint after route abort',async()=>{
  for(const shouldFail of [false,true]) {
    let finish,fail;const h=environment(()=>new Promise((resolve,reject)=>{finish=resolve;fail=reject;}));await h.render();
    h.controller.abort();h.root.innerHTML='<p>Replacement page</p>';
    if(shouldFail)fail(new Error('late error'));else finish({rows:[record],total:1});await settle();
    assert.equal(h.root.textContent,'Replacement page');assert.equal(h.modals.length,0);h.close();
  }
});
