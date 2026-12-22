import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom');
const source=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
const plain=s=>s.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
function setup(markup){
 const dom=new JSDOM('<main id="page-root">'+markup+'</main>',{url:'https://example.invalid/#/admin/records/attendance'}),w=dom.window;
 let confirmations=0;w.confirm=()=>{confirmations++;return false;};
 const scope=vm.createContext({document:w.document,window:w,globalThis:null,APP_MODE:'supabase-line',queueMicrotask,isStatusModalOpen:()=>false});
 // Keep the browser global document available to the real operation tracker.
 vm.runInContext('globalThis=this;',scope);
 function run(file,extra=''){
  const text=source(file),names=[...text.matchAll(/export\s+(?:(?:async\s+)?function|const|let)\s+(\w+)/g)].map(m=>m[1]);
  return vm.runInContext('(function(){'+plain(text)+extra+';return {'+names.join(',')+'};})()',scope);
 }
 Object.assign(scope,run('js/live-updates.js'));
 Object.assign(scope,run('js/app-update-guard.js'));
 scope.installAppUpdateTracking();
 const router=vm.runInContext('(function(){'+plain(source('js/router.js'))+';pageRoot=document.getElementById("page-root");return {markDirty,leaveCurrentPage};})()',scope);
 w.document.getElementById('page-root').addEventListener('input',router.markDirty,true);
 return {dom,w,scope,router,root:w.document.getElementById('page-root'),get confirmations(){return confirmations;},close(){w.close();}};
}

test('loading and unavailable submit controls do not block leaving an untouched page',()=>{
 const h=setup('<form><input name="quantity"><button type="submit" disabled>Save</button></form>');
 assert.equal(h.scope.pageBusy(h.root),false);
 assert.equal(h.router.leaveCurrentPage(),true);
 assert.equal(h.scope.readAppUpdateState().busy,false);h.close();
});

test('a submitted business form stays protected until its disabled save control is released',()=>{
 const h=setup('<form><input name="quantity"><button type="submit">Save</button></form>');
 const form=h.root.querySelector('form'),button=form.querySelector('button');
 form.addEventListener('submit',event=>{event.preventDefault();button.disabled=true;});
 form.dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));
 assert.equal(h.scope.pageBusy(h.root),true);assert.equal(h.router.leaveCurrentPage(),false);
 assert.equal(h.scope.readAppUpdateState().busy,true);
 button.disabled=false;assert.equal(h.scope.pageBusy(h.root),false);assert.equal(h.router.leaveCurrentPage(),true);h.close();
});

test('disabled decision controls are busy only after an enabled action was invoked',()=>{
 const h=setup('<button data-decision disabled>Approve</button>'),button=h.root.querySelector('button');
 assert.equal(h.scope.pageBusy(h.root),false);
 button.disabled=false;button.addEventListener('click',()=>button.disabled=true);button.click();
 assert.equal(h.scope.pageBusy(h.root),true);button.disabled=false;assert.equal(h.scope.pageBusy(h.root),false);h.close();
});

for(const attributes of ['data-admin-search','data-work-filter','data-filter','data-history-filters','data-production-history-filter','data-inbox-filter','data-manager-filters','id="delivery-filters"'])test(attributes+' stays a read filter for routing and app updates',()=>{
 const h=setup('<form '+attributes+'><input name="query"><button type="submit">Search</button></form>');
 const form=h.root.querySelector('form'),input=form.querySelector('input'),button=form.querySelector('button');
 input.value='Find employee';input.dispatchEvent(new h.w.Event('input',{bubbles:true}));
 assert.equal(h.router.leaveCurrentPage(),true);assert.equal(h.confirmations,0);assert.equal(h.scope.readAppUpdateState().dirty,false);
 form.addEventListener('submit',event=>{event.preventDefault();button.disabled=true;});form.dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));
 assert.equal(h.scope.pageBusy(h.root),false);assert.equal(h.router.leaveCurrentPage(),true);h.close();
});

test('real business edits still require a discard decision',()=>{
 const h=setup('<form><input name="quantity"><button type="submit">Save</button></form>'),input=h.root.querySelector('input');
 input.value='12';input.dispatchEvent(new h.w.Event('input',{bubbles:true}));
 assert.equal(h.router.leaveCurrentPage(),false);assert.equal(h.confirmations,1);assert.equal(h.scope.readAppUpdateState().dirty,true);h.close();
});

test('an explicit operation marker protects non-form writes',()=>{
 const h=setup('<section data-operation-busy="true"></section>');assert.equal(h.scope.pageBusy(h.root),true);assert.equal(h.router.leaveCurrentPage(),false);h.close();
});

test('resetting a completed form clears operation tracking even if its new state has no available submit',async()=>{
 const h=setup('<form><button type="submit">Save</button></form>'),form=h.root.querySelector('form'),button=form.querySelector('button');
 form.addEventListener('submit',event=>{event.preventDefault();button.disabled=true;});form.dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));
 assert.equal(h.scope.pageBusy(h.root),true);form.reset();await new Promise(setImmediate);
 assert.equal(h.scope.pageBusy(h.root),false);h.close();
});
