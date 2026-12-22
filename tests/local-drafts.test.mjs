import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'..');
const source=fs.readFileSync(path.join(root,'js/local-drafts.js'),'utf8').replace(/^import[^\n]+\n/gm,'').replace(/export /g,'');
function harness(){
 const records=new Map(),locks=new Map();let active=true,now=Date.UTC(2026,11,3);
 class Clock extends Date {static now(){return now;}}
 const scope=vm.createContext({crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,Date:Clock,
  readDraftRecord:async key=>records.get(key),writeDraftRecord:async(key,value)=>{if(value===undefined)records.delete(key);else records.set(key,structuredClone(value));},
  navigator:{locks:{request(name,action){const previous=locks.get(name)||Promise.resolve();const next=previous.catch(()=>{}).then(action);locks.set(name,next);return next;}}}});
 const factory=vm.runInContext('(function(){'+source+';return createLocalDraftStore;})()',scope);
 return {records,store:(owner='employee-1',kind='calendar')=>factory(owner,kind,()=>active),logout:()=>{active=false;},advance:days=>{now+=days*86400000;}};
}
test('draft survives a new store instance and persists encrypted data with a non-extractable key',async()=>{
 const h=harness(),data={entries:[{date:'2026-12-03',group:'สกรีน',status:'หยุด'}]};await h.store().save(data);
 assert.deepEqual(JSON.parse(JSON.stringify((await h.store().load()).data)),data);
 const row=[...h.records.values()][0];assert.equal(row.key.extractable,false);assert.ok(row.ciphertext instanceof ArrayBuffer);assert.equal(row.data,undefined);
});
test('another account cannot load a draft and a copied record cannot decrypt under a different owner',async()=>{
 const h=harness();await h.store().save({note:'private business draft'});assert.equal(await h.store('employee-2').load(),null);
 h.records.set('employee-2:calendar',h.records.get('employee-1:calendar'));
 assert.equal(await h.store('employee-2').load(),null);assert.ok(await h.store().load());
});
test('clear affects only the selected account and workflow',async()=>{
 const h=harness();await h.store().save({count:1});await h.store('employee-2').save({count:2});await h.store('employee-1','production-entry').save({quantity:'3'});
 await h.store().clear();assert.equal(await h.store().load(),null);assert.equal((await h.store('employee-2').load()).data.count,2);
 assert.equal((await h.store('employee-1','production-entry').load()).data.quantity,'3');
});
test('drafts expire after seven days and are removed instead of restored',async()=>{
 const h=harness();await h.store().save({count:1});h.advance(8);assert.equal(await h.store().load(),null);assert.equal(h.records.size,0);
});
test('logout blocks queued writes and reads from the previous account context',async()=>{
 const h=harness(),store=h.store();const pending=store.save({count:1});h.logout();await assert.rejects(pending,/บัญชีเปลี่ยน/);
 await assert.rejects(store.load(),/บัญชีเปลี่ยน/);assert.equal(h.records.size,0);
});
test('save and clear serialize so delayed encryption cannot resurrect a cleared draft',async()=>{
 const h=harness(),store=h.store();await Promise.all([store.save({count:1}),store.clear()]);assert.equal(await store.load(),null);
});
test('oversized drafts are rejected without persisting data',async()=>{
 const h=harness();await assert.rejects(h.store().save({note:'x'.repeat(65000)}),/มากเกินไป/);assert.equal(h.records.size,0);
});
test('size limit counts UTF-8 bytes, including Thai content',async()=>{
 const h=harness();await assert.rejects(h.store().save({note:'ก'.repeat(25000)}),/มากเกินไป/);assert.equal(h.records.size,0);
});
