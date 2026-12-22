import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.SIP_TEST_PGLITE||'@electric-sql/pglite');
const {pgcrypto}=require(process.env.SIP_TEST_PGCRYPTO||'@electric-sql/pglite/contrib/pgcrypto');
const source=fs.readFileSync(new URL('../supabase/changes/dashboard_pin_1_3_451.sql',import.meta.url),'utf8');
const rollback=fs.readFileSync(new URL('../supabase/rollbacks/dashboard_pin_1_3_451.sql',import.meta.url),'utf8');
async function setup(){
 const db=new PGlite({extensions:{pgcrypto}});
 await db.exec(`create schema auth;create schema private;create schema extensions;
 create extension pgcrypto schema extensions;
 create role anon;create role authenticated;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function public.is_admin() returns boolean language sql as $$select current_setting('test.role',true)='admin' and auth.uid() is not null$$;
 `);
 await db.exec(source);return db;
}
const actor='11111111-1111-4111-8111-111111111111';
async function admin(db,action,pin=null,id=null,name=null){return (await db.query('select public.factory_dashboard_admin($1,$2,$3,$4) as result',[action,pin,id,name])).rows[0].result;}
async function login(db,pin,name='TV'){return (await db.query('select public.factory_dashboard_pin_login($1,$2) as result',[pin,name])).rows[0].result;}
async function status(db,token){return (await db.query('select public.factory_dashboard_pin_status($1) as result',[token])).rows[0].result;}
async function authenticated(db,role){await db.query("select set_config('test.uid',$1,false),set_config('test.role',$2,false)",[actor,role]);}
test('PIN disabled by default, Admin-only changes, verifiers and credentials not plaintext, rotate/revoke/logout',async()=>{
 const db=await setup();try{
  assert.equal((await login(db,'123456')).ok,false);
  await authenticated(db,'executive');assert.equal((await admin(db,'set_pin','123456')).ok,false);
  await authenticated(db,'admin');assert.equal((await admin(db,'set_pin','123456')).ok,true);
  assert.equal((await admin(db,'enable')).ok,true);
  const a=await login(db,'123456','TV A');const b=await login(db,'123456','TV B');
  assert.equal(a.ok,true);assert.equal(b.ok,true);assert.notEqual(a.token,b.token);
  assert.equal((await status(db,a.token)).ok,true);
  const raw=(await db.query('select pin_verifier from private.factory_dashboard_config')).rows[0].pin_verifier;
  assert.notEqual(raw,'123456');
  const list=await admin(db,'list');assert.equal(list.devices.length,2);assert.ok(!JSON.stringify(list).includes(a.token));assert.ok(!JSON.stringify(list).includes(raw));
  assert.equal((await admin(db,'revoke',null,a.device_id)).ok,true);
  assert.equal((await status(db,a.token)).ok,false);assert.equal((await status(db,b.token)).ok,true);
  assert.equal((await admin(db,'set_pin','654321')).ok,true);assert.equal((await status(db,b.token)).ok,false);
  assert.equal((await login(db,'123456')).ok,false);
  const c=await login(db,'654321');assert.equal(c.ok,true);
  assert.equal((await db.query('select public.factory_dashboard_pin_logout($1) as result',[c.token])).rows[0].result.ok,true);
  assert.equal((await status(db,c.token)).ok,false);
  const d=await login(db,'654321');assert.equal(d.ok,true);
  await db.query("update private.factory_dashboard_devices set created_at=clock_timestamp()-interval '31 days' where id=$1",[d.device_id]);
  assert.equal((await status(db,d.token)).ok,false);
  assert.equal((await admin(db,'list')).devices.length,0);

  await admin(db,'disable');assert.equal((await status(db,d.token)).ok,false);
 }finally{await db.close();}
});
test('failed PIN limits persist; wrong caller cannot inspect private settings; rollback removes only new objects',async()=>{
 const db=await setup();try{
  await authenticated(db,'admin');await admin(db,'set_pin','123456');await admin(db,'enable');
  for(let i=0;i<5;i++)assert.equal((await login(db,'000000')).ok,false);
  assert.equal((await login(db,'123456')).code,'RATE_LIMITED');
  const acl=(await db.query("select has_table_privilege('anon','private.factory_dashboard_config','select') a, has_function_privilege('anon','public.factory_dashboard_admin(text,text,uuid,text)','execute') b,has_function_privilege('anon','private.factory_dashboard_session(text)','execute') c")).rows[0];
  assert.deepEqual(acl,{a:false,b:false,c:false});
  await db.exec('create table public.sip_preserve(id int)');
  await db.exec(rollback);
  assert.equal((await db.query("select to_regclass('private.factory_dashboard_config') as config,to_regclass('public.sip_preserve') as original")).rows[0].config,null);
  assert.ok((await db.query("select to_regclass('public.sip_preserve') as original")).rows[0].original);
 }finally{await db.close();}
});
