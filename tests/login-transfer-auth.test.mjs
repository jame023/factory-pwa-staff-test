import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Android and iPhone: both login buttons preserve original app and route through recipient-bound transfer',async()=>{
 for(const userAgent of ['Android','iPhone']){
  const calls=[],window={opener:{},location:{replace:url=>calls.push(['navigate',url])}};
  const context=vm.createContext({LINE_PWA_RETURN_ENABLED:true,LINE_LIFF_ENABLED:true,APP_MODE:'supabase-line',
   navigator:{userAgent},localStorage:{removeItem:k=>calls.push(['remove',k]),getItem:()=>null},
   location:{assign(){throw new Error('must not replace installed SIP');}},open:()=>window,
   withSessionLock:async fn=>fn(),supersedePkceOAuth:async()=>calls.push(['supersede'])});
  const source=read('js/auth.js').replace(/^import[\s\S]*?from\s*['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport /g,'');
  const script=new vm.Script(`(()=>{${source};return authProvider;})()`,{importModuleDynamically:async()=>{
   const m=new vm.SyntheticModule(['beginLoginTransfer','receiveLoginTransfer'],function(){
    this.setExport('beginLoginTransfer',async()=>{calls.push(['begin']);return 'https://liff.line.me/recipient-bound-request';});
    this.setExport('receiveLoginTransfer',async()=>'pending');
   },{context});await m.link(()=>{});await m.evaluate();return m;
  }});
  const provider=script.runInContext(context);
  for(const method of ['login','loginLiff']){
   const popup=provider.reserveTransferWindow();assert.equal(popup.opener,null);
   const result=await provider[method]({authWindow:popup});assert.equal(result.transfer,true);
  }
  assert.equal(calls.filter(c=>c[0]==='begin').length,2);
  assert.equal(calls.filter(c=>c[0]==='navigate').length,2);
  await provider.login();
  assert.equal(calls.filter(c=>c[0]==='navigate').length,3);
 }
});
test('LIFF endpoint cannot import SIP business app; ordinary PWA startup can',async()=>{
 for(const [search,expected] of [['?sip_liff=1','line-confirmation'],['?sip_liff=1&liff.state=%3F sip_transfer%3D123','line-confirmation'],['','app.js']]){
  const loaded=[],context=vm.createContext({URLSearchParams,location:{search}});
  const script=new vm.Script(`(async()=>{${read('js/login-entry.js')}})()`,{importModuleDynamically:async name=>{
   loaded.push(name);const m=new vm.SyntheticModule([],function(){},{context});await m.link(()=>{});await m.evaluate();return m;
  }});
  await script.runInContext(context);assert.equal(loaded.length,1);assert.ok(loaded[0].includes(expected));
 }
});
