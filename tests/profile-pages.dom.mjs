import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom');
const source=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
const plain=s=>s.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
const settle=()=>new Promise(setImmediate);
function setup(role='employee',path='/employee/profile'){
 const dom=new JSDOM('<main></main>',{url:'https://example.invalid/#'+path}),w=dom.window;
 const root=w.document.querySelector('main'),controller=new w.AbortController();
 const user={id:'self',role,groups:['สกรีน']};
 const profile={id:'self',name:'Test',rfidUids:['A123'],groups:['สกรีน'],mainGroup:'สกรีน',source:{kind:'real'}};
 const calls=[];
 const scope=vm.createContext({window:w,document:w.document,location:w.location,history:w.history,AbortController:w.AbortController,
  APP_MODE:'supabase-line',READ_ONLY_ROUTES:[],Intl,Date,URLSearchParams,setInterval,clearInterval,
  readMyProfile:async()=>{calls.push('profile');return profile;},
  renderManagerAttendance:async()=>{calls.push('manager');},
  attendanceApi:{readMyProfile:async()=>{calls.push('profile');return profile;},readMyAttendance:async()=>{calls.push('attendance');throw new Error('No test history');}},
  statCard:()=>'',bangkokToday:()=> '2026-12-06',attendanceCheckInLabel:()=>''});
 vm.runInContext(plain(source('js/utils.js')),scope);
 vm.runInContext(plain(source('pages/attendance/index.js')),scope);
 const attendanceRender=scope.render;
 const context={user,workspace:'employee',signal:controller.signal,showToast(){}};
 return {dom,w,root,scope,user,profile,calls,context,attendanceRender,close(){controller.abort();w.close();}};
}
for(const role of ['employee','admin','executive'])test(role+' profile shows own UID without reading attendance or manager reports',async()=>{
 const h=setup(role);vm.runInContext(plain(source('pages/profile/index.js')),h.scope);
 await h.scope.render(h.root,h.context);
 assert.equal(h.root.querySelector('h1').textContent,'ข้อมูลของฉัน');
 assert.match(h.root.textContent,/A123/);assert.equal(h.root.querySelector('input[type=month]'),null);
 assert.deepEqual(h.calls,['profile']);h.close();
});
test('profile rejects a mismatched owner and ignores a late response after leaving',async()=>{
 const h=setup('admin');h.profile.id='someone-else';vm.runInContext(plain(source('pages/profile/index.js')),h.scope);
 await h.scope.render(h.root,h.context);assert.doesNotMatch(h.root.textContent,/A123/);assert.match(h.root.textContent,/ไม่มีสิทธิ์/);
 let finish;h.scope.readMyProfile=()=>new Promise(resolve=>{finish=resolve;});const pending=h.scope.render(h.root,h.context);
 h.context.signal.dispatchEvent(new h.w.Event('abort'));finish({...h.profile,id:'self'});await pending;
 assert.doesNotMatch(h.root.textContent,/A123/);h.close();
});
test('admin personal attendance stays personal while executive attendance opens manager report',async()=>{
 const h=setup('admin','/employee/attendance');await h.attendanceRender(h.root,h.context);
 assert.equal(h.root.querySelector('h1').textContent,'เวลาของฉัน');assert.ok(h.calls.includes('attendance'));assert.ok(!h.calls.includes('manager'));h.close();
 const m=setup('admin','/executive/attendance');await m.attendanceRender(m.root,{...m.context,workspace:'executive'});
 assert.deepEqual(m.calls,['manager']);m.close();
});
for(const path of ['/employee/profile','/employee/attendance'])test('router opens the correct module for '+path+' with an admin account',async()=>{
 const h=setup('admin',path),modules=[];
 Object.assign(h.scope,{accessContext:()=>({authenticated:true,active:true,role:'admin',employee_id:'self',groups:['สกรีน'],session_expires_at:new Date(Date.now()+3600000).toISOString()}),
  readAppUpdateState:()=>({busy:false,dirty:false}),pageBusy:()=>false,isStatusModalOpen:()=>false,
  installDetailDisclosureDialogs:()=>()=>{},mockLiveEnabled:false,showActionPopup:message=>assert.fail(message),
  importPage:async module=>{modules.push(module);return {render:async(root,context)=>{root.textContent=context.workspace;}};}});
 vm.runInContext(plain(source('js/route-policy.js')),h.scope);
 vm.runInContext(plain(source('js/router.js')).replace(/\bimport\(/g,'importPage('),h.scope);
 await h.scope.startRouter({root:h.root,loading:{hidden:true},userProvider:()=>h.user,routeChanged(){},toast(){}});
 assert.equal(modules.length,1);assert.ok(modules[0].includes(path.endsWith('/profile')?'/pages/profile/index.js':'/pages/attendance/index.js'));
 assert.equal(h.root.lastElementChild.textContent.includes('employee'),true);h.scope.stopRouter();h.close();
});
