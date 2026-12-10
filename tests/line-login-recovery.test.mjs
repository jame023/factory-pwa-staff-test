import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { TextEncoder } from 'node:util';

const root = process.env.SIP_SOURCE_ROOT || path.resolve(import.meta.dirname, '..');
const plain = source => source.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm, '')
  .replace(/\bexport\s+(?=(?:async\s+)?(?:class|function|const|let))/g, '');
function source(file) { return (file==='js/auth.js' ? plain(fs.readFileSync(path.join(root,'js/account-confirmation-state.js'),'utf8'))+'\n' : '')+plain(fs.readFileSync(path.join(root, file), 'utf8')); }

function pkceHarness() {
  const events = [], storage = new Map();
  const location = { assigned: '', assign(url) { this.assigned = url; events.push('redirect'); } };
  const authWindow = {location:{assigned:'',assign(url){this.assigned=url;events.push('popup-redirect');}},sessionStorage:{setItem(){}}};
  const context = vm.createContext({crypto:webcrypto, Uint8Array, TextEncoder, btoa, URL, URLSearchParams, Date, location,
    localStorage:{setItem:(key,value)=>storage.set('local:'+key,value),getItem:key=>storage.get('local:'+key)||null},
    withOAuthLock:action=>action(), saveOAuthAttempt:async attempt=>{events.push('saved');return attempt;},
    sessionStorage:{setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}});
  const {startPkceOAuth} = vm.runInContext(`(function(){${source('js/pkce-oauth.js')};return {startPkceOAuth};})()`, context);
  return {startPkceOAuth,events,storage,location,authWindow};
}

test('LINE SSO confirmation keeps PKCE and disables auto-login', async () => {
  const h = pkceHarness();
  await h.startPkceOAuth({supabaseUrl:'https://example.supabase.co',provider:'custom:factory-pwa-line',
    redirectTo:'https://example.invalid/factory-pwa/',disableAutoLogin:true});
  const url = new URL(h.location.assigned);
  assert.equal(url.pathname, '/auth/v1/authorize');
  assert.equal(url.searchParams.get('provider'), 'custom:factory-pwa-line');
  assert.equal(url.searchParams.get('redirect_to'), 'https://example.invalid/factory-pwa/');
  assert.equal(url.searchParams.get('disable_auto_login'), 'true');
  assert.equal(url.searchParams.get('code_challenge_method'), 's256');
  assert.match(url.searchParams.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
  assert.match(h.storage.get('factory-pwa-p18-pkce-verifier'), /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(h.events, ['saved','redirect']);
});

test('PKCE defaults to allowing LINE mobile login without forcing password entry or consent', async () => {
  const h = pkceHarness();
  await h.startPkceOAuth({supabaseUrl:'https://example.supabase.co',provider:'custom:factory-pwa-line',
    redirectTo:'https://example.invalid/factory-pwa/'});
  const params = new URL(h.location.assigned).searchParams;
  assert.equal(params.has('disable_auto_login'), false);
  assert.equal(params.has('prompt'), false);
  assert.equal(params.has('max_age'), false);
  assert.equal(params.has('switch_amr'), false);
});

test('installed PWA can keep the PKCE callback in its opened window', async () => {
  const h = pkceHarness();
  const handoff = await h.startPkceOAuth({supabaseUrl:'https://example.supabase.co',provider:'custom:factory-pwa-line',
    redirectTo:'https://example.invalid/factory-pwa/',disableAutoLogin:true,authWindow:h.authWindow});
  assert.equal(handoff.popup,true);
  assert.equal(h.location.assigned,'');
  const url = new URL(h.authWindow.location.assigned);
  assert.equal(url.searchParams.get('redirect_to'),'https://example.invalid/factory-pwa/');
  assert.equal(url.searchParams.get('disable_auto_login'),'true');
  assert.equal(url.searchParams.get('code_challenge_method'),'s256');
  assert.match(url.searchParams.get('code_challenge'),/^[A-Za-z0-9_-]{43}$/);
  assert.equal(h.authWindow.opener,null);
  assert.deepEqual(h.events,['saved','popup-redirect']);
});

test('provider allows LINE mobile login without changing the callback', async () => {
  let options;
  const context=vm.createContext({APP_MODE:'supabase-line',SUPABASE_URL:'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY:'public-test',SUPABASE_LINE_PROVIDER:'custom:factory-pwa-line',
    navigator:{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)',standalone:false},
    location:{origin:'https://example.invalid',pathname:'/factory-pwa/'},
    localStorage:{removeItem(){}},withSessionLock:action=>action(),startPkceOAuth:async value=>{options=value;}});
  const {authProvider}=vm.runInContext(`(function(){${source('js/auth.js')};return {authProvider};})()`,context);
  await authProvider.login();
  assert.equal(options.disableAutoLogin,false);
  assert.equal(options.redirectTo,'https://example.invalid/factory-pwa/');
  assert.equal(options.authWindow,null);
});

test('iOS Home Screen PWA keeps LINE Auto Login in its authorization window', async () => {
  let options,openCalls=0;
  const authWindow={sessionStorage:{setItem(key,value){this[key]=value;}},close(){this.closed=true;},location:{}};
  const context=vm.createContext({APP_MODE:'supabase-line',SUPABASE_URL:'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY:'public-test',SUPABASE_LINE_PROVIDER:'custom:factory-pwa-line',
    navigator:{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)',standalone:true},
    open(url,target){openCalls++;assert.equal(url,'about:blank');assert.equal(target,'_blank');return authWindow;},
    location:{origin:'https://example.invalid',pathname:'/factory-pwa/'},
    localStorage:{removeItem(){}},withSessionLock:action=>action(),
    startPkceOAuth:async value=>{options=value;return {popup:Boolean(value.authWindow)};}});
  const {authProvider}=vm.runInContext(`(function(){${source('js/auth.js')};return {authProvider};})()`,context);
  const result=await authProvider.login();
  assert.equal(openCalls,1);
  assert.equal(authWindow.sessionStorage['factory-pwa-line-auth-popup-v1'],'1');
  assert.equal(options.authWindow,authWindow);
  assert.equal(options.disableAutoLogin,false);
  assert.equal(result.popup,true);
});

test('Android installed PWA keeps LINE Auto Login in its authorization window', async () => {
  let options,openCalls=0;
  const authWindow={sessionStorage:{setItem(key,value){this[key]=value;}},close(){this.closed=true;},location:{}};
  const context=vm.createContext({APP_MODE:'supabase-line',SUPABASE_URL:'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY:'public-test',SUPABASE_LINE_PROVIDER:'custom:factory-pwa-line',
    navigator:{userAgent:'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/138.0.0.0 Mobile Safari/537.36'},
    matchMedia:query=>({matches:query==='(display-mode: standalone)'}),
    open(url,target){openCalls++;assert.equal(url,'about:blank');assert.equal(target,'_blank');return authWindow;},
    location:{origin:'https://example.invalid',pathname:'/factory-pwa/'},
    localStorage:{removeItem(){}},withSessionLock:action=>action(),
    startPkceOAuth:async value=>{options=value;return {popup:Boolean(value.authWindow)};}});
  const {authProvider}=vm.runInContext(`(function(){${source('js/auth.js')};return {authProvider};})()`,context);
  const result=await authProvider.login();
  assert.equal(openCalls,1);
  assert.equal(options.authWindow,authWindow);
  assert.equal(options.disableAutoLogin,false);
  assert.equal(result.popup,true);
});

test('iOS PWA login retry reuses its current authorization window', async () => {
  let options,openCalls=0;
  const context=vm.createContext({APP_MODE:'supabase-line',SUPABASE_URL:'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY:'public-test',SUPABASE_LINE_PROVIDER:'custom:factory-pwa-line',
    navigator:{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)',standalone:true},
    sessionStorage:{getItem:()=> '1'},open(){openCalls++;return null;},
    location:{origin:'https://example.invalid',pathname:'/factory-pwa/'},
    localStorage:{removeItem(){}},withSessionLock:action=>action(),
    startPkceOAuth:async value=>{options=value;return {popup:Boolean(value.authWindow)};}});
  const {authProvider}=vm.runInContext(`(function(){${source('js/auth.js')};return {authProvider};})()`,context);
  const result=await authProvider.login();
  assert.equal(openCalls,0);
  assert.equal(options.authWindow,null);
  assert.equal(result,null);
});

test('logout wins over an OAuth callback that is still completing', async () => {
  const callback={};callback.promise=new Promise(resolve=>{callback.resolve=resolve;});
  const local=new Map([['factory-pwa-account-confirmed-v1:/factory-pwa/','old-confirmation']]),sessionStorage=new Map();
  let lockTail=Promise.resolve(),setSessionCalls=0,signOutCalls=0;
  const withSessionLock=action=>{
    const previous=lockTail;let release;
    lockTail=new Promise(resolve=>{release=resolve;});
    return previous.then(action).finally(release);
  };
  const client={auth:{
    async setSession(){setSessionCalls++;return {error:null};},
    async signOut(){signOutCalls++;return {error:null};}
  }};
  const storage=values=>({getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)});
  const context=vm.createContext({APP_MODE:'supabase-line',SUPABASE_URL:'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY:'public-test',SUPABASE_LINE_PROVIDER:'custom:factory-pwa-line',
    ROLE_LABELS:{employee:'พนักงาน',executive:'ผู้บริหาร',admin:'Admin'},MOCK_USERS:[],MOCK_SESSION_ROLE:'employee',MOCK_SESSION_GROUP:'',
    LINE_LIFF_ID:'',API_BASE_URL:'',startPkceOAuth:async()=>{},completePkceOAuth:()=>callback.promise,
    withSessionLock,getAuthClient:()=>client,loadSession:async()=>null,deleteSession:async()=>{},requestReadOnly:async()=>{},
    normalizeRole:value=>value,normalizeGroup:value=>value,ACTIVE_DIRECTORY_NAMES:[],DIRECTORY_SNAPSHOT_DATE:'',getStore:()=>({employees:[]}),
    localStorage:storage(local),sessionStorage:storage(sessionStorage),location:{origin:'https://example.invalid',pathname:'/factory-pwa/'}});
  const api=vm.runInContext(`(function(){${source('js/auth.js')};return {authProvider,getSupabaseLineAccessToken};})()`,context);
  const checking=api.authProvider.getSession();
  await new Promise(setImmediate);
  const logout=api.authProvider.logout();
  await new Promise(setImmediate);
  assert.equal(local.get('factory-pwa-session-signed-out'),'1');
  assert.equal(signOutCalls,0,'logout waits for callback adoption to release the shared lock');
  assert.equal(local.has('factory-pwa-account-confirmed-v1:/factory-pwa/'),false);
  callback.resolve({accessToken:'late-access-token',refreshToken:'late-refresh-token'});
  assert.equal(await checking,null);
  await logout;
  assert.equal(setSessionCalls,0,'a callback completing after logout starts is never imported');
  assert.equal(signOutCalls,1);
  assert.equal(local.get('factory-pwa-session-signed-out'),'1');
  assert.equal(api.getSupabaseLineAccessToken(),'');
});

test('explicit account switching forces LINE authentication instead of silently returning the same account', async()=>{
  const h=pkceHarness();
  await h.startPkceOAuth({supabaseUrl:'https://example.supabase.co',provider:'custom:factory-pwa-line',
    redirectTo:'https://example.invalid/factory-pwa/',selectAccount:true});
  const params=new URL(h.location.assigned).searchParams;
  assert.equal(params.get('prompt'),'login');
  assert.equal(params.get('disable_auto_login'),'true');
  assert.match(params.get('code_challenge'),/^[A-Za-z0-9_-]{43}$/);
});

test('an explicit new LINE login clears the sign-out guard under the session lock', async () => {
  const local=new Map([['factory-pwa-session-signed-out','1']]);let startCalls=0,lockTail=Promise.resolve();
  const withSessionLock=action=>{
    const previous=lockTail;let release;
    lockTail=new Promise(resolve=>{release=resolve;});
    return previous.then(action).finally(release);
  };
  const context=vm.createContext({APP_MODE:'supabase-line',SUPABASE_URL:'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY:'public-test',SUPABASE_LINE_PROVIDER:'custom:factory-pwa-line',
    ROLE_LABELS:{employee:'พนักงาน',executive:'ผู้บริหาร',admin:'Admin'},MOCK_USERS:[],MOCK_SESSION_ROLE:'employee',MOCK_SESSION_GROUP:'',
    LINE_LIFF_ID:'',API_BASE_URL:'',startPkceOAuth:async()=>{startCalls++;},completePkceOAuth:async()=>null,
    withSessionLock,getAuthClient:()=>({auth:{}}),loadSession:async()=>null,deleteSession:async()=>{},requestReadOnly:async()=>{},
    normalizeRole:value=>value,normalizeGroup:value=>value,ACTIVE_DIRECTORY_NAMES:[],DIRECTORY_SNAPSHOT_DATE:'',getStore:()=>({employees:[]}),
    localStorage:{getItem:key=>local.get(key)??null,setItem:(key,value)=>local.set(key,value),removeItem:key=>local.delete(key)},
    sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},location:{origin:'https://example.invalid',pathname:'/factory-pwa/'}});
  const {authProvider}=vm.runInContext(`(function(){${source('js/auth.js')};return {authProvider};})()`,context);
  await authProvider.login();
  assert.equal(local.has('factory-pwa-session-signed-out'),false);
  assert.equal(startCalls,1);
});

test('login screen submits LINE authentication directly and has no SIP confirmation page', () => {
  function render(mode,options={}) {
    const context=vm.createContext({APP_MODE:mode,escapeHtml:s=>s});
    return vm.runInContext(`(function(){${source('components/login-screen.js')};return renderLoginScreen;})()`,context)('',options);
  }
  const real=render('supabase-line');
  assert.match(real,/data-auth-login/);
  assert.match(real,/LINE/);
  assert.match(real,/SIP/);
  assert.doesNotMatch(real,/account-confirmation|data-account-confirm|data-account-switch/);
  assert.doesNotMatch(real,/type="password"|type="email"|browser/i);
  assert.match(render('supabase-line',{allowAccountSwitch:true}),/data-auth-switch-account/);
  assert.doesNotMatch(render('mock'),/LINE/);
});

test('retry is offered only after a failed handoff and uses no SIP credential form',()=>{
  const context=vm.createContext({APP_MODE:'supabase-line',escapeHtml:s=>s});
  const render=vm.runInContext(`(function(){${source('components/login-screen.js')};return renderLoginScreen;})()`,context);
  assert.doesNotMatch(render(''),/data-auth-browser-retry/);
  assert.match(render('retry',{allowBrowserRetry:true}),/data-auth-browser-retry/);
  assert.doesNotMatch(render('retry',{allowBrowserRetry:true}),/type="password"|type="email"/);
});

test('validated LINE identity and profile are retained for employees and applicants',async()=>{
  for(const applicant of [false,true]) for(const provider of ['custom:factory-pwa-line','custom:factory-pwa-line-liff']) {
    const sub='U'+'a'.repeat(32),expiry=Math.floor(Date.now()/1000)+3600;
    const claims={session_id:'session-1',iat:1,app_metadata:applicant?{employee_status:'not_found',role:'applicant'}:{role:'employee'}};
    const token='header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.signature';
    const user={id:'auth-1',user_metadata:{name:'not the source',picture:'https://evil.invalid/profile'},
      identities:[{provider,identity_data:{sub,name:'Current LINE name',picture:'https://profile.line-scdn.net/current'}}]};
    const context=vm.createContext({APP_MODE:'supabase-line',SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test',SUPABASE_LINE_PROVIDER:'custom:factory-pwa-line',
      LINE_LIFF_ENABLED:true,LINE_LIFF_SUPABASE_PROVIDER:'custom:factory-pwa-line-liff',
      ROLE_LABELS:{employee:'พนักงาน'},URL,URLSearchParams,atob,Date,withSessionLock:action=>action(),completePkceOAuth:async()=>null,
      localStorage:{getItem:()=>null},sessionStorage:{setItem(){}},
      getAuthClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:token,expires_at:expiry}}}),getUser:async()=>({data:{user}})}}),
      fetch:async url=>({ok:true,json:async()=>url.pathname.endsWith('registration_current_identity')?{employee_exists:false,line_display_name:'Applicant'}
        :url.pathname.endsWith('factory_session_status')?{authorized:true,employee_id:'employee-1',role:'employee',main_group:'สกรีน',groups:['สกรีน']}
        :url.pathname.endsWith('/employees')?[{id:'employee-1',employee_name:'Employee',line_display_name:'Old employee name',line_user_id:sub,main_group:'สกรีน',active:true}]
        :[{group_name:'สกรีน'}]})});
    const {authProvider}=vm.runInContext(`(function(){${source('js/auth.js')};return {authProvider};})()`,context);
    const session=await authProvider.getSession();
    assert.equal(session.lineAccount.id,'auth-1');assert.equal(session.lineAccount.name,'Current LINE name');
    assert.equal(session.lineAccount.picture,'https://profile.line-scdn.net/current');
    assert.equal(Boolean(session.applicant),applicant);
    user.identities.push({provider:'custom:factory-pwa-line',identity_data:{sub:'U'+'b'.repeat(32)}});
    await assert.rejects(authProvider.getSession(),{code:'invalid_identity'});
    user.identities.pop();
    if(provider==='custom:factory-pwa-line-liff') {
      context.LINE_LIFF_ENABLED=false;
      await assert.rejects(authProvider.getSession(),{code:'invalid_identity'});
    }
  }
});
