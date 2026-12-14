import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.SIP_TEST_PGLITE||'@electric-sql/pglite');
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ctx=vm.createContext({crypto:webcrypto,Uint8Array,TextEncoder,TextDecoder,btoa,atob});
const crypt=vm.runInContext(`(()=>{${read('js/login-transfer-crypto.js').replace(/export /g,'')};return {recipient,secret,digest,seal,unseal};})()`,ctx);
async function setup(){
 const db=new PGlite();
 await db.exec('create schema private;create role anon;create role authenticated;');
 await db.exec(read('supabase/changes/login_transfer.sql'));
 await db.exec(read('supabase/changes/login_transfer_resilience_1_3_450.sql'));
 const rpc=async(action,id,reader=null,writer=null,key=null,payload=null)=>(await db.query('select public.factory_login_transfer($1,$2,$3,$4,$5,$6) as result',[action,id,reader,writer,key,payload])).rows[0].result;
 return {db,rpc};
}
test('ciphertext is bound to original SIP key and request, rejects alteration',async()=>{
 const a=await crypt.recipient(),b=await crypt.recipient();
 const payload=await crypt.seal('eyJhbGciOiJFUzI1NiJ9.c3Vi.signature',a.publicKey,'request-a');
 assert.equal(await crypt.unseal(payload,a.key,'request-a'),'eyJhbGciOiJFUzI1NiJ9.c3Vi.signature');
 assert.equal(a.key.extractable,false);
 await assert.rejects(webcrypto.subtle.exportKey('jwk',a.key));
 await assert.rejects(crypt.unseal(payload,b.key,'request-a'));
 await assert.rejects(crypt.unseal(payload,a.key,'request-b'));
 await assert.rejects(crypt.unseal({...payload,body:payload.body.slice(0,-4)+'AAAA'},a.key,'request-a'));
});
test('relay transfers only ciphertext once; neither writer nor guessed reader can redeem',async()=>{
 const {db,rpc}=await setup();try{
 const id=webcrypto.randomUUID(),reader=crypt.secret(),writer=crypt.secret(),keys=await crypt.recipient();
 const created=await rpc('create',id,await crypt.digest(reader),await crypt.digest(writer),keys.publicKey);
 assert.ok(Date.parse(created.expires)>Date.now());
 assert.equal((await rpc('receive',id,reader)).pending,true);
 assert.equal(JSON.stringify(await rpc('describe',id,null,'0'.repeat(64))),'{}');
 const descriptor=await rpc('describe',id,null,writer);
 const payload=await crypt.seal('header.claims.signature',descriptor.key,id);
 assert.equal((await rpc('send',id,null,writer,null,payload)).sent,true);
 assert.equal(JSON.stringify(await rpc('send',id,null,writer,null,payload)),'{}');
 assert.equal(JSON.stringify(await rpc('receive',id,writer)),'{}');
 assert.equal(JSON.stringify(await rpc('receive',id,'0'.repeat(64))),'{}');
 const got=await rpc('receive',id,reader);
 assert.equal(await crypt.unseal(got.payload,keys.key,id),'header.claims.signature');
 assert.equal(JSON.stringify(await rpc('receive',id,reader)),'{}');
 assert.equal((await db.query('select count(*)::int as n from private.factory_login_transfers')).rows[0].n,0);
 }finally{await db.close();}
});
test('expired requests reject send and receive; direct table access revoked; rollback works',async()=>{
 const {db,rpc}=await setup();try{
 const id=webcrypto.randomUUID(),reader=crypt.secret(),writer=crypt.secret(),keys=await crypt.recipient();
 await rpc('create',id,await crypt.digest(reader),await crypt.digest(writer),keys.publicKey);
 await db.exec("update private.factory_login_transfers set expires=clock_timestamp()-interval '1 second'");
 assert.equal(JSON.stringify(await rpc('receive',id,reader)),'{}');
 assert.equal(JSON.stringify(await rpc('describe',id,null,writer)),'{}');
 const acl=(await db.query("select has_table_privilege('anon','private.factory_login_transfers','select') as allowed")).rows[0];
 assert.equal(acl.allowed,false);
 await db.exec(read('supabase/rollbacks/login_transfer.sql'));
 assert.equal((await db.query("select to_regclass('private.factory_login_transfers') as t")).rows[0].t,null);
 }finally{await db.close();}
});
test('malformed keys and excessive ciphertext are rejected',async()=>{
 const {db,rpc}=await setup();try{
 const id=webcrypto.randomUUID(),reader=crypt.secret(),writer=crypt.secret(),keys=await crypt.recipient();
 await assert.rejects(rpc('create',id,await crypt.digest(reader),await crypt.digest(writer),{}));
 await rpc('create',id,await crypt.digest(reader),await crypt.digest(writer),keys.publicKey);
 assert.equal(JSON.stringify(await rpc('send',id,null,writer,null,{v:1,body:'a'.repeat(18001)})),'{}');
 }finally{await db.close();}
});
test('separate LINE and PWA storage: original app receives token, cancellation and newer attempts isolate old results',async()=>{
 const {db,rpc}=await setup();try{
 function browser(records=new Map()){
  const session=new Map();
  let unavailable=false;
  const context=vm.createContext({crypto:webcrypto,...crypt,URL,Date,AbortSignal,
   sessionStorage:{getItem:k=>session.get(k),setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)},
   SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public',LINE_LIFF_ID:'2012093356-pVXpdyah',LINE_LIFF_SUPABASE_PROVIDER:'custom:factory-pwa-line-liff',
   readDraftRecord:async k=>records.get(k),writeDraftRecord:async(k,v)=>v===undefined?records.delete(k):records.set(k,v),
   fetch:async(url,options)=>{
    if(unavailable)return {ok:false,status:503};
    const b=JSON.parse(options.body);
    return {ok:true,json:()=>rpc(b.p_action,b.p_id,b.p_reader,b.p_writer,b.p_key,b.p_payload)};
   }});
  const code=read('js/login-transfer.js').replace(/^import .*;\r?\n/gm,'').replace(/export /g,'');
  const api=vm.runInContext(`(()=>{${code};return {beginLoginTransfer,receiveLoginTransfer,sendLoginTransfer,cancelLoginTransfer};})()`,context);
  api.setUnavailable=value=>{unavailable=value;};return api;
 }
 const shared=new Map(),app=browser(shared),otherTab=browser(shared),line=browser(),calls=[];
 const client={auth:{signInWithIdToken:async p=>{calls.push(p);return {data:{session:{access_token:'verified-session'}}};}}};
 const link=new URL(await app.beginLoginTransfer());
 assert.equal(link.searchParams.has('reader'),false);
 assert.equal(await line.receiveLoginTransfer(client),false);
 assert.equal(await app.receiveLoginTransfer(client),'pending');
 app.setUnavailable(true);
 await assert.rejects(app.receiveLoginTransfer(client),error=>error.status===503);
 app.setUnavailable(false);
 assert.equal(await app.receiveLoginTransfer(client),'pending');
 await line.sendLoginTransfer(link.searchParams.get('sip_transfer'),link.searchParams.get('sip_writer'),'header.lineone.signature');
 assert.equal(await otherTab.receiveLoginTransfer(client),false);
 assert.equal(calls.length,0);
 assert.equal(await app.receiveLoginTransfer(client),true);
 assert.equal(calls[0].token,'header.lineone.signature');
 assert.equal(calls[0].provider,'custom:factory-pwa-line-liff');
 assert.equal(await app.receiveLoginTransfer(client),false);
 const old=new URL(await app.beginLoginTransfer());
 await app.beginLoginTransfer();
 await line.sendLoginTransfer(old.searchParams.get('sip_transfer'),old.searchParams.get('sip_writer'),'header.stale.signature');
 assert.equal(await app.receiveLoginTransfer(client),'pending');
 assert.equal(calls.length,1);
 await app.cancelLoginTransfer();
 assert.equal(await app.receiveLoginTransfer(client),false);
 }finally{await db.close();}
});
