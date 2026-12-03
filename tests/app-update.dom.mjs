// SIP_TEST_DOM=/tmp/sip-dom/node_modules/jsdom/lib/api.js node --test tests/app-update.dom.mjs
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom'),root=path.resolve(import.meta.dirname,'..');
const plain=s=>s.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
async function setup({answer=false,waiting=true,controlled=true}={}){
 const versionBar=fs.readFileSync(path.join(root,'index.html'),'utf8').match(/<aside class="app-version-bar"[\s\S]*?<\/aside>/)[0];
 const dom=new JSDOM('<header id="header-root"></header>'+versionBar+'<main id="page-root"><form><input name="reason"><button type="submit">ส่ง</button></form></main><aside id="update-banner"></aside>',{url:'https://example.invalid/'}),w=dom.window;
 const callbacks={},sent=[],confirmations=[];let reloads=0,busy=false;
 const registration={waiting:waiting?{postMessage:message=>sent.push(message.type)}:null,addEventListener(){},update:async()=>{}};
 const serviceWorker={controller:controlled?{scriptURL:'old-sw.js'}:null,register:async()=>registration,addEventListener:(name,fn)=>callbacks[name]=fn};
 const context=vm.createContext({document:w.document,window:w,console,Set,Map,Date,URL,Event:w.Event,queueMicrotask,
 navigator:{serviceWorker},location:{protocol:'https:',reload:()=>{reloads++;}},
 isStatusModalOpen:()=>busy,confirmAction:async options=>{confirmations.push(options);return answer;},APP_MODE:'supabase-line'});
 function run(file){const s=fs.readFileSync(path.join(root,file),'utf8'),names=[...s.matchAll(/export\s+(?:(?:async\s+)?function|const|let)\s+(\w+)/g)].map(m=>m[1]);Object.assign(context,vm.runInContext('(function(){'+plain(s)+';return {'+names.join(',')+'};})()',context,{filename:file}));}
 run('js/live-updates.js');if(fs.existsSync(path.join(root,'js/app-update-guard.js')))run('js/app-update-guard.js');run('js/offline.js');
 await context.registerServiceWorker();
 const flush=async()=>{for(let i=0;i<4;i++)await new Promise(setImmediate);};
 return {dom,w,context,sent,confirmations,get reloads(){return reloads;},setBusy:value=>{busy=value;},edit(value='ยังไม่บันทึก'){const input=w.document.querySelector('input');input.value=value;input.dispatchEvent(new w.Event('input',{bubbles:true}));},async click(){w.document.querySelector('[data-update-app]').click();await flush();},async activate(){registration.waiting=null;serviceWorker.controller={scriptURL:'new-sw.js'};callbacks.controllerchange();await flush();}};
}

test('clean page can update and reload',async()=>{const h=await setup();await h.click();assert.deepEqual(h.sent,['SKIP_WAITING']);await h.activate();assert.equal(h.reloads,1);h.dom.window.close();});
test('cancelling update preserves unsaved form contents',async()=>{const h=await setup();h.edit();await h.click();assert.equal(h.sent.length,0);assert.equal(h.reloads,0);assert.equal(h.confirmations.length,1);assert.equal(h.w.document.querySelector('input').value,'ยังไม่บันทึก');h.dom.window.close();});
test('explicit confirmation allows discarding the same pending changes',async()=>{const h=await setup({answer:true});h.edit();await h.click();assert.equal(h.confirmations.length,1);await h.activate();assert.equal(h.reloads,1);h.dom.window.close();});
test('update is blocked during a global business operation',async()=>{const h=await setup({answer:true});h.setBusy(true);await h.click();assert.equal(h.sent.length,0);assert.equal(h.confirmations.length,0);h.dom.window.close();});
test('another tab activating an update cannot reload a dirty page',async()=>{const h=await setup();h.edit();await h.activate();assert.equal(h.reloads,0);await h.click();assert.equal(h.confirmations.length,1);assert.equal(h.reloads,0);h.dom.window.close();});
test('edits after confirming an update require a fresh decision',async()=>{const h=await setup({answer:true});h.edit('แรก');await h.click();h.edit('ใหม่หลังยืนยัน');await h.activate();assert.equal(h.reloads,0);assert.equal(h.w.document.querySelector('input').value,'ใหม่หลังยืนยัน');h.dom.window.close();});
test('in-memory calendar drafts participate in update protection and are disposed with the page',async()=>{const h=await setup();assert.equal(typeof h.context.registerAppUpdateProtection,'function');const controller=new h.w.AbortController();h.context.registerAppUpdateProtection(h.w.document.querySelector('main'),{hasPendingChanges:()=>true,isBusy:()=>false,signal:controller.signal});await h.click();assert.equal(h.sent.length,0);assert.equal(h.confirmations.length,1);controller.abort();await h.click();assert.equal(h.sent.length,1);h.dom.window.close();});

test('resetting a completed form clears its update warning',async()=>{const h=await setup();h.edit();h.w.document.querySelector('form').reset();await new Promise(setImmediate);await h.click();assert.equal(h.confirmations.length,0);assert.equal(h.sent.length,1);h.dom.window.close();});
test('a business operation starting while activation is pending defers reload until another click',async()=>{const h=await setup();await h.click();h.setBusy(true);await h.activate();assert.equal(h.reloads,0);h.setBusy(false);await h.click();assert.equal(h.reloads,1);h.dom.window.close();});
test('a clean page follows another tab update at most once',async()=>{const h=await setup();await h.activate();assert.equal(h.reloads,1);await h.activate();assert.equal(h.reloads,1);h.dom.window.close();});
test('search filters do not count as unfinished business entries',async()=>{const h=await setup();h.w.document.querySelector('form').dataset.managerFilters='';h.edit();await h.click();assert.equal(h.confirmations.length,0);assert.equal(h.sent.length,1);h.dom.window.close();});
test('another tab activates without a waiting banner: dirty work gets a visible update action',async()=>{const h=await setup({waiting:false});h.edit();await h.activate();assert.equal(h.reloads,0);assert.equal(h.w.document.querySelector('[data-update-app]')?.textContent,'อัปเดต');await h.click();assert.equal(h.confirmations.length,1);h.dom.window.close();});
test('another tab activates without a waiting banner: clean page reloads once',async()=>{const h=await setup({waiting:false});await h.activate();assert.equal(h.reloads,1);h.dom.window.close();});
test('first service worker install does not reload the uncontrolled page',async()=>{const h=await setup({waiting:false,controlled:false});await h.activate();assert.equal(h.reloads,0);assert.equal(h.w.document.querySelector('[data-update-app]'),null);h.dom.window.close();});

test('manual update check detects waiting release without reloading or discarding a form',async()=>{
 const h=await setup();h.edit();assert.equal(await h.context.checkForAppUpdate(),'available');
 assert.equal(h.reloads,0);assert.equal(h.sent.length,0);assert.equal(h.w.document.querySelector('input').value,'ยังไม่บันทึก');h.dom.window.close();
});
test('manual update check may report current release without requesting activation',async()=>{
 const h=await setup({waiting:false});assert.equal(await h.context.checkForAppUpdate(),'current');assert.equal(h.reloads,0);assert.equal(h.sent.length,0);h.dom.window.close();
});

test('real version and update controls are above content and survive header rerender',async()=>{
 const h=await setup(),doc=h.w.document,bar=doc.querySelector('.app-version-bar'),main=doc.querySelector('main'),button=doc.querySelector('[data-check-app-update]');
 assert.ok(bar.compareDocumentPosition(main)&h.w.Node.DOCUMENT_POSITION_FOLLOWING);assert.equal(main.contains(bar),false);
 doc.querySelector('#header-root').innerHTML='<div>เปลี่ยนพื้นที่ทำงาน</div>';assert.equal(doc.querySelector('[data-check-app-update]'),button);
 h.edit();button.click();for(let i=0;i<4;i++)await new Promise(setImmediate);
 assert.match(doc.querySelector('[data-app-update-status]').textContent,/มีรุ่นใหม่พร้อมแล้ว/);
 assert.equal(button.disabled,false);assert.equal(h.reloads,0);assert.equal(h.sent.length,0);assert.equal(doc.querySelector('input').value,'ยังไม่บันทึก');h.dom.window.close();
});
