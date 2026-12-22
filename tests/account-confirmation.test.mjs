import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const source=fs.readFileSync(new URL('../js/account-confirmation-state.js',import.meta.url),'utf8').replace(/\bexport\s+(?=function)/g,'');
function state(records=new Map(),pathname='/factory-pwa/',storageFailure=false){
 const context=vm.createContext({Date,location:{pathname},localStorage:{getItem:key=>{if(storageFailure)throw new Error('blocked');return records.get(key)||null;},setItem:(key,value)=>{if(storageFailure)throw new Error('blocked');records.set(key,value);},removeItem:key=>{if(storageFailure)throw new Error('blocked');records.delete(key);}}});
 vm.runInContext(source,context);return {has:context.hasAccountConfirmation,remember:context.rememberAccountConfirmation,clear:context.clearAccountConfirmation,records};
}
const account=(extra={})=>({provider:'supabase-line',authenticated:true,active:true,lineAccount:{id:'auth-1'},employee_id:'employee-1',session_id:'session-1',session_expiry:new Date(Date.now()+3600000).toISOString(),...extra});
test('confirmation survives a new document and token renewal without persisting credentials',()=>{
 const records=new Map(),first=state(records),value=account({access_token:'SECRET_ACCESS',refresh_token:'SECRET_REFRESH'});
 first.remember(value);assert.equal(state(records).has(account({issued_at:Date.now(),session_expiry:new Date(Date.now()+7200000).toISOString()})),true);
 const saved=JSON.stringify([...records]);assert.ok(!saved.includes('SECRET_ACCESS'));assert.ok(!saved.includes('SECRET_REFRESH'));
});
test('confirmation is isolated by LINE account, employee mapping, Auth session and application path',()=>{
 const h=state();h.remember(account());
 for(const extra of [{lineAccount:{id:'auth-2'}},{employee_id:'employee-2'},{session_id:'session-2'}])assert.equal(h.has(account(extra)),false);
 assert.equal(state(h.records,'/another-app/').has(account()),false);assert.equal(state(h.records,'/factory-pwa/index.html').has(account()),true);
});
test('missing, expired, inactive, applicant and signed-out contexts never restore confirmation',()=>{
 const h=state();h.remember(account());
 for(const extra of [{session_id:null},{lineAccount:null},{active:false},{authenticated:false,applicant:true},{session_expiry:'invalid'},{session_expiry:new Date(0).toISOString()}])assert.equal(h.has(account(extra)),false);
 h.records.set('factory-pwa-session-signed-out','1');assert.equal(h.has(account()),false);h.clear();h.remember(account());
 assert.equal([...h.records.keys()].filter(key=>key.startsWith('factory-pwa-account-confirmed')).length,0);
});
test('unavailable or corrupted storage falls back to confirmation and never breaks sign-out',()=>{
 const h=state(new Map(),'/factory-pwa/',true);assert.doesNotThrow(()=>h.remember(account()));assert.equal(h.has(account()),false);assert.doesNotThrow(()=>h.clear());
 const bad=state(new Map([['factory-pwa-account-confirmed-v1:/factory-pwa/','invalid']]));assert.equal(bad.has(account()),false);
});
