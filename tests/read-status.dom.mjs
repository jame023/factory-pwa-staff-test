import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom');
const plain=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8').replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
function environment(){
 const dom=new JSDOM('<main><input id="focus"></main>',{url:'https://example.invalid/'}),w=dom.window,controller=new w.AbortController(),root=w.document.querySelector('main');
 const modals=[];
 const scope=vm.createContext({document:w.document,window:w,location:w.location,Intl,Date,Set,Map,FormData:w.FormData,MutationObserver:w.MutationObserver,setTimeout(){},requestAnimationFrame:fn=>fn(),APP_MODE:'supabase-line',SUPABASE_URL:'https://example.invalid',SUPABASE_PUBLISHABLE_KEY:'test',isStatusModalOpen:()=>false,
  showStatusModal:options=>{modals.push(options);return {update(){},close(){}};}});
 vm.runInContext(plain('js/utils.js'),scope);vm.runInContext(plain('components/read-status.js'),scope);
 return {dom,w,controller,root,scope,modals,close(){controller.abort();w.close();}};
}
test('read progress stays in the page, preserves focus, escapes content and closes on success',()=>{
 const h=environment(),input=h.root.querySelector('input');input.focus();
 const status=h.scope.createReadStatus(h.root,{message:'<img src=x>'},h.controller.signal);
 assert.equal(h.w.document.activeElement,input);assert.equal(h.root.querySelector('img'),null);assert.match(h.root.textContent,/<img/);assert.equal(h.root.querySelector('[role=dialog]'),null);
 status.update({tone:'success',message:'loaded'});assert.equal(h.root.querySelector('[data-read-status]'),null);h.close();
});
test('error survives page redraw, offers retry once and cannot reappear after leaving',()=>{
 const h=environment();let retries=0;
 const status=h.scope.createReadStatus(h.root,{message:'loading'},h.controller.signal);
 h.root.replaceChildren();status.update({tone:'error',message:'Read failed',retry:()=>{retries++;}});
 const button=h.root.querySelector('button');assert.ok(h.root.querySelector('[role=alert]'));button.click();button.click();assert.equal(retries,1);assert.equal(h.root.querySelector('[data-read-status]'),null);
 const next=h.scope.createReadStatus(h.root,{message:'loading'},h.controller.signal);h.controller.abort();next.update({tone:'error',message:'late'});assert.equal(h.root.querySelector('[data-read-status]'),null);h.close();
});
for(const page of ['employees','groups','machines','item-names'])test(page+' initial read shows data without opening a load/success dialog',async()=>{
 const h=environment();
 const user={id:'admin',role:'admin',name:'Test'},repository={isLiveSupabase:true,
  listEmployees:async()=>[{id:'test',employee_name:'Test employee',active:true,main_group:'สกรีน',rfid_uids:['TEST123']}],listAllEmployeeGroups:async()=>[],listEmployeeGroups:async()=>[],
  listMachines:async()=>[{id:'test',machine_name:'Test machine',machine_code:'T1',work_group:'ผลิต',active:true,display_order:1}],listItems:async()=>[{id:'test',item_name:'Test item',active:true}]};
 Object.assign(h.scope,{getLiveAdminContext:async()=>({session:{user},repository}),getMachineAdminSession:async()=>({user,accessToken:'test'}),createSupabaseMachineRepository:()=>repository,createSupabaseItemNameRepository:()=>repository});
 vm.runInContext(plain('pages/admin/'+page+'.js'),h.scope);
 await h.scope.render(h.root,{user,workspace:'admin',signal:h.controller.signal});
 assert.equal(h.modals.length,0,'reads do not open blocking dialogs');assert.ok(h.root.querySelector('h1'));assert.ok(h.root.querySelector('tbody tr'));assert.equal(h.root.querySelector('[data-read-status]'),null);h.close();
});
test('employee read aborted before its response cannot redraw a departed page',async()=>{
 const h=environment();let finish;
 Object.assign(h.scope,{getLiveAdminContext:async()=>({session:{user:{id:'admin',role:'admin'}},repository:{listEmployees:()=>new Promise(resolve=>{finish=resolve;})}})});
 vm.runInContext(plain('pages/admin/employees.js'),h.scope);
 const pending=h.scope.render(h.root,{signal:h.controller.signal});await new Promise(setImmediate);
 h.controller.abort();h.root.innerHTML='<p>New page</p>';finish([]);await pending;
 assert.equal(h.root.textContent,'New page');assert.equal(h.modals.length,0);h.close();
});
for(const page of ['employees','groups'])test(page+' late authentication error does not open a dialog after leaving',async()=>{
 const h=environment();let fail;
 h.scope.getLiveAdminContext=()=>new Promise((resolve,reject)=>{fail=reject;});
 vm.runInContext(plain('pages/admin/'+page+'.js'),h.scope);
 const pending=h.scope.render(h.root,{signal:h.controller.signal});
 h.controller.abort();h.root.innerHTML='<p>New page</p>';fail(new Error('late network error'));await pending;
 assert.equal(h.modals.length,0);assert.equal(h.root.textContent,'New page');h.close();
});
test('work manager search, reset and refresh update results without success popups',async()=>{
 const h=environment(),toasts=[];
 Object.assign(h.scope,{statCard:()=>'',listWorkSessions:async()=>[],queueMicrotask});
 vm.runInContext(plain('pages/work-session/manager.js'),h.scope);
 await h.scope.renderWorkManager(h.root,{signal:h.controller.signal,showToast:(...args)=>toasts.push(args)});
 h.root.querySelector('form').dispatchEvent(new h.w.Event('submit',{cancelable:true}));h.root.querySelector('form').reset();await new Promise(setImmediate);
 h.root.querySelector('[data-refresh]').click();await new Promise(setImmediate);
 assert.equal(toasts.length,0);assert.match(h.root.textContent,/ยังไม่มีรายการงาน/);h.close();
});
