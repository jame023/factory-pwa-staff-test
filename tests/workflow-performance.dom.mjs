import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {webcrypto} from 'node:crypto';
const require=createRequire(import.meta.url),{JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom');
const root=path.resolve(import.meta.dirname,'..');
const plain=s=>s.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
function run(scope,file,returned){return vm.runInContext('(function(){'+plain(fs.readFileSync(path.join(root,file),'utf8'))+';return {'+returned+'};})()',scope);}
async function calendar({records=new Map(),owner='employee-1'}={}){
 const dom=new JSDOM('<main id="page-root"></main>',{url:'https://example.invalid/#/executive/calendar'}),w=dom.window,page=w.document.getElementById('page-root');
 let confirmations=0;w.confirm=()=>{confirmations++;return false;};
 const scope=vm.createContext({URL,URLSearchParams,Date,Intl,Set,Map,crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,Event:w.Event,
  navigator:{locks:{request:async(name,action)=>action()}},readDraftRecord:async key=>records.get(key),writeDraftRecord:async(key,value)=>{if(value===undefined)records.delete(key);else records.set(key,value);},
  window:w,document:w.document,location:w.location,sessionStorage:w.sessionStorage,FormData:w.FormData,
  APP_MODE:'supabase-line',readNotificationTarget:()=>({}),normalizeRoute:()=>'/executive/calendar',canonicalGroup:g=>g==='ออฟฟิต'?'ออฟฟิศ':g,
  canManage:()=>true,getAuthContext:()=>({authenticated:true,active:true,employee_id:owner,session_id:'session-1',permissions_version:'v1',groups:['สกรีน'],selected_group:'สกรีน'}),mockLiveEnabled:false,
  calendarApi:{readCalendar:async()=>({groups:['สกรีน'],entries:[],approvedLeaves:[]})},
  pageBusy:()=>false,isStatusModalOpen:()=>false,requireOnlineAction:()=>true,confirmAction:async()=>false});
 Object.assign(scope,run(scope,'js/utils.js','escapeHtml,bangkokToday,thaiDate'));
 Object.assign(scope,run(scope,'js/utils.js','thaiDateTime'));
 Object.assign(scope,run(scope,'js/live-updates.js','isReadOnlyFilter'));
 Object.assign(scope,run(scope,'components/calendar-day-picker.js','openCalendarDayPicker'));
 Object.assign(scope,run(scope,'js/local-drafts.js','createLocalDraftStore'));
 Object.assign(scope,run(scope,'components/local-draft-controls.js','createDraftControls'));
 Object.assign(scope,run(scope,'js/app-update-guard.js','readAppUpdateState,registerAppUpdateProtection'));
 const router=run(scope,'js/router.js','setRoot:r=>{pageRoot=r;},markDirty,leaveCurrentPage');
 router.setRoot(page);page.addEventListener('change',router.markDirty,true);page.addEventListener('input',router.markDirty,true);
 await run(scope,'pages/calendar/index.js','render').render(page,{workspace:'executive',user:{role:'admin',groups:['สกรีน']},showToast(){}});
 return {dom,w,page,scope,router,records,get confirmations(){return confirmations;}};
}
test('calendar staged days remain protected when redraw has replaced the edited form',async()=>{
 const h=await calendar();h.page.querySelector('[data-date]').click();
 const status=h.page.querySelector('[data-day-type]');status.click();h.w.document.querySelector('[data-calendar-type="หยุด"]').click();
 assert.equal(h.scope.readAppUpdateState().dirty,true);
 assert.equal(h.router.leaveCurrentPage(),false);assert.equal(h.confirmations,1);
 assert.equal(h.page.querySelector('[data-save]').disabled,false);h.dom.window.close();
});
test('an untouched calendar can be left without a discard warning',async()=>{
 const h=await calendar();assert.equal(h.router.leaveCurrentPage(),true);assert.equal(h.confirmations,0);h.dom.window.close();
});

async function until(condition){for(let i=0;i<60;i++){if(condition())return;await new Promise(resolve=>setTimeout(resolve,5));}throw new Error('UI did not settle');}
test('calendar draft survives reopening, requires explicit restore, and stays isolated by account',async()=>{
 const records=new Map(),first=await calendar({records});
 first.page.querySelector('[data-date]').click();first.page.querySelector('[data-apply-type="หยุด"]').click();
 first.page.querySelector('[data-draft-save]').click();await until(()=>first.page.querySelector('[data-draft-status]').textContent.includes('เก็บร่างในเครื่องแล้ว'));first.dom.window.close();
 const reopened=await calendar({records});assert.equal(reopened.page.querySelector('[data-save]').disabled,true);
 reopened.page.querySelector('[data-draft-restore]').click();await until(()=>!reopened.page.querySelector('[data-save]').disabled);
 assert.equal(reopened.scope.readAppUpdateState().dirty,true);reopened.dom.window.close();
 const other=await calendar({records,owner:'employee-2'});assert.equal(other.page.querySelector('[data-draft-restore]').disabled,true);other.dom.window.close();
});

test('reconciling calendar draft removes saved entries and clears an empty saved draft',async()=>{
 const h=await calendar();let entries=[{date:'2026-12-03',group:'สกรีน',status:'หยุด'},{date:'2026-12-04',group:'สกรีน',status:'หยุด'}];
 const controls=await h.scope.createDraftControls({owner:'employee-1',kind:'calendar',isCurrent:()=>true,read:()=>entries.length?{entries}:null,restore(){}});
 controls.mount(h.page);h.page.querySelector('[data-draft-save]').click();await until(()=>h.page.querySelector('[data-draft-status]').textContent.includes('เก็บร่างในเครื่องแล้ว'));
 entries=entries.slice(1);assert.equal(await controls.reconcile(),true);
 const store=h.scope.createLocalDraftStore('employee-1','calendar',()=>true);assert.equal((await store.load()).data.entries.length,1);
 entries=[];assert.equal(await controls.reconcile(),true);assert.equal(await store.load(),null);h.dom.window.close();
});

async function production({records=new Map(),create=async()=>{}}={}){
 const h=await calendar({records});
 h.scope.e=h.scope.escapeHtml;
 h.scope.api={listProduction:async()=>[],createProductionEntry:create};h.scope.isProductionEmployee=()=>true;h.scope.statCard=()=>'';
 h.scope.workApi={readWorkOptions:async()=>({machines:[{id:'machine-1',machine_code:'A1',machine_name:'เครื่อง A1'}]})};
 h.controller=new h.w.AbortController();
 await run(h.scope,'pages/production-record/index.js','render').render(h.page,{signal:h.controller.signal,workspace:'employee',user:{id:'employee-1',name:'ผู้บันทึกปัจจุบัน',role:'employee'},showToast(){}},{embedded:true});
 return h;
}
test('production text draft restores fields and is removed before a request can be sent',async()=>{
 const records=new Map(),first=await production({records});let form=first.page.querySelector('form');
 form.elements.machine.value='machine-1';form.elements.quantity.value='123';form.elements.defective.value='3';form.elements.note.value='งานค้าง';
 first.page.querySelector('[data-draft-save]').click();await until(()=>first.page.querySelector('[data-draft-status]').textContent.includes('เก็บร่างในเครื่องแล้ว'));first.dom.window.close();
 let calls=0;const reopened=await production({records,create:async values=>{calls++;assert.equal(records.size,0);assert.equal(values.quantity,'123');assert.equal(values.note,'งานค้าง');}});
 form=reopened.page.querySelector('form');assert.equal(form.elements.quantity.value,'');
 reopened.page.querySelector('[data-draft-restore]').click();await until(()=>form.elements.quantity.value==='123');
 assert.equal(form.elements.operator.value,'ผู้บันทึกปัจจุบัน');assert.equal(form.elements.machine.value,'machine-1');
 form.dispatchEvent(new reopened.w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>calls===1);await until(()=>reopened.page.querySelector('form')!==form);
 assert.equal(records.size,0);reopened.dom.window.close();
});
test('uncertain production submission retries the same request instead of reviving a saved draft',async()=>{
 const ids=[];const h=await production({create:async values=>{ids.push(values.requestId);if(ids.length===1)throw Object.assign(new Error('network'),{code:'NETWORK_ERROR'});}});
 const form=h.page.querySelector('form');form.elements.machine.value='machine-1';form.elements.quantity.value='22';
 h.page.querySelector('[data-draft-save]').click();await until(()=>h.records.size===1);
 form.dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>ids.length===1&&!form.querySelector('[type=submit]').disabled);
 assert.equal(h.records.size,0);assert.ok(form.dataset.pendingPayload);assert.equal(h.page.querySelector('[data-draft-restore]').disabled,true);
 form.dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>ids.length===2);assert.equal(ids[0],ids[1]);h.dom.window.close();
});
for(const changed of ['account','session','aborted-page'])test('production does not dispatch after '+changed+' changes during draft cleanup',async()=>{
 let calls=0,release,clearing=false,cleared=false;
 const h=await production({create:async()=>{calls++;}}),form=h.page.querySelector('form');
 h.scope.writeDraftRecord=async()=>{clearing=true;await new Promise(resolve=>{release=resolve;});cleared=true;};
 form.elements.machine.value='machine-1';form.elements.quantity.value='22';
 form.dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>clearing);
 if(changed==='aborted-page'){h.controller.abort();form.remove();}
 else h.scope.getAuthContext=()=>({authenticated:true,active:true,employee_id:changed==='account'?'employee-2':'employee-1',session_id:changed==='session'?'session-2':'session-1',permissions_version:'v1'});
 release();await until(()=>cleared);for(let i=0;i<12;i++)await new Promise(setImmediate);
 assert.equal(calls,0);h.dom.window.close();
});
test('calendar cleanup cannot send a summary using a replacement account',async()=>{
 const h=await calendar();let summaries=0,release,clearing=false,cleared=false;
 h.scope.confirmAction=async()=>true;h.scope.summarizeCalendarChanges=async()=>{summaries++;};
 h.scope.calendarApi.saveCalendarDays=async entries=>({saved:entries.map(entry=>({entry,record:{id:'record-1'}})),failed:[]});
 h.page.querySelector('[data-date]').click();h.page.querySelector('[data-apply-type="หยุด"]').click();
 h.page.querySelector('[data-draft-save]').click();await until(()=>h.page.querySelector('[data-draft-status]').textContent.includes('เก็บร่างในเครื่องแล้ว'));
 h.scope.writeDraftRecord=async()=>{clearing=true;await new Promise(resolve=>{release=resolve;});cleared=true;};
 h.page.querySelector('[data-save]').click();await until(()=>clearing);
 h.scope.getAuthContext=()=>({authenticated:true,employee_id:'employee-2',session_id:'session-2',permissions_version:'v1'});
 release();await until(()=>cleared);for(let i=0;i<12;i++)await new Promise(setImmediate);
 assert.equal(summaries,0);h.dom.window.close();
});
