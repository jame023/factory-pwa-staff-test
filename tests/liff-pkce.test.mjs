import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const clean=s=>s.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:class|function|const|let))/g,'');
const code=clean(fs.readFileSync(new URL('../js/pkce-oauth.js',import.meta.url),'utf8'));
const FLOW='factory-pwa-auth-flow-v1';
function harness(shared={local:new Map(),attempt:null}){
 let rejectExchange=false;
 const session=new Map(),requests=[];
 const context=vm.createContext({crypto:webcrypto,Uint8Array,TextEncoder,btoa,URL,URLSearchParams,Date,AbortSignal,
  location:{search:'?code=old-code',pathname:'/factory-pwa-staff-test/',hash:'',assign(){}},history:{replaceState(){}},
  localStorage:{setItem:(k,v)=>shared.local.set(k,v),getItem:k=>shared.local.get(k)||null},
  sessionStorage:{setItem:(k,v)=>session.set(k,v),getItem:k=>session.get(k)||null,removeItem:k=>session.delete(k)},
  withOAuthLock:fn=>fn(),saveOAuthAttempt:async a=>{shared.attempt=a;},loadOAuthAttempt:async()=>shared.attempt,deleteOAuthAttempt:async()=>{shared.attempt=null;},
  fetch:async(...args)=>{requests.push(args);return {ok:!rejectExchange,status:rejectExchange?400:200,json:async()=>rejectExchange?{error:'invalid grant'}:{access_token:'NEW',refresh_token:'REFRESH'}};}});
 const api=vm.runInContext(`(()=>{${code};return {startPkceOAuth,completePkceOAuth,supersedePkceOAuth,claimLiffOAuth};})()`,context);
 return {...api,shared,session,requests,rejectExchange:()=>{rejectExchange=true;},start:()=>api.startPkceOAuth({supabaseUrl:'https://example.supabase.co',provider:'custom:factory-pwa-line',redirectTo:'https://jame023.github.io/factory-pwa-staff-test/'})};
}
test('current PKCE callback can recover in a fresh document without a tab-local flow marker',async()=>{
 const shared={local:new Map(),attempt:null},start=harness(shared),fresh=harness(shared);
 await start.start();assert.equal(fresh.session.get(FLOW),undefined);
 const result=await fresh.completePkceOAuth({supabaseUrl:'https://example.supabase.co',publishableKey:'public'});
 assert.equal(result.accessToken,'NEW');assert.equal(fresh.requests.length,1);assert.equal(shared.attempt,null);
});
test('an invalid old code in a fresh document never consumes the shared current PKCE attempt',async()=>{
 const shared={local:new Map(),attempt:null},start=harness(shared),old=harness(shared),current=harness(shared);
 await start.start();const attempt=shared.attempt;old.rejectExchange();
 assert.equal((await old.completePkceOAuth({supabaseUrl:'https://example.supabase.co',publishableKey:'public'})).errorCode,'oauth_exchange_failed');
 assert.equal(shared.attempt,attempt);
 assert.equal((await current.completePkceOAuth({supabaseUrl:'https://example.supabase.co',publishableKey:'public'})).accessToken,'NEW');
});
test('a stale LIFF callback cannot replace a newer explicit PKCE selection',async()=>{
 const shared={local:new Map(),attempt:null},old=harness(shared),latest=harness(shared);
 const oldFlow=await old.supersedePkceOAuth();await latest.start();const attempt=shared.attempt,selected=shared.local.get(FLOW);
 await assert.rejects(old.claimLiffOAuth(oldFlow),{code:'oauth_liff_attempt_superseded'});
 assert.equal(shared.attempt,attempt);assert.equal(shared.local.get(FLOW),selected);
 const empty=harness();assert.equal(await empty.claimLiffOAuth(oldFlow),oldFlow,'new isolated context can claim the incoming selection');
 assert.equal(await empty.claimLiffOAuth(oldFlow),oldFlow,'same selection survives its callback document');
});
test('LIFF supersedes a pending PKCE callback including legacy verifier fallback',async()=>{
 const h=harness();await h.start();assert.ok(h.shared.attempt);await h.supersedePkceOAuth();
 assert.equal(h.shared.attempt,null);assert.match(h.shared.local.get(FLOW),/^liff:/);
 h.session.set('factory-pwa-p18-pkce-verifier','a'.repeat(43));
 const result=await h.completePkceOAuth({supabaseUrl:'https://example.supabase.co',publishableKey:'public'});
 assert.equal(result.errorCode,'oauth_attempt_superseded');assert.equal(h.requests.length,0);
});
test('an old popup cannot exchange against or delete a newer PKCE attempt',async()=>{
 const shared={local:new Map(),attempt:null},old=harness(shared),latest=harness(shared);
 await old.start();const oldId=old.session.get(FLOW);await latest.start();const latestAttempt=shared.attempt;
 assert.notEqual(oldId,latest.session.get(FLOW));
 assert.equal((await old.completePkceOAuth({supabaseUrl:'https://example.supabase.co',publishableKey:'public'})).errorCode,'oauth_attempt_superseded');
 assert.equal(shared.attempt,latestAttempt);assert.equal(old.requests.length,0);
 const result=await latest.completePkceOAuth({supabaseUrl:'https://example.supabase.co',publishableKey:'public'});
 assert.equal(result.accessToken,'NEW');assert.equal(latest.requests.length,1);
});

test('LIFF client fallback exits to browser and never builds an in-client PKCE URL',async()=>{
 for(const state of ['in-client','unknown','external']) {
  let pkceCalls=0,externalCalls=0;
  const context=vm.createContext({APP_MODE:'supabase-line',SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public',SUPABASE_LINE_PROVIDER:'custom:factory-pwa-line',
   LINE_LIFF_ENABLED:true,liff:{},location:{origin:'https://jame023.github.io',pathname:'/factory-pwa-staff-test/',search:'?sip_liff=1'},
   localStorage:{removeItem(){}},withSessionLock:fn=>fn(),startPkceOAuth:async()=>{pkceCalls++;return null;}});
  const source=clean(fs.readFileSync(new URL('../js/auth.js',import.meta.url),'utf8'));
  const script=new vm.Script(`(()=>{${source};return authProvider;})()`,{importModuleDynamically:async()=>{
   const module=new vm.SyntheticModule(['openLiffBrowserFallback','liffBrowserState'],function(){
    this.setExport('openLiffBrowserFallback',options=>{assert.equal(options.selectAccount,true);if(state==='in-client'){externalCalls++;return true;}return false;});
    this.setExport('liffBrowserState',()=>state);
   },{context});await module.link(()=>{});await module.evaluate();return module;
  }});
  const provider=script.runInContext(context);
  if(state==='unknown')await assert.rejects(provider.login({selectAccount:true}));
  else {const result=await provider.login({selectAccount:true});if(state==='in-client')assert.equal(result.external,true);}
  assert.equal(pkceCalls,state==='external'?1:0);assert.equal(externalCalls,state==='in-client'?1:0);
 }
});

test('successful native LIFF sign-in never imports an older PKCE account',async()=>{
 for(const redirecting of [false,true]) {
 let pkceCalls=0,imports=0,superseded=0;
 const sub='U'+'b'.repeat(32),expiry=Math.floor(Date.now()/1000)+3600;
 const token='header.'+Buffer.from(JSON.stringify({session_id:'new-session',iat:1,app_metadata:{role:'employee'}})).toString('base64url')+'.signature';
 const user={id:'new-auth',identities:[{provider:'custom:factory-pwa-line-liff',identity_data:{sub,name:'New LINE account'}}]};
 const context=vm.createContext({APP_MODE:'supabase-line',SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public',SUPABASE_LINE_PROVIDER:'custom:factory-pwa-line',
  LINE_LIFF_ENABLED:true,LINE_LIFF_ID:'2012093356-TestApp',LINE_LIFF_SUPABASE_PROVIDER:'custom:factory-pwa-line-liff',
  ROLE_LABELS:{employee:'Employee'},URL,URLSearchParams,atob,Date,withSessionLock:fn=>fn(),
  claimLiffOAuth:async()=>{superseded++;return 'liff:11111111-1111-4111-8111-111111111111';},completePkceOAuth:async()=>{pkceCalls++;return {accessToken:'OLD_ACCOUNT',refreshToken:'OLD_REFRESH'};},
  localStorage:{getItem:()=>null},sessionStorage:{setItem(){}},history:{replaceState(){}},
  location:{origin:'https://jame023.github.io',pathname:'/factory-pwa-staff-test/',search:'?sip_liff=1',hash:''},
  getAuthClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:token,expires_at:expiry}}}),getUser:async()=>({data:{user}}),setSession:async()=>{imports++;}}}),
  fetch:async url=>({ok:true,json:async()=>url.pathname.endsWith('factory_session_status')?{authorized:true,employee_id:'employee-B',role:'employee',main_group:'สกรีน',groups:['สกรีน']}
   :url.pathname.endsWith('/employees')?[{id:'employee-B',employee_name:'New employee',line_user_id:sub,main_group:'สกรีน',active:true}]:[{group_name:'สกรีน'}]})});
 const source=clean(fs.readFileSync(new URL('../js/auth.js',import.meta.url),'utf8'));
 const script=new vm.Script(`(()=>{${source};return authProvider;})()`,{importModuleDynamically:async()=>{
  const module=new vm.SyntheticModule(['completeLiffSignIn','requireLiffConfiguration'],function(){this.setExport('completeLiffSignIn',async options=>{await options.claimFlow();return redirecting?{redirecting:true}:{authenticated:true};});this.setExport('requireLiffConfiguration',()=>{});},{context});
  await module.link(()=>{});await module.evaluate();return module;
 }});
 const provider=script.runInContext(context);const result=await provider.getSession();
 if(redirecting)assert.equal(result.redirecting,true);
 else {assert.equal(result.employee_id,'employee-B');assert.equal(result.lineAccount.id,'new-auth');}
 assert.equal(pkceCalls,0);assert.equal(imports,0);assert.equal(superseded,1);
 }
});
