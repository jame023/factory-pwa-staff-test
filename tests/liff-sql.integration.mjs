import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.SIP_TEST_PGLITE||'@electric-sql/pglite');
const source=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const user='11111111-1111-4111-8111-111111111111',employee='22222222-2222-4222-8222-222222222222',session='33333333-3333-4333-8333-333333333333';
const line='U'+'a'.repeat(32),other='U'+'b'.repeat(32);
async function setup(){
 const db=new PGlite();
 await db.exec(`create schema auth;create schema private;
 create table auth.identities(user_id uuid,provider text,provider_id text,identity_data jsonb);
 create table auth.sessions(id uuid,user_id uuid,not_after timestamptz);
 create table public.employees(id uuid,employee_name text,line_user_id text,active boolean,main_group text,employee_code text);
 create table public.employee_groups(employee_id uuid,group_name text,active boolean);
 create table public.registration_requests(id uuid,status text,line_user_id text,employee_code text,employee_name text,requested_groups jsonb,requested_main_group text);
 create table public.audit_logs(table_name text,record_id uuid,action text,new_value jsonb);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select current_setting('test.jwt',true)::jsonb$$;
 create function private.registration_admin() returns uuid language sql as $$select auth.uid()$$;`);
 await db.exec(source('supabase/changes/liff_native_oidc.sql'));
 await db.query("select set_config('test.uid',$1,false),set_config('test.jwt',$2,false)",[user,JSON.stringify({exp:Math.floor(Date.now()/1000)+3600,session_id:session,app_metadata:{employee_id:employee,role:'employee'}})]);
 await db.query('insert into auth.sessions values($1,$2,null)',[session,user]);
 await db.query("insert into public.employees values($1,'Worker',$2,true,'ผลิต',null)",[employee,line]);
 await db.query("insert into public.employee_groups values($1,'ผลิต',true)",[employee]);
 return db;
}
async function identity(db,provider='custom:factory-pwa-line-liff',subject=line,dataSubject=subject){
 await db.query('insert into auth.identities values($1,$2,$3,$4)',[user,provider,subject,JSON.stringify({sub:dataSubject,name:'LINE Worker'})]);
}
const state=async db=>(await db.query('select private.factory_session_state() as value')).rows[0].value;
const hook=async db=>(await db.query('select private.factory_line_access_token_hook($1) as value',[JSON.stringify({user_id:user,claims:{app_metadata:{}}})])).rows[0].value;
test('real SQL accepts both SIP providers with the same employee permissions',async()=>{
 const db=await setup();try{for(const provider of ['custom:factory-pwa-line','custom:factory-pwa-line-liff']){
  await db.exec('truncate auth.identities');await identity(db,provider);
  assert.equal((await state(db)).authorized,true);assert.equal((await hook(db)).claims.app_metadata.employee_id,employee);
  const result=(await db.query('select private.registration_identity() as value')).rows[0].value;assert.equal(result.line_user_id,line);
 }}finally{await db.close();}
});
test('real SQL rejects conflicting, malformed and unknown identities',async()=>{
 const db=await setup();try{
  await identity(db);await identity(db,'custom:factory-pwa-line',other);
  assert.equal((await state(db)).reason,'invalid_identity');assert.ok((await hook(db)).error);
  await db.exec('truncate auth.identities');await identity(db,'custom:factory-pwa-line-liff',line,other);
  assert.equal((await state(db)).authorized,false);
  await db.exec('truncate auth.identities');await identity(db,'custom:untrusted');assert.equal((await state(db)).authorized,false);
 }finally{await db.close();}
});
test('real SQL blocks inactive, duplicate employees and changed roles/groups',async()=>{
 const db=await setup();try{
  await identity(db);await db.exec('update public.employees set active=false');assert.equal((await state(db)).reason,'inactive');assert.ok((await hook(db)).error);
  await db.exec('update public.employees set active=true');await db.query('insert into public.employees select $1,employee_name,line_user_id,active,main_group,null from public.employees',[session]);
  assert.equal((await state(db)).reason,'data_conflict');assert.ok((await hook(db)).error);
  await db.query('delete from public.employees where id=$1',[session]);await db.exec("insert into public.employee_groups select employee_id,'Admin',true from public.employee_groups");
  assert.equal((await state(db)).reason,'permissions_changed');assert.equal((await hook(db)).claims.app_metadata.role,'admin');
 }finally{await db.close();}
});
test('real SQL missing employee stays an applicant and expired/revoked sessions fail',async()=>{
 const db=await setup();try{
  await identity(db);await db.exec('delete from public.employees');assert.equal((await state(db)).reason,'not_found');assert.equal((await hook(db)).claims.app_metadata.role,'applicant');
  await db.exec('delete from auth.sessions');assert.equal((await state(db)).reason,'session_expired');
 }finally{await db.close();}
});
test('rollback restores legacy functions and removes the helper',async()=>{
 const db=await setup();try{
  await db.exec(source('supabase/rollbacks/liff_native_oidc.sql'));await identity(db);assert.equal((await state(db)).reason,'invalid_identity');
  await db.exec('truncate auth.identities');await identity(db,'custom:factory-pwa-line');assert.equal((await state(db)).authorized,true);
 }finally{await db.close();}
});
