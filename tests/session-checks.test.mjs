import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

// Real session-manager/access-context/session-app code; replace only browser,
// Auth, storage, router rendering and notification transport boundaries.
const root = process.env.SIP_SOURCE_ROOT || path.resolve(import.meta.dirname, '..');
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise(setImmediate); };
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return {promise,resolve,reject}; };
async function harness({app=false,storedInitially=true,storageRecords=new Map(),clockStart=Date.UTC(2026,10,28),pathname='/factory-pwa/',reserveLoginWindow=()=>null,clearAuthSession=null,loginResult}={}) {
  let now=clockStart, nextId=0, stored=storedInitially, expiry=now+3600000;
  const timers=new Map(), listeners=new Map(), docListeners=new Map(), storage=storageRecords;
  const calls=[], loginCalls=[], events=[], modals=[], toasts=[], roots=new Map(), returnStorage=new Map();
  let invalidations=0, starts=0, stops=0, notificationReads=0, headerRenders=0, registrations=0, beforeRoute, nextResult;
  const fixture=(extra={})=>({authenticated:true,employee_id:'employee-1',main_group:'สกรีน',groups:['สกรีน'],active:true,
    session_expiry:new Date(expiry).toISOString(),user:{id:'employee-1',role:'employee',groups:['สกรีน'],main_group:'สกรีน'},...extra});
  const provider={async getSession(options={}) {
    calls.push(options); options.onPhase?.('กำลังตรวจสอบบัญชี'); options.onPhase?.('กำลังตรวจสอบสิทธิ์');
    if(nextResult) return nextResult(options);
    if(options.forceRefresh) expiry=now+3600000;
    return fixture();
  }, async login(options) {loginCalls.push(options);return loginResult;},reserveLoginWindow(){return reserveLoginWindow();}};
  const accountButtons=new Map();
  const element=()=>({hidden:false,inert:false,innerHTML:'',isConnected:true,dataset:{},disabled:false,
    replaceChildren(){this.innerHTML='';},querySelector(selector){
      if(/data-account-(confirm|switch)/.test(selector)&&this.innerHTML.includes('account-confirmation')) {
        const button=element();accountButtons.set(selector,button);return button;
      }
      return /data-access-(retry|logout)/.test(selector)?element():null;
    },querySelectorAll(selector){return this.innerHTML.startsWith('login:')&&selector.includes('[data-auth-login]')?[loginButton]:[];},addEventListener(type,listener){if(type==='click')this.click=listener;}});
  const loginButton={dataset:{},disabled:false,setAttribute(){},hasAttribute(){return false;},addEventListener(type,listener){if(type==='click')this.click=listener;}};
  const header=element();
  const logoutButton={setAttribute(){},addEventListener(){}};
  header.button=null;header.workspace=null;
  header.querySelector=selector=>selector==='[data-device-notification-toggle]'?header.button
    :selector==='[data-workspace-label]'?header.workspace:selector==='[data-auth-logout]'?logoutButton:null;
  header.replaceChildren=()=>{if(header.button)header.button.isConnected=false;header.button=null;header.workspace=null;header._html='';};
  Object.defineProperty(header,'innerHTML',{get(){return this._html||'';},set(value){
    this._html=value;headerRenders++;if(this.button)this.button.isConnected=false;
    const attributes=new Map();const label={textContent:'กำลังโหลด'};
    this.button={isConnected:true,disabled:true,dataset:{},title:'',setAttribute:(key,next)=>attributes.set(key,next),
      getAttribute:key=>attributes.get(key),querySelector:selector=>selector==='[data-device-notification-state]'?label:null,
      addEventListener(type,listener){if(type==='click')this.click=listener;}};
    this.workspace={textContent:(/<span data-workspace-label>(.*?)<\/span>/.exec(value)||[])[1]||''};
  }});
  roots.set('header-root',header);
  const on=(map,type,fn)=>{const set=map.get(type)||new Set();set.add(fn);map.set(type,set);};
  const win={addEventListener:(type,fn)=>on(listeners,type,fn),dispatchEvent:event=>{for(const fn of listeners.get(event.type)||[])fn(event);}};
  const document={hidden:false,getElementById(id){if(id==='header-root')return header;if(!roots.has(id))roots.set(id,element());return roots.get(id);},
    addEventListener:(type,fn)=>on(docListeners,type,fn),createElement:element};
  class ClockDate extends Date { static now(){return now;} }
  const location={hash:'#/employee/screen',pathname};
  const context=vm.createContext({Date:ClockDate,console,URLSearchParams,crypto:{randomUUID:()=>`event-${++nextId}`},
    window:win,document,location,history:{replaceState(a,b,value){location.hash=value;}},
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    sessionStorage:{getItem:key=>returnStorage.get(key)||null,setItem:(key,value)=>returnStorage.set(key,value),removeItem:key=>returnStorage.delete(key)},
    setTimeout(fn,delay){const id=++nextId;timers.set(id,{at:now+delay,fn,delay});return id;},clearTimeout:id=>timers.delete(id)});
  const cache=new Map();
  function stub(id, exports) {
    return new vm.SyntheticModule(Object.keys(exports),function(){for(const [key,value] of Object.entries(exports))this.setExport(key,value);},{context,identifier:id});
  }
  const stubs={
    'js/auth.js':{authProvider:provider,PWA_LINE_AUTH_POPUP_KEY:'factory-pwa-line-auth-popup-v1',clearSupabaseSession:clearAuthSession||(async()=>{stored=false;}),getSupabaseLineAccessToken:()=> 'test-token'},
    'js/config.js':{APP_MODE:'supabase-line',APP_NAME:'Factory SIP',ROLE_LABELS:{employee:'พนักงาน',admin:'Admin'},SUPABASE_URL:'https://example.invalid',SUPABASE_PUBLISHABLE_KEY:'test-key',SUPABASE_LINE_PROVIDER:'test-provider'},
    'js/pkce-oauth.js':{startPkceOAuth(){},completePkceOAuth(){},supersedePkceOAuth(){},claimLiffOAuth(){}},
    'js/session-vault.js':{loadSession:async()=>stored?{expires_at:expiry/1000}:null},
    'js/router.js':{startRouter:async options=>{beforeRoute=options.beforeRoute;await renderRoute();},stopRouter(){},
      refreshRoute:()=>renderRoute(),invalidateRoute(){invalidations++;document.getElementById('page-root').replaceChildren();},canNavigateBack:()=>false,navigateBack(){}},
    'js/notification-badge.js':{notificationBellMarkup:()=>''},
    'js/ui-icons.js':{iconMarkup:()=>''},
    'components/bottom-nav.js':{renderBottomNav:()=>'<nav>nav</nav>'},
    'components/login-screen.js':{renderLoginScreen:(reason,options)=>'login:'+reason+(options?.allowBrowserRetry?':browser-retry':'')+(options?.allowAccountSwitch?':account-switch':'')},
    'pages/registration/index.js':{mountRegistration:async()=>{registrations++;}},
    'components/status-modal.js':{showStatusModal(options){const active=modals.find(m=>m.open);if(active)return active;const modal={options,open:true,isOpen(){return this.open;},update(next){this.options=next;},close(){this.open=false;}};modals.push(modal);return modal;},
      isStatusModalOpen:()=>modals.some(m=>m.open)},
    'components/toast.js':{showToast:message=>toasts.push(message)},
    'components/action-popup.js':{hideActionPopup(){}},
    'js/notifications.js':{startCalendarNotifications(){starts++;return ()=>{stops++;};}},
    'js/notification-client.js':{disableDeviceNotifications(){},enableDeviceNotifications(){},async readDeviceNotificationState(){notificationReads++;return {supported:true,enabled:true,permission:'granted'};}},
    'js/utils.js':{escapeHtml:s=>s}
  };
  async function renderRoute(){
    // Match the real router's early return while a global status modal is open.
    if(modals.some(m=>m.open))return;
    if(await beforeRoute?.({}))document.getElementById('page-root').innerHTML='route:'+location.hash;
  }
  function getModule(id) {
    if(cache.has(id))return cache.get(id);
    const m=stubs[id]?stub(id,stubs[id]):new vm.SourceTextModule(fs.readFileSync(path.join(root,id),'utf8'),{context,identifier:id,
      importModuleDynamically:async(specifier,ref)=>{const module=link(specifier,ref);if(module.status==='unlinked')await module.link(link);await module.evaluate();return module;}});
    cache.set(id,m);return m;
  }
  const entry=getModule(app?'js/session-app.js':'js/session-manager.js');
  const link=(specifier,ref)=>getModule(path.posix.normalize(path.posix.join(path.posix.dirname(ref.identifier),specifier.split('?')[0])));
  await entry.link(link);
  await entry.evaluate();
  const manager=cache.get('js/session-manager.js').namespace;
  manager.listenAuthState(event=>events.push(event));
  return {manager,entry:entry.namespace,calls,loginCalls,events,modals,toasts,roots,document,location,fixture,returnStorage,header,accountButtons,get notificationReads(){return notificationReads;},get headerRenders(){return headerRenders;},restoreStoredSession:()=>{stored=true;},
    setResult:fn=>{nextResult=fn;},expire:()=>{now=expiry;},get expiry(){return expiry;},get now(){return now;},
    get invalidations(){return invalidations;},get notificationStarts(){return starts;},get notificationStops(){return stops;},get registrations(){return registrations;},
    async loadModule(id){const m=getModule(id);if(m.status==='unlinked')await m.link(link);await m.evaluate();return m.namespace;},
    navigate:()=>beforeRoute({}),emit:type=>win.dispatchEvent({type}),clickLogin:()=>loginButton.click({currentTarget:loginButton}),
    openBusinessModal:options=>stubs['components/status-modal.js'].showStatusModal(options),
    visible(hidden){document.hidden=hidden;for(const fn of docListeners.get('visibilitychange')||[])fn({});},
    async advance(ms){const end=now+ms;for(let safety=0;safety<500;safety++){
      const due=[...timers.entries()].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
      if(!due){now=end;await flush();return;}timers.delete(due[0]);now=due[1].at;due[1].fn();await flush();
    }throw new Error('Unexpected timer loop');}
  };
}

test('LIFF redirect preserves stored credentials without granting access or setting sign-out',async()=>{
 for(const app of [false,true]) {
  const records=new Map(),h=await harness({app,storageRecords:records,storedInitially:true});
  h.setResult(async()=>({redirecting:true}));
  if(app){h.entry.startSessionApp();await flush();assert.equal(h.roots.get('page-loading').hidden,false);}
  else assert.equal(await h.manager.verifySession(),null);
  assert.equal(h.manager.getAuthContext(),null);
  assert.equal(records.get('factory-pwa-session-signed-out'),undefined);
  assert.ok(h.events.some(e=>e.state==='redirecting'));
  assert.ok(!h.events.some(e=>e.reason==='session_expired'));
  if(app){await h.advance(15000);assert.match(h.roots.get('page-root').innerHTML,/:account-switch/);assert.equal(records.get('factory-pwa-session-signed-out'),undefined);}
 }
});

test('LIFF rejection offers account switching in a new browser context without a recovery marker',async()=>{
 const h=await harness({app:true,storedInitially:false});
 h.setResult(async()=>{throw Object.assign(new Error('Cannot verify account'),{code:'oauth_liff_exchange_failed'});});
 h.entry.startSessionApp();await flush();
 assert.match(h.roots.get('page-root').innerHTML,/:account-switch/);
 assert.equal(h.manager.getAuthContext(),null);
});

test('first verification remains foreground, even when background is requested',async()=>{
  const h=await harness(); await h.manager.verifySession({background:true});
  assert.ok(h.events.some(e=>e.state==='checking'));
  assert.equal(h.manager.getAuthContext().employee_id,'employee-1');
});
test('background verification keeps validated context and emits no checking popup phase',async()=>{
  const h=await harness();await h.manager.verifySession();h.events.length=0;
  const wait=deferred();h.setResult(()=>wait.promise);
  const pending=h.manager.verifySession({background:true});await flush();
  assert.equal(h.manager.getAuthContext()?.employee_id,'employee-1');
  assert.equal(h.events.length,0);
  wait.resolve(h.fixture());await pending;
  assert.deepEqual(h.events.map(e=>[e.state,e.background,e.changed]),[['authenticated',true,false]]);
});
test('concurrent checks coalesce and logout cannot be undone by an old response',async()=>{
  const h=await harness();await h.manager.verifySession();
  const wait=deferred();h.setResult(()=>wait.promise);
  const a=h.manager.verifySession({background:true}),b=h.manager.verifySession({background:true});
  assert.equal(a,b);await flush();await h.manager.revokeSession('logout');
  wait.resolve(h.fixture());assert.equal(await a,null);assert.equal(h.manager.getAuthContext(),null);
});
test('background verification still blocks revoked accounts and transient verification failures',async()=>{
  for(const error of [Object.assign(new Error('inactive'),{code:'inactive'}),Object.assign(new Error('network'),{code:'NETWORK_ERROR'})]){
    const h=await harness();await h.manager.verifySession();h.setResult(()=>Promise.reject(error));
    await assert.rejects(h.manager.verifySession({background:true}));
    assert.equal(h.manager.getAuthContext(),null);
    assert.ok(h.events.some(e=>e.state=== (error.code==='inactive'?'blocked':'error')));
  }
});
test('identity/role changes remain visible and expired context is not usable',async()=>{
  const h=await harness();await h.manager.verifySession();
  h.setResult(()=>h.fixture({employee_id:'employee-2'}));await h.manager.verifySession({background:true});
  assert.equal(h.events.at(-1).changed,true);
  h.expire();assert.equal(h.manager.getAuthContext(),null);
});
test('boot remains visible but idle app does not recheck every ten seconds',async()=>{
  const h=await harness({app:true});h.entry.startSessionApp();await flush();
  assert.equal(h.modals.filter(modal=>modal.open).length,0,'normal boot should not leave a status popup open');
  assert.equal(h.roots.get('page-root').hidden,false);
  assert.equal(h.roots.get('page-loading').hidden,true,'page loader is hidden after boot completes');
  const before=h.calls.length;await h.advance(30000);
  assert.equal(h.calls.length,before,'no repeated idle checks during the first 30 seconds');
});
test('route, focus and app-resume checks preserve the page without popups or watcher restarts',async()=>{
  const h=await harness({app:true});h.entry.startSessionApp();await flush();await h.advance(1000);
  const count=h.modals.length,starts=h.notificationStarts;
  await h.navigate();await flush();h.emit('focus');await flush();
  assert.equal(h.modals.length,count);assert.equal(h.notificationStarts,starts);
  h.visible(true);assert.equal(h.roots.get('page-root').hidden,false);
  h.visible(false);await flush();assert.equal(h.roots.get('page-root').hidden,false);
  assert.equal(h.modals.length,count);assert.equal(h.notificationStarts,starts+1);
});
test('token renewal occurs before expiry in background and rights changes invalidate the old route',async()=>{
  const h=await harness({app:true});h.entry.startSessionApp();await flush();await h.advance(1000);
  const count=h.modals.length;
  await h.advance(3540000-1000);
  assert.ok(h.calls.some(c=>c.forceRefresh));assert.equal(h.modals.length,count);
  h.setResult(()=>h.fixture({user:{id:'employee-1',role:'admin',groups:['สกรีน']}}));
  h.emit('focus');await flush();assert.ok(h.invalidations>0);assert.ok(h.toasts.some(t=>t.includes('สิทธิ์')));
});
test('background checks do not replace an in-progress form or steal its popup',async()=>{
  const h=await harness({app:true});h.entry.startSessionApp();await flush();await h.advance(1000);
  const page=h.roots.get('page-root');page.innerHTML='unsaved form contents';
  const business=h.openBusinessModal({message:'กำลังบันทึกงาน',tone:'working'});
  const count=h.modals.length,wait=deferred();h.setResult(()=>wait.promise);
  h.emit('focus');await flush();
  assert.equal(h.manager.getAuthContext()?.employee_id,'employee-1');
  assert.equal(page.innerHTML,'unsaved form contents');assert.equal(page.hidden,false);assert.equal(page.inert,false);
  assert.equal(h.modals.length,count);wait.resolve(h.fixture());await flush();
  assert.equal(page.innerHTML,'unsaved form contents');assert.equal(h.modals.length,count);
  assert.equal(business.open,true);assert.equal(business.options.message,'กำลังบันทึกงาน');
});
test('machine-admin checks stay fresh and silent and still reject a non-admin',async()=>{
  const h=await harness();await h.manager.verifySession();h.events.length=0;
  const admin=await h.loadModule('js/machine-admin-auth.js');
  const count=h.calls.length;
  await assert.rejects(admin.getMachineAdminSession(),error=>error.status===403);
  assert.equal(h.calls.length,count+1);assert.equal(h.events.some(e=>e.state==='checking'),false);
  h.setResult(()=>h.fixture({user:{id:'employee-1',role:'admin',groups:['สกรีน']}}));
  assert.equal((await admin.getMachineAdminSession()).user.role,'admin');
});
test('inactive account discovered in the background removes the protected page',async()=>{
  const h=await harness({app:true});h.entry.startSessionApp();await flush();await h.advance(1000);
  h.roots.get('page-root').innerHTML='protected data';
  h.setResult(()=>Promise.reject(Object.assign(new Error('inactive'),{code:'inactive'})));
  h.emit('focus');await flush();
  assert.equal(h.manager.getAuthContext(),null);
  assert.ok(h.roots.get('page-root').innerHTML.includes('บัญชีถูกระงับ'));
  assert.ok(!h.roots.get('page-root').innerHTML.includes('protected data'));
});
test('rights changing during a business modal re-enter the guarded route after it closes',async()=>{
  const h=await harness({app:true});h.entry.startSessionApp();await flush();await h.advance(1000);
  const business=h.openBusinessModal({message:'กำลังบันทึกงาน',tone:'working'}),count=h.modals.length;
  h.setResult(()=>h.fixture({user:{id:'employee-1',role:'admin',groups:['สกรีน']}}));
  h.emit('focus');await flush();await h.advance(0);
  assert.equal(h.roots.get('page-root').hidden,true);assert.equal(h.roots.get('page-root').innerHTML,'');
  assert.equal(business.open,true);assert.equal(business.options.message,'กำลังบันทึกงาน');
  business.close();await h.advance(250);
  assert.equal(h.roots.get('page-root').hidden,false);assert.equal(h.roots.get('header-root').hidden,false);
  assert.ok(h.roots.get('page-root').innerHTML.startsWith('route:'));assert.equal(h.modals.length,count);
});
test('logout cancels a deferred rights-change route refresh',async()=>{
  const h=await harness({app:true});h.entry.startSessionApp();await flush();await h.advance(1000);
  const business=h.openBusinessModal({message:'กำลังบันทึกงาน',tone:'working'});
  h.setResult(()=>h.fixture({user:{id:'employee-1',role:'admin',groups:['สกรีน']}}));
  h.emit('focus');await flush();await h.advance(0);
  await h.manager.revokeSession('logout');const calls=h.calls.length;
  business.close();await h.advance(1000);
  assert.equal(h.calls.length,calls);assert.equal(h.manager.getAuthContext(),null);
  assert.ok(h.roots.get('page-root').innerHTML.includes('login:'));
});

test('authenticated route guard keeps only validated notification targets before page rendering',async()=>{
  const id='00000000-0000-4000-8000-000000000001';
  for(const role of ['employee','executive','admin']){
    const h=await harness({app:true});
    h.setResult(()=>h.fixture({user:{id:'employee-1',role,groups:['สกรีน']}}));
    h.entry.startSessionApp();await flush();await h.advance(1000);
    const workspace=role==='employee'?'employee':'executive';
    h.location.hash='#/'+workspace+'/leave?leave='+id+'&extra=discard';await h.navigate();
    assert.equal(h.location.hash,'#/'+workspace+'/leave?leave='+id);
    h.location.hash='#/'+workspace+'/calendar?group='+encodeURIComponent('สกรีน')+'&date=2026-11-30&extra=discard';await h.navigate();
    const params=new URLSearchParams(h.location.hash.split('?')[1]);
    assert.equal(params.get('group'),'สกรีน');assert.equal(params.get('date'),'2026-11-30');assert.equal(params.get('extra'),null);
    h.location.hash='#/'+workspace+'/calendar?date=2026-02-30&group=unknown';await h.navigate();
    assert.equal(h.location.hash,'#/'+workspace+'/calendar');
    h.location.hash='#/'+workspace+'/leave?leave=bad';await h.navigate();assert.equal(h.location.hash,'#/'+workspace+'/leave');
    h.location.hash='#/employee/reports?leave='+id;await h.navigate();assert.ok(!h.location.hash.includes('?'));
    if(role==='employee'){h.location.hash='#/executive/leave?leave='+id;await h.navigate();assert.ok(!h.location.hash.startsWith('#/executive/leave'));assert.ok(!h.location.hash.includes('?'));}
  }
});

test('expired session restores the same notification target after a fresh sign-in',async()=>{
 const h=await harness({app:true});h.entry.startSessionApp();await flush();await h.advance(1000);
 const target='/employee/calendar?group='+encodeURIComponent('สกรีน')+'&date=2026-11-30';h.location.hash='#'+target;
 await h.manager.revokeSession('session_expired');await flush();assert.equal(h.location.hash,'#/login');assert.ok([...h.returnStorage.values()].includes(target));
 h.restoreStoredSession();h.entry.startSessionApp();await flush();await h.advance(1000);assert.equal(h.location.hash,'#'+target);assert.equal(h.returnStorage.size,0);
});

test('sign-in and registration allow LINE mobile login and block repeated clicks',async()=>{
  const h=await harness({app:true,storedInitially:false});
  const page=h.document.getElementById('page-root');
  const buttons=['data-auth-login','data-auth-register'].map(name=>({name,disabled:false,dataset:{},
    hasAttribute(value){return value===name;},setAttribute(){},addEventListener(type,listener){if(type==='click')this.onClick=listener;},
    click(){this.onClick?.({currentTarget:this});}}));
  page.querySelectorAll=()=>buttons;
  h.setResult(()=>null);
  h.entry.startSessionApp();await flush();
  assert.equal(h.loginCalls.length,0,'opening the login screen does not start OAuth');
  buttons[0].click();buttons[0].click();await flush();
  assert.equal(h.loginCalls.length,1);
  assert.equal(h.loginCalls[0]?.disableAutoLogin,false);
  assert.ok(buttons.every(button=>button.disabled));
  const registration=await harness({app:true,storedInitially:false}),registrationButtons=['data-auth-login','data-auth-register'].map(name=>({name,disabled:false,dataset:{},
    hasAttribute(value){return value===name;},setAttribute(){},addEventListener(type,listener){if(type==='click')this.onClick=listener;},
    click(){this.onClick?.({currentTarget:this});}}));
  registration.document.getElementById('page-root').querySelectorAll=()=>registrationButtons;
  registration.setResult(()=>null);registration.entry.startSessionApp();await flush();registrationButtons[1].click();await flush();
  assert.equal(registration.loginCalls[0]?.disableAutoLogin,false);
});

async function stalledLoginHarness(options={}) {
  const h=await harness({app:true,storedInitially:false,...options});
  h.setResult(()=>null);
  const page=h.document.getElementById('page-root');let buttons=[];
  page.querySelectorAll=()=>{
    const names=['data-auth-login','data-auth-register'];
    if(page.innerHTML.includes(':browser-retry'))names.push('data-auth-browser-retry');
    buttons=names.map(name=>({name,disabled:false,dataset:{},
      hasAttribute:value=>value===name,setAttribute(){},
      addEventListener(type,listener){if(type==='click')this.onClick=listener;},
      click(){if(!this.disabled)this.onClick?.({currentTarget:this});}}));
    return buttons;
  };
  h.entry.startSessionApp();await flush();
  return {...h,page,get buttons(){return buttons;}};
}
test('a rejected LINE app handoff restores controls and offers an explicit browser retry',async()=>{
  const h=await stalledLoginHarness();
  assert.equal(h.buttons.length,2);h.buttons[0].click();await flush();
  assert.equal(h.loginCalls[0].disableAutoLogin,false);
  await h.advance(15000);
  assert.match(h.page.innerHTML,/:browser-retry/);
  assert.ok(h.buttons.every(button=>!button.disabled));
  assert.equal(h.loginCalls.length,1,'no automatic repeated redirects');
  h.buttons.find(button=>button.name==='data-auth-browser-retry').click();await flush();
  assert.equal(h.loginCalls[1].disableAutoLogin,true);
});
test('an unmapped LINE account can explicitly switch accounts from the login screen',async()=>{
  const h=await harness({app:true,storedInitially:false});h.setResult(()=>null);
  const page=h.document.getElementById('page-root');let buttons=[];
  page.querySelectorAll=()=>{
    const names=['data-auth-login','data-auth-register'];
    if(page.innerHTML.includes(':account-switch'))names.push('data-auth-switch-account');
    buttons=names.map(name=>({name,disabled:false,dataset:{},hasAttribute:value=>value===name,setAttribute(){},
      addEventListener(type,listener){if(type==='click')this.onClick=listener;},
      click(){if(!this.disabled)this.onClick?.({currentTarget:this});}}));
    return buttons;
  };
  h.entry.startSessionApp();await flush();
  assert.doesNotMatch(page.innerHTML,/:account-switch/,'normal one-tap login stays uncluttered');
  await h.manager.revokeSession('not_found');await flush();
  assert.match(page.innerHTML,/:account-switch/);
  buttons.find(button=>button.name==='data-auth-switch-account').click();await flush();
  assert.equal(h.loginCalls.length,1);
  assert.equal(h.loginCalls[0].disableAutoLogin,true);
  assert.equal(h.loginCalls[0].selectAccount,true);
});
test('a successful LINE callback opens the app directly without the SIP confirmation page',async()=>{
  const h=await stalledLoginHarness();h.buttons[0].click();await flush();
  h.setResult(()=>lineContext(h));h.emit('focus');await flush();
  assert.ok(h.page.innerHTML.startsWith('route:'));
  assert.doesNotMatch(h.page.innerHTML,/account-confirmation|data-account-confirm/);
  await h.advance(16000);
  assert.ok(h.page.innerHTML.startsWith('route:'));
});

test('browser retry survives destruction of the departing SIP document during OAuth navigation',async()=>{
  const storageRecords=new Map();
  const departing=await stalledLoginHarness({storageRecords});
  departing.buttons[0].click();await flush();
  // No timer or callbacks from the old document run. A new document shares
  // only browser storage, as on Back, provider error return, or app reopening.
  const returned=await stalledLoginHarness({storageRecords});
  assert.match(returned.page.innerHTML,/:browser-retry/);
  assert.equal(returned.loginCalls.length,0,'returning never starts OAuth automatically');
  returned.buttons.find(button=>button.name==='data-auth-browser-retry').click();await flush();
  assert.equal(returned.loginCalls[0].disableAutoLogin,true);
});
test('browser recovery follows both the public root and installed index.html entry point',async()=>{
  for(const paths of [['/factory-pwa/','/factory-pwa/index.html'],['/factory-pwa/index.html','/factory-pwa/']]) {
    const storageRecords=new Map(),departing=await stalledLoginHarness({storageRecords,pathname:paths[0]});
    departing.buttons[0].click();await flush();
    const returned=await stalledLoginHarness({storageRecords,pathname:paths[1]});
    assert.match(returned.page.innerHTML,/:browser-retry/);
  }
});
test('browser recovery expires after ten minutes and is scoped to the SIP path',async()=>{
  const expiredStorage=new Map(),expiredSource=await stalledLoginHarness({storageRecords:expiredStorage});
  expiredSource.buttons[0].click();await flush();
  const expired=await stalledLoginHarness({storageRecords:expiredStorage,clockStart:Date.UTC(2026,10,28)+10*60*1000});
  assert.doesNotMatch(expired.page.innerHTML,/:browser-retry/);

  const sharedStorage=new Map(),source=await stalledLoginHarness({storageRecords:sharedStorage});
  source.buttons[0].click();await flush();
  const otherPath=await stalledLoginHarness({storageRecords:sharedStorage,pathname:'/other-app/'});
  assert.doesNotMatch(otherPath.page.innerHTML,/:browser-retry/);
  const originalPath=await stalledLoginHarness({storageRecords:sharedStorage});
  assert.match(originalPath.page.innerHTML,/:browser-retry/,'another app path must not delete this SIP path recovery marker');
});
test('successful account verification clears recovery and enters from a subsequent SIP document',async()=>{
  const storageRecords=new Map(),departing=await stalledLoginHarness({storageRecords});
  departing.buttons[0].click();await flush();
  departing.setResult(()=>lineContext(departing));departing.emit('focus');await flush();
  assert.ok(departing.page.innerHTML.startsWith('route:'));
  const reopened=await stalledLoginHarness({storageRecords});
  assert.doesNotMatch(reopened.page.innerHTML,/:browser-retry/);
});
test('explicit logout clears recovery instead of offering the previous attempt again',async()=>{
  const storageRecords=new Map(),departing=await stalledLoginHarness({storageRecords});
  departing.buttons[0].click();await flush();
  await departing.manager.revokeSession('logout');await flush();
  const reopened=await stalledLoginHarness({storageRecords});
  assert.doesNotMatch(reopened.page.innerHTML,/:browser-retry/);
});

test('page changes preserve the enabled device notification switch without reloading its state',async()=>{
  const h=await harness({app:true});h.entry.startSessionApp();await flush();
  assert.equal(h.notificationReads,1);assert.equal(h.headerRenders,1);
  assert.equal(h.header.button.getAttribute('aria-checked'),'true');
  const originalButton=h.header.button;
  h.location.hash='#/employee/leave';await h.navigate();await flush();
  assert.equal(h.headerRenders,1);
  assert.equal(h.notificationReads,1);
  assert.equal(h.header.button,originalButton);
  assert.equal(h.header.button.getAttribute('aria-checked'),'true');
});

const lineContext=(h,id='account-1',extra={})=>h.fixture({provider:'supabase-line',session_id:'auth-session-1',
  lineAccount:{id,name:'LINE profile',picture:''},...extra});
test('verified LINE login enters SIP immediately without the extra confirmation page',async()=>{
  const h=await harness({app:true});h.setResult(()=>lineContext(h));
  const target='#/employee/calendar?group='+encodeURIComponent('สกรีน')+'&date=2026-11-30';h.location.hash=target;
  h.entry.startSessionApp();await flush();
  const page=h.roots.get('page-root').innerHTML;
  assert.ok(page.startsWith('route:'));
  assert.doesNotMatch(page,/account-confirmation|data-account-confirm|data-account-switch/);
  assert.equal(h.location.hash,target);assert.equal(h.notificationStarts,1);assert.equal(h.headerRenders,1);
  h.emit('focus');await flush();
  assert.ok(h.roots.get('page-root').innerHTML.startsWith('route:'));
  assert.equal(h.notificationStarts,1);assert.equal(h.location.hash,target);
});
test('a different LINE account enters only after fresh server verification',async()=>{
  const h=await harness({app:true});h.setResult(()=>lineContext(h,'account-2',{employee_id:'employee-2'}));
  h.entry.startSessionApp();await flush();
  assert.ok(h.roots.get('page-root').innerHTML.startsWith('route:'));
  assert.doesNotMatch(h.roots.get('page-root').innerHTML,/account-confirmation/);
  assert.equal(h.notificationStarts,1);assert.ok(h.calls.length>0);
});
test('applicants with a verified LINE identity go directly to registration',async()=>{
  const h=await harness({app:true});
  h.setResult(()=>lineContext(h,'applicant-1',{authenticated:false,applicant:true,identity:{line_display_name:'Applicant'}}));
  h.entry.startSessionApp();await flush();
  assert.equal(h.registrations,1);assert.equal(h.notificationStarts,0);assert.equal(h.manager.getAuthContext(),null);
  assert.doesNotMatch(h.roots.get('page-root').innerHTML,/account-confirmation|data-account-confirm/);
});
test('reopening a signed-in app revalidates LINE and restores the target route directly',async()=>{
  const storageRecords=new Map(),first=await harness({app:true,storageRecords});first.setResult(()=>lineContext(first));
  first.location.hash='#/employee/calendar?date=2026-11-30';first.entry.startSessionApp();await flush();
  assert.ok(first.roots.get('page-root').innerHTML.startsWith('route:'));
  const reopened=await harness({app:true,storageRecords});reopened.setResult(()=>lineContext(reopened));
  reopened.location.hash='#/employee/leave';reopened.entry.startSessionApp();await flush();
  assert.ok(reopened.roots.get('page-root').innerHTML.startsWith('route:'));
  assert.equal(reopened.location.hash,'#/employee/leave');assert.equal(reopened.notificationStarts,1);
  assert.ok(reopened.calls.length>0,'the app still validates the server session on every boot');
});
test('logout clears the legacy confirmation marker and the next verified login enters directly',async()=>{
  const storageRecords=new Map([['factory-pwa-account-confirmed-v1:/factory-pwa/','legacy']]);
  const first=await harness({app:true,storageRecords});first.setResult(()=>lineContext(first));
  first.entry.startSessionApp();await flush();assert.ok(first.roots.get('page-root').innerHTML.startsWith('route:'));
  await first.manager.revokeSession('logout');await flush();
  assert.equal(storageRecords.has('factory-pwa-account-confirmed-v1:/factory-pwa/'),false);
  const next=await harness({app:true,storageRecords});next.setResult(()=>lineContext(next));next.entry.startSessionApp();await flush();
  assert.ok(next.roots.get('page-root').innerHTML.startsWith('route:'));assert.equal(next.notificationStarts,1);
});
test('a legacy confirmation marker never bypasses fresh server authorization',async()=>{
  const storageRecords=new Map([['factory-pwa-account-confirmed-v1:/factory-pwa/','legacy']]);
  const h=await harness({app:true,storageRecords});h.setResult(()=>null);
  h.entry.startSessionApp();await flush();assert.equal(h.notificationStarts,0);assert.equal(h.headerRenders,0);
  assert.ok(!h.roots.get('page-root').innerHTML.startsWith('route:'));
});
test('network failure blocks protected routes until verified LINE authorization recovers',async()=>{
  const storageRecords=new Map([['factory-pwa-account-confirmed-v1:/factory-pwa/','legacy']]);
  const h=await harness({app:true,storageRecords});
  h.setResult(()=>{throw Object.assign(new Error('network unavailable'),{code:'NETWORK_ERROR'});});
  h.entry.startSessionApp();await flush();assert.equal(h.notificationStarts,0);assert.equal(h.headerRenders,0);
  h.setResult(()=>lineContext(h));h.emit('focus');await flush();
  assert.ok(h.roots.get('page-root').innerHTML.startsWith('route:'));assert.equal(h.notificationStarts,1);
});
test('pending LINE transfer masks the old session without revoking the pending request; resume opens original SIP',async()=>{
  const h=await harness({app:true,storedInitially:true});
  h.setResult(()=>({transferPending:true}));h.entry.startSessionApp();await flush();
  assert.equal(h.manager.getAuthContext(),null);
  assert.equal(h.notificationStarts,0);
  assert.match(h.roots.get('page-root').innerHTML,/LINE/);
  h.setResult(()=>lineContext(h));h.emit('focus');await flush();
  assert.ok(h.roots.get('page-root').innerHTML.startsWith('route:'));
  assert.equal(h.notificationStarts,1);
});

test('starting LINE handoff receives a ready result while SIP stays visible without a focus event',async()=>{
  const h=await harness({app:true,storedInitially:false,loginResult:{transfer:true}});
  h.setResult(()=>null);h.entry.startSessionApp();await flush();
  await h.clickLogin();
  assert.equal(h.loginCalls.length,1);
  h.setResult(()=>({transferPending:true}));
  await h.advance(3000);
  assert.equal(h.manager.getAuthContext(),null);
  assert.ok(h.roots.get('page-root').innerHTML.startsWith('login:'));
  h.setResult(()=>lineContext(h));
  await h.advance(3000);
  assert.ok(h.roots.get('page-root').innerHTML.startsWith('route:'));
  const calls=h.calls.length;
  await h.advance(30000);
  assert.equal(h.calls.length,calls,'completed handoff stops polling');
});

test('new LINE handoff does not poll while SIP is hidden and resumes when visible',async()=>{
  const h=await harness({app:true,storedInitially:false,loginResult:{transfer:true}});
  h.setResult(()=>null);h.entry.startSessionApp();await flush();
  await h.clickLogin();h.visible(true);
  const calls=h.calls.length;h.setResult(()=>lineContext(h));
  await h.advance(30000);
  assert.equal(h.calls.length,calls);
  h.visible(false);await flush();
  assert.ok(h.roots.get('page-root').innerHTML.startsWith('route:'));
});
