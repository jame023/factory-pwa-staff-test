import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom');
const wait=async check=>{for(let i=0;i<100;i++){if(check())return;await new Promise(r=>setTimeout(r,10));}throw new Error('Timed out waiting for dashboard');};
test('PIN entry, attendance default, section navigation, data responses and logout through mocked RPC',async()=>{
 const dom=new JSDOM('<main id="sip-dashboard-root"></main>',{url:'https://example.invalid/dashboard.html',pretendToBeVisual:true});
 const values={window:dom.window,document:dom.window.document,location:dom.window.location,localStorage:dom.window.localStorage,confirm:()=>true};
 const previous=Object.fromEntries(Object.keys(values).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 for(const [k,v] of Object.entries(values))Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});
 const fetchBefore=globalThis.fetch,intervalBefore=globalThis.setInterval,intervals=[],ticks=[],calls=[];
 globalThis.setInterval=(fn,ms)=>{if(ms===1000)ticks.push(fn);const t=intervalBefore(fn,ms);intervals.push(t);return t;};
 globalThis.fetch=async(url,options)=>{const endpoint=new URL(url).pathname.split('/').at(-1),body=JSON.parse(options.body);calls.push({endpoint,body});let r;
 if(endpoint==='factory_dashboard_pin_login')r=body.p_pin==='123456'?{ok:true,token:'a'.repeat(64)}:{ok:false,code:'INVALID_PIN'};
 else if(endpoint==='factory_dashboard_data')r={ok:true,section:body.p_section,from:body.p_from,to:body.p_to,today:body.p_from,rows:body.p_section==='attendance'?[{name:'Demo Worker',group:'ผลิต',status:'ตรงเวลา',checkIn:'08:00',lateMinutes:0}]:[],extra:{}};
 else r={ok:true};return new Response(JSON.stringify(r),{status:200});};
 try{
 await import('../js/dashboard-page.js');
 await wait(()=>document.querySelector('#pin-form'));
 const form=document.querySelector('#pin-form');document.querySelector('#pin').value='111111';form.dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
 await wait(()=>document.querySelector('#entry-message').textContent.includes('PIN'));
 assert.equal(document.querySelector('.sip-layout'),null);
 document.querySelector('#pin').value='123456';form.dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
 await wait(()=>document.querySelector('#data')?.textContent.includes('Demo Worker'));
 assert.equal(document.querySelector('[data-section="attendance"]').getAttribute('aria-current'),'true');
 assert.equal(document.querySelectorAll('[data-section]').length,6);
 const settings=document.querySelector('#mobile-settings-toggle');assert.equal(settings.getAttribute('aria-expanded'),'false');assert.equal(settings.getAttribute('aria-controls'),'dashboard-settings');settings.click();assert.equal(settings.getAttribute('aria-expanded'),'true');settings.click();assert.equal(settings.getAttribute('aria-expanded'),'false');assert.ok(document.querySelector('#dashboard-settings #size'));assert.ok(document.querySelector('#dashboard-settings #auto'));assert.ok(document.querySelector('#dashboard-settings #logout'));
 assert.deepEqual([...document.querySelector('.sip-header-meta').children].map(x=>x.id),['clock','connection']);
 assert.equal(document.querySelector('#updated'),null);
 assert.equal(document.querySelector('#clock').getAttribute('aria-live'),'off');
 const clockNow=Date.now;const selected='2026-12-01';const filter=document.querySelector('#date');filter.value=selected;filter.dispatchEvent(new dom.window.Event('change'));
 await wait(()=>document.querySelector('#data')?.textContent.includes('Demo Worker'));
 try{
  Date.now=()=>Date.parse('2026-12-22T16:59:58Z');ticks[0]();
  assert.equal(document.querySelector('#clock-time').textContent,'23:59:58');
  const thaiDate=document.querySelector('#clock-date').textContent;assert.match(thaiDate,/22.*2569/);
  Date.now=()=>Date.parse('2026-12-22T16:59:59Z');ticks[0]();assert.equal(document.querySelector('#clock-time').textContent,'23:59:59');
  Date.now=()=>Date.parse('2026-12-22T17:00:00Z');ticks[0]();assert.equal(document.querySelector('#clock-time').textContent,'00:00:00');assert.match(document.querySelector('#clock-date').textContent,/23.*2569/);assert.equal(filter.value,selected,'live clock must not change selected historical date');
 }finally{Date.now=clockNow;}
 document.querySelector('#today').click();await wait(()=>document.querySelector('#data')?.textContent.includes('Demo Worker'));
 assert.ok(document.querySelector('#date').value);
 assert.equal(document.querySelector('#connection').className,'sip-status green');
 assert.ok(document.querySelector('#date'),'data date filter remains available');
 assert.ok(document.querySelector('#refresh'),'manual refresh remains available');
 const scroller=document.querySelector('.sip-table-scroll');
 Object.defineProperty(scroller,'scrollHeight',{value:1000});
 Object.defineProperty(scroller,'clientHeight',{value:100});
 const auto=document.querySelector('#auto');auto.checked=true;auto.dispatchEvent(new dom.window.Event('change'));
 const tick=ticks[0];tick();assert.equal(scroller.scrollTop,2);
 scroller.dispatchEvent(new dom.window.Event('wheel',{bubbles:true}));
 tick();assert.equal(scroller.scrollTop,2,'manual scroll pauses auto movement');
 const originalNow=Date.now;
 try{Date.now=()=>originalNow()+10001;tick();assert.equal(scroller.scrollTop,4,'resumes after manual pause');}finally{Date.now=originalNow;}

 // Simulate the fallback deadline crossing between timer ticks.
 const poll=ticks[1],reads=()=>calls.filter(x=>x.endpoint==='factory_dashboard_data').length;
 const beforePoll=reads(),base=Date.now();
 try{Date.now=()=>base+31000;poll();await wait(()=>reads()===beforePoll+1);await new Promise(r=>setTimeout(r,20));}finally{Date.now=originalNow;}
 document.querySelector('[data-section="production"]').click();
 await wait(()=>document.querySelector('#data').textContent.includes('ยอดแยกเครื่องจักร'));
 assert.ok(calls.some(x=>x.endpoint==='factory_dashboard_data'&&x.body.p_section==='production'));
 document.querySelector('#logout').click();await wait(()=>document.querySelector('#pin-form'));
 assert.ok(!document.body.textContent.includes('Demo Worker'));
 }finally{for(const t of intervals)clearInterval(t);globalThis.fetch=fetchBefore;globalThis.setInterval=intervalBefore;for(const [k,d] of Object.entries(previous)){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}dom.window.close();}
});
