import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom');
const source=fs.readFileSync(new URL('../js/line-confirmation.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'');
async function setup(pictureUrl){
 const dom=new JSDOM('<div id="page-root"></div><div id="header-root"></div><div id="nav-root"></div><div id="page-loading"></div>',{url:'https://jame023.github.io/factory-pwa-staff-test/index.html?sip_liff=1&sip_transfer=00000000-0000-4000-8000-000000000001&sip_writer='+'a'.repeat(64)});
 const w=dom.window,sent=[];
 const sdk={init:async()=>{},isLoggedIn:()=>true,isInClient:()=>true,getProfile:async()=>({displayName:'<บัญชีทดสอบ>',pictureUrl}),getIDToken:()=> 'header.synthetic.signature',closeWindow(){}};
 const ctx=vm.createContext({document:w.document,location:w.location,history:w.history,URL:w.URL,URLSearchParams:w.URLSearchParams,LINE_LIFF_ID:'test',loadLiffSdk:async()=>sdk,sendLoginTransfer:async(...args)=>sent.push(args)});
 await new vm.Script(`(async()=>{${source}})()`).runInContext(ctx);
 return {dom,w,sent};
}
test('confirmation displays safe LINE picture and literal display name; confirmation still sends once',async()=>{
 const h=await setup('https://profile.line-scdn.net/test-picture');try{
  const img=h.w.document.querySelector('[data-line-profile] img');assert.ok(img);assert.equal(img.src,'https://profile.line-scdn.net/test-picture');
  img.onerror();assert.ok(img.src.endsWith('/assets/icons/sip-logo.png'));assert.equal(img.onerror,null);
  assert.ok(h.w.document.querySelector('[data-line-profile]').textContent.includes('<บัญชีทดสอบ>'));assert.equal(h.w.document.querySelector('script'),null);
  await h.w.document.querySelector('button').onclick();assert.equal(h.sent.length,1);
 }finally{h.w.close();}
});
test('missing or untrusted profile picture falls back to a local avatar and image failure stays usable',async()=>{
 for(const value of [undefined,'javascript:alert(1)','https://evil.example/photo']){
  const h=await setup(value);try{
   const img=h.w.document.querySelector('[data-line-profile] img');assert.ok(img);assert.ok(img.src.endsWith('/assets/icons/sip-logo.png'));
   assert.ok(h.w.document.querySelector('button'));assert.ok(h.w.document.querySelector('[data-line-profile]').textContent.includes('<บัญชีทดสอบ>'));
  }finally{h.w.close();}
 }
});
