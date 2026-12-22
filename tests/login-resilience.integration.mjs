import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.SIP_TEST_PGLITE||'@electric-sql/pglite');
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const extra='supabase/changes/login_transfer_resilience_1_3_450.sql';
async function setup(){
 const db=new PGlite();
 await db.exec('create schema private;create role anon;create role authenticated;');
 await db.exec(read('supabase/changes/login_transfer.sql'));
 if(fs.existsSync(new URL('../'+extra,import.meta.url)))await db.exec(read(extra));
 const rpc=async(action,id,reader=null,writer=null,key=null,payload=null)=>(await db.query('select public.factory_login_transfer($1,$2,$3,$4,$5,$6) as r',[action,id,reader,writer,key,payload])).rows[0].r;
 const c=vm.createContext({crypto:webcrypto,Uint8Array,TextEncoder,TextDecoder,btoa,atob});
 const crypt=vm.runInContext(`(()=>{${read('js/login-transfer-crypto.js').replace(/export /g,'')};return {recipient,secret,digest,seal,unseal};})()`,c);
 const records=new Map(),owner=new Map();let loseResponse=false,exchange503=true,exchanges=0,terminalError=null,failAck=false;
 const context=vm.createContext({crypto:webcrypto,...crypt,URL,Date,AbortSignal,
  sessionStorage:{getItem:k=>owner.get(k),setItem:(k,v)=>owner.set(k,v),removeItem:k=>owner.delete(k)},
  readDraftRecord:async k=>records.get(k),writeDraftRecord:async(k,v)=>v===undefined?records.delete(k):records.set(k,v),
  SUPABASE_URL:'https://example.invalid',SUPABASE_PUBLISHABLE_KEY:'public',LINE_LIFF_ID:'2012093356-pVXpdyah',LINE_LIFF_SUPABASE_PROVIDER:'custom:factory-pwa-line-liff',
  fetch:async(url,options)=>{const b=JSON.parse(options.body);if(failAck&&b.p_action==='ack')throw new TypeError('ack offline');const result=await rpc(b.p_action,b.p_id,b.p_reader,b.p_writer,b.p_key,b.p_payload);
   if(loseResponse&&b.p_action.startsWith('receive')){loseResponse=false;throw new TypeError('simulated response lost');}
   return {ok:true,json:async()=>result};}
 });
 const api=vm.runInContext(`(()=>{${read('js/login-transfer.js').replace(/^import .*;\r?\n/gm,'').replace(/export /g,'')};return {beginLoginTransfer,receiveLoginTransfer,sendLoginTransfer,cancelLoginTransfer};})()`,context);
 const client={auth:{signInWithIdToken:async()=>{exchanges++;return terminalError?{error:terminalError}:exchange503?{error:{name:'AuthRetryableFetchError',status:503}}:{data:{session:{access_token:'verified-session'}}};}}};
 return {db,rpc,crypt,api,client,records,owner,setLost:()=>{loseResponse=true;},allowExchange:()=>{exchange503=false;},rejectExchange:()=>{terminalError={name:'AuthApiError',status:400};},failAck:()=>{failAck=true;},get exchanges(){return exchanges;}};
}
async function send(h){const link=new URL(await h.api.beginLoginTransfer());await h.api.sendLoginTransfer(link.searchParams.get('sip_transfer'),link.searchParams.get('sip_writer'),'header.synthetic.signature');return link;}

test('503 during OIDC preserves only encrypted result and retries without confirming LINE again',async()=>{
 const h=await setup();try{
  await send(h);await assert.rejects(h.api.receiveLoginTransfer(h.client),e=>e.status===503);
  assert.equal(h.records.size,1);assert.ok(!JSON.stringify([...h.records.values()]).includes('header.synthetic.signature'));
  h.allowExchange();assert.equal(await h.api.receiveLoginTransfer(h.client),true);
  assert.equal(h.exchanges,2);assert.equal(h.records.size,0);
  assert.equal((await h.db.query('select count(*)::int n from private.factory_login_transfers')).rows[0].n,0);
 }finally{await h.db.close();}
});

test('lost relay response can be received again until owner acknowledges; logout cancels local recovery',async()=>{
 const h=await setup();try{
  await send(h);h.setLost();await assert.rejects(h.api.receiveLoginTransfer(h.client),TypeError);
  h.allowExchange();assert.equal(await h.api.receiveLoginTransfer(h.client),true);
  assert.equal(await h.api.receiveLoginTransfer(h.client),false);
  await send(h);await h.api.cancelLoginTransfer();assert.equal(await h.api.receiveLoginTransfer(h.client),false);
 }finally{await h.db.close();}
});

test('retryable receive requires reader, acknowledgements remove replay, old receive stays one-shot',async()=>{
 const h=await setup();try{
  const link=await send(h),id=link.searchParams.get('sip_transfer'),record=[...h.records.values()][0];
  assert.equal(JSON.stringify(await h.rpc('receive_retryable',id,'0'.repeat(64))),'{}');
  const a=await h.rpc('receive_retryable',id,record.reader),b=await h.rpc('receive_retryable',id,record.reader);
  assert.deepEqual(a,b);assert.ok(a.payload);
  assert.equal(JSON.stringify(await h.rpc('ack',id,'0'.repeat(64))),'{}');
  assert.ok((await h.rpc('ack',id,record.reader)).acknowledged);
  assert.equal(JSON.stringify(await h.rpc('receive_retryable',id,record.reader)),'{}');
  const next=await send(h),r=[...h.records.values()][0];
  assert.ok((await h.rpc('receive',next.searchParams.get('sip_transfer'),r.reader)).payload);
  assert.equal(JSON.stringify(await h.rpc('receive',next.searchParams.get('sip_transfer'),r.reader)),'{}');
 }finally{await h.db.close();}
});

test('one network is limited to 60 starts in five minutes without blocking another network',async()=>{
 const h=await setup();try{
  const key={kty:'RSA',e:'AQAB',n:'a'.repeat(512)},reader='b'.repeat(64),writer='c'.repeat(64);
  await h.db.query("select set_config('request.headers',$1,false)",[JSON.stringify({'x-forwarded-for':'192.0.2.10'})]);
  for(let i=0;i<60;i++)await h.rpc('create',webcrypto.randomUUID(),reader,writer,key);
  await assert.rejects(h.rpc('create',webcrypto.randomUUID(),reader,writer,key),e=>e.code==='PT429');
  await h.db.query("select set_config('request.headers',$1,false)",[JSON.stringify({'x-forwarded-for':'192.0.2.11'})]);
  assert.ok((await h.rpc('create',webcrypto.randomUUID(),reader,writer,key)).expires);
  await h.db.exec("update private.factory_login_start_limits set created_at=clock_timestamp()-interval '6 minutes'");
  await h.db.query("select set_config('request.headers',$1,false)",[JSON.stringify({'x-forwarded-for':'192.0.2.10'})]);
  assert.ok((await h.rpc('create',webcrypto.randomUUID(),reader,writer,key)).expires);
  assert.equal((await h.db.query("select has_table_privilege('anon','private.factory_login_start_limits','SELECT') as ok")).rows[0].ok,false);
 }finally{await h.db.close();}
});

test('expired local recovery or invalid OIDC response cannot restore a session',async()=>{
 const h=await setup();try{
  await send(h);h.rejectExchange();await assert.rejects(h.api.receiveLoginTransfer(h.client),e=>e.status===400);
  assert.equal(h.records.size,0);assert.equal(await h.api.receiveLoginTransfer(h.client),false);
  await send(h);const request=[...h.records.values()][0];request.expires=Date.now()-1;
  await assert.rejects(h.api.receiveLoginTransfer(h.client));assert.equal(h.records.size,0);
 }finally{await h.db.close();}
});

test('acknowledgement failure after verified OIDC does not restore a reusable local login',async()=>{
 const h=await setup();try{
  await send(h);h.allowExchange();h.failAck();
  assert.equal(await h.api.receiveLoginTransfer(h.client),true);assert.equal(h.records.size,0);
  assert.equal(await h.api.receiveLoginTransfer(h.client),false);assert.equal(h.exchanges,1);
 }finally{await h.db.close();}
});

test('cached ciphertext remains bound to initiating document after temporary failure',async()=>{
 const h=await setup();try{
  await send(h);await assert.rejects(h.api.receiveLoginTransfer(h.client));
  const owner=[...h.owner.entries()][0];h.owner.clear();h.allowExchange();
  assert.equal(await h.api.receiveLoginTransfer(h.client),false);assert.equal(h.exchanges,1);
  h.owner.set(...owner);assert.equal(await h.api.receiveLoginTransfer(h.client),true);
 }finally{await h.db.close();}
});

test('rollback restores old one-shot contract while keeping pending transfers intact',async()=>{
 const h=await setup();try{
  const link=await send(h),record=[...h.records.values()][0];
  await h.db.exec(read('supabase/rollbacks/login_transfer_resilience_1_3_450.sql'));
  assert.equal(JSON.stringify(await h.rpc('receive_retryable',link.searchParams.get('sip_transfer'),record.reader)),'{}');
  assert.ok((await h.rpc('receive',link.searchParams.get('sip_transfer'),record.reader)).payload);
  assert.equal((await h.db.query("select to_regclass('private.factory_login_start_limits') as t")).rows[0].t,null);
 }finally{await h.db.close();}
});
