import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const code=fs.readFileSync(new URL('../js/liff-login.js',import.meta.url),'utf8').replace(/\bexport\s+(?=(?:async\s+)?function)/g,'');
function harness({loggedIn=true,inClient=true,token='header.payload.signature',initError=false,result={data:{session:{access_token:'SUPABASE',refresh_token:'REFRESH'}}},signedOut=()=>false}={}) {
  const calls=[];
  const context=vm.createContext({URL,Error,Promise,document:{createElement(){throw new Error('network SDK must be injected');}}});
  const api=vm.runInContext(`(()=>{${code};return {completeLiffSignIn,liffEntryUrl,openLiffBrowserFallback};})()`,context);
  const config={enabled:true,liffId:'2012093356-TestApp',provider:'custom:factory-pwa-line-liff'};
  const sdk={async init(options){calls.push(['init',options]);if(initError)throw new Error('SECRET_PROVIDER_ERROR');},
    isLoggedIn:()=>loggedIn,isInClient:()=>inClient,getIDToken:()=>token,login:options=>calls.push(['login',options]),openWindow:options=>calls.push(['external',options])};
  const client={auth:{async signInWithIdToken(options){calls.push(['exchange',options]);return result;}}};
  return {...api,calls,config,run:(extra={})=>api.completeLiffSignIn({config,client,redirectUri:'https://jame023.github.io/factory-pwa-staff-test/',loadSdk:async()=>sdk,isSignedOut:signedOut,...extra})};
}
test('LIFF link contains intent only and is restricted to the SIP channel',()=>{
 const h=harness();const url=new URL(h.liffEntryUrl(h.config));
 assert.equal(url.origin,'https://liff.line.me');assert.equal(url.search,'?sip_liff=1');assert.equal(url.hash,'');
 for(const config of [{...h.config,enabled:false},{...h.config,liffId:''},{...h.config,liffId:'123456-OtherApp'},{...h.config,provider:'custom:another'}])assert.throws(()=>h.liffEntryUrl(config));
});

test('configured test candidate exposes optional LIFF while preserving the normal PKCE button',()=>{
 const config=fs.readFileSync(new URL('../js/config.js',import.meta.url),'utf8').replace(/\bexport\s+(?=const)/g,'');
 const screen=fs.readFileSync(new URL('../components/login-screen.js',import.meta.url),'utf8').replace(/^import[^\n]+\n/gm,'').replace(/\bexport\s+(?=function)/g,'');
 const context=vm.createContext({escapeHtml:s=>s});
 const html=vm.runInContext(`(()=>{${config}\n${screen};return renderLoginScreen();})()`,context);
 assert.match(html,/data-auth-liff/);assert.match(html,/data-auth-login/);assert.match(html,/data-auth-register/);
 assert.doesNotMatch(html,/data-account-confirm/);
});
test('LIFF in-client success exchanges with native Supabase Auth and never builds an OAuth URL',async()=>{
 const h=harness();assert.equal((await h.run()).authenticated,true);
 assert.deepEqual(h.calls.map(x=>x[0]),['init','exchange']);assert.equal(h.calls[1][1].provider,h.config.provider);
 assert.equal(h.calls[1][1].token,'header.payload.signature');
});
test('external browser asks the SDK to log in with an allowlisted fixed callback',async()=>{
 const h=harness({loggedIn:false,inClient:false});assert.equal((await h.run()).redirecting,true);
 assert.deepEqual(h.calls.map(x=>x[0]),['init','login']);assert.equal(h.calls[1][1].redirectUri,'https://jame023.github.io/factory-pwa-staff-test/?sip_liff=1');
});
test('not logged in inside LIFF fails without calling liff.login or token exchange',async()=>{
 const h=harness({loggedIn:false});await assert.rejects(h.run(),{code:'oauth_liff_not_authenticated'});assert.deepEqual(h.calls.map(x=>x[0]),['init']);
});
test('SDK/init failure is recoverable without disclosing provider internals',async()=>{
 const h=harness({initError:true});await assert.rejects(h.run(),e=>e.code==='oauth_liff_init_failed'&&!e.message.includes('SECRET'));assert.equal(h.calls.length,1);
});
test('missing and malformed tokens never reach Supabase',async()=>{
 for(const token of [null,'','bad','a.b.c.d','a.b.' ,'x'.repeat(10001)]){const h=harness({token});await assert.rejects(h.run(),{code:'oauth_liff_invalid_token'});assert.equal(h.calls.length,1);}
});
for(const reason of ['expired','wrong issuer','wrong audience','invalid signature','inactive employee','duplicate employee'])test(`server rejection: ${reason} never authenticates`,async()=>{
 const h=harness({result:{error:{message:reason}}});await assert.rejects(h.run(),{code:'oauth_liff_exchange_failed'});
});
test('incomplete server session is rejected',async()=>{
 const h=harness({result:{data:{session:{access_token:'ONLY_ACCESS'}}}});await assert.rejects(h.run(),{code:'oauth_liff_exchange_failed'});
});
test('signed-out guard runs before initialization and again before exchange',async()=>{
 const first=harness({signedOut:()=>true});await assert.rejects(first.run(),{code:'oauth_liff_signed_out'});assert.equal(first.calls.length,0);
 let reads=0;const second=harness({signedOut:()=>++reads>1});await assert.rejects(second.run(),{code:'oauth_liff_signed_out'});assert.deepEqual(second.calls.map(x=>x[0]),['init']);
});
test('redirect outside SIP, credentials, query and hash are rejected before loading SDK',async()=>{
 for(const redirectUri of ['https://evil.invalid/','https://jame023.github.io/another/','https://user:pass@jame023.github.io/factory-pwa-staff-test/','https://jame023.github.io/factory-pwa-staff-test/?token=bad','https://jame023.github.io/factory-pwa-staff-test/#/admin']) {
   const h=harness();await assert.rejects(h.run({redirectUri}));assert.equal(h.calls.length,0);
 }
});
test('disabled configuration has no SDK, exchange or storage side effects',async()=>{
 const h=harness();await assert.rejects(h.run({config:{...h.config,enabled:false}}),{code:'oauth_liff_not_configured'});assert.equal(h.calls.length,0);
});

test('fallback inside initialized LIFF opens the fixed SIP page externally without an authorization URL',async()=>{
 const h=harness();await h.run();assert.equal(h.openLiffBrowserFallback({selectAccount:true}),true);
 assert.equal(h.calls.at(-1)[0],'external');assert.equal(h.calls.at(-1)[1].url,'https://jame023.github.io/factory-pwa-staff-test/index.html?sip_line_switch=1');assert.equal(h.calls.at(-1)[1].external,true);
 const external=harness({inClient:false});await external.run();assert.equal(external.openLiffBrowserFallback(),false);
 const uninitialized=harness();assert.equal(uninitialized.openLiffBrowserFallback(),false);assert.equal(uninitialized.calls.length,0);
});
