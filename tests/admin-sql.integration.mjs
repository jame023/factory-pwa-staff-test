import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.SIP_TEST_PGLITE||'@electric-sql/pglite');
const ACTOR='11111111-1111-4111-8111-111111111111',OWNER='22222222-2222-4222-8222-222222222222';
const OLD='33333333-3333-4333-8333-333333333333',OTHER='44444444-4444-4444-8444-444444444444',ACTIVE='55555555-5555-4555-8555-555555555555';
const RECORD='66666666-6666-4666-8666-666666666666',STAMP='2026-12-01T01:00:00Z';
const source=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
async function session(db,role='admin'){
 await db.query("select set_config('test.auth_uid',$1,false),set_config('test.claims',$2,false)",[ACTOR,JSON.stringify({app_metadata:{role,employee_id:ACTOR}})]);
}
async function setup(installMachine=true){
 const db=new PGlite();await db.exec(source('tests/fixtures/admin-sql.sql'));await session(db);
 await db.query('insert into public.employees(id,employee_name,main_group) values ($1,$2,$3),($4,$5,$6)',[ACTOR,'Admin','Admin',OWNER,'Worker','ผลิต']);
 await db.query('insert into public.employee_groups(employee_id,group_name) values ($1,$2),($3,$4)',[ACTOR,'Admin',OWNER,'ผลิต']);
 await db.query('insert into public.machines(id,machine_name,machine_code,work_group,active) values ($1,$2,$3,$4,false),($5,$6,$7,$4,false),($8,$9,$10,$4,true)',[OLD,'Renamed old machine','NEW-CODE','ผลิต',OTHER,'Another inactive machine','OTHER',ACTIVE,'Active machine','ACTIVE']);
 await db.query("insert into public.factory_records(id,category,owner_id,group_name,payload,created_by,updated_at) values ($1,'production',$2,'ผลิต',$3,$2,$4)",[RECORD,OWNER,JSON.stringify({machineId:OLD,machine:'Historical name',machineCode:'HIST',date:'2026-12-01',quantity:10,defective:1,note:'before'}),STAMP]);
 if(installMachine)await db.exec(source('supabase/changes/retain_original_inactive_machine.sql'));
 return db;
}
async function save(db,{id=RECORD,machineId=OLD,owner=OWNER,expected=STAMP,request='77777777-7777-4777-8777-777777777777'}={}){
 return (await db.query('select public.factory_admin_record_save($1,$2,$3,$4,$5,$6,$7,$8) as result',['production',id,owner,'ผลิต',id?expected:null,request,JSON.stringify({machineId,date:'2026-12-01',quantity:10,defective:1,note:'corrected'}),'Correct historical note'])).rows[0].result;
}
test('historical correction retains inactive machine snapshot, owner and creator and records the acting admin',async()=>{
 const db=await setup();try{
  const result=await save(db);assert.equal(result.owner_id,OWNER);assert.equal(result.audit_verified,true);
  const row=(await db.query('select * from public.factory_records where id=$1',[RECORD])).rows[0];
  assert.equal(row.payload.machineId,OLD);assert.equal(row.payload.machine,'Historical name');assert.equal(row.payload.machineCode,'HIST');assert.equal(row.payload.note,'corrected');
  assert.equal(row.owner_id,OWNER);assert.equal(row.created_by,OWNER);assert.equal(row.updated_by,ACTOR);
  const audit=(await db.query("select * from public.audit_logs where record_id=$1 and action='UPDATE'",[RECORD])).rows;
  assert.equal(audit.length,1);assert.equal(audit[0].actor_employee_id,ACTOR);
  assert.deepEqual(await save(db),result,'a retry returns the original committed receipt');
 }finally{await db.close();}
});
async function attendanceSetup(){
 const db=await setup(false);await db.exec(source('supabase/changes/admin_attendance_owner.sql'));return db;
}
async function attendanceSave(db,{id=null,owner=OWNER,date='2026-12-01',checkIn='08:15',checkOut='17:00',expected=null,request='88888888-8888-4888-8888-888888888888',reason='Correct missing scan'}={}){
 return (await db.query('select public.factory_admin_attendance_save($1,$2,$3,$4,$5,$6,$7,$8) as result',[id,owner,date,checkIn,checkOut,expected,request,reason])).rows[0].result;
}

test('time corrections preserve existing absence leave and holiday classifications',async()=>{
 const db=await attendanceSetup();try{
  for(const [index,classification] of ['absent','leave','holiday'].entries()){
   const id=randomUUID(),date='2026-11-'+String(index+1).padStart(2,'0');
   const payload={employee:'Worker',date,checkIn:'08:30',checkOut:'17:00',workdayStatus:classification,absent:classification==='absent',leaveStatus:'Existing classification'};
   await db.query("insert into public.factory_records(id,category,owner_id,group_name,payload,created_by,updated_at) values ($1,'attendance',$2,'ผลิต',$3,$2,$4)",[id,OWNER,JSON.stringify(payload),STAMP]);
   await attendanceSave(db,{id,date,checkIn:'08:00',checkOut:'18:00',expected:STAMP,request:randomUUID()});
   const saved=(await db.query('select payload,created_by,updated_by from public.factory_records where id=$1',[id])).rows[0];
   assert.equal(saved.payload.workdayStatus,classification);assert.equal(saved.payload.absent,payload.absent);
   assert.equal(saved.payload.leaveStatus,payload.leaveStatus);assert.equal(saved.payload.checkIn,'08:00');assert.equal(saved.payload.overtimeMinutes,60);
   assert.equal(saved.created_by,OWNER);assert.equal(saved.updated_by,ACTOR);
  }
 }finally{await db.close();}
});
test('attendance RPC records chosen employee separately from acting Admin and retries only once',async()=>{
 const db=await attendanceSetup();try{
  const result=await attendanceSave(db);assert.equal(result.owner_id,OWNER);assert.equal(result.audit_verified,true);
  const row=(await db.query('select * from public.factory_records where id=$1',[result.id])).rows[0];
  assert.equal(row.owner_id,OWNER);assert.equal(row.created_by,ACTOR);assert.equal(row.updated_by,ACTOR);
  assert.equal(row.payload.employee,'Worker');assert.equal(row.payload.lateMinutes,15);assert.equal(row.payload.earlyLeaveMinutes,0);assert.equal(row.payload.overtimeMinutes,0);
  const retry=await attendanceSave(db);assert.equal(retry.id,result.id);assert.equal(retry.duplicate,true);
  assert.equal((await db.query("select count(*)::int as n from public.factory_records where category='attendance'")).rows[0].n,1);
  assert.equal((await db.query("select count(*)::int as n from public.audit_logs where record_id=$1",[result.id])).rows[0].n,1);
  await assert.rejects(attendanceSave(db,{checkIn:'08:30'}),/ADMIN_REQUEST_CONFLICT/);
 }finally{await db.close();}
});
test('attendance rejects new Admin or executive owners but keeps existing owners editable after directory changes',async()=>{
 const db=await attendanceSetup();try{
  await assert.rejects(attendanceSave(db,{id:null,owner:ACTOR,date:'2026-12-03',request:'aaaaaaaa-1111-4111-8111-111111111111'}),/EMPLOYEE_INVALID/);
  const adminWorkgroup='77777777-7777-4777-8777-777777777777';
  await db.query('insert into public.employees(id,employee_name,main_group,active) values ($1,$2,$3,true)',[adminWorkgroup,'Admin in work group','ผลิต']);
  await db.query('insert into public.employee_groups(employee_id,group_name) values ($1,$2),($1,$3)',[adminWorkgroup,'ผลิต','Admin']);
  await assert.rejects(attendanceSave(db,{id:null,owner:adminWorkgroup,date:'2026-12-03',request:'aaaaaaaa-5555-4555-8555-555555555555'}),/EMPLOYEE_INVALID/);
  const executive='99999999-9999-4999-8999-999999999999';
  await db.query('insert into public.employees(id,employee_name,main_group,active) values ($1,$2,$3,true)',[executive,'Executive in work group','ผลิต']);
  await db.query('insert into public.employee_groups(employee_id,group_name) values ($1,$2),($1,$3)',[executive,'ผลิต','ผู้บริหาร']);
  await assert.rejects(attendanceSave(db,{id:null,owner:executive,date:'2026-12-04',request:'aaaaaaaa-2222-4222-8222-222222222222'}),/EMPLOYEE_INVALID/);

  const legacyAlias='88888888-8888-4888-8888-888888888888';
  await db.query('insert into public.employees(id,employee_name,main_group,active) values ($1,$2,$3,true)',[legacyAlias,'Legacy alias group','ออฟฟิศ']);
  await db.query('insert into public.employee_groups(employee_id,group_name) values ($1,$2),($1,$3)',[legacyAlias,'ออฟฟิต','ออฟฟิศ']);
  await assert.doesNotReject(attendanceSave(db,{id:null,owner:legacyAlias,date:'2026-12-06',request:'aaaaaaaa-6666-4666-8666-666666666666'}));

  const legacyMain='aaaaaaaa-7777-4777-8777-777777777777';
  await db.query('insert into public.employees(id,employee_name,main_group,active) values ($1,$2,$3,true)',[legacyMain,'Legacy main group','ออฟฟิต']);
  await db.query('insert into public.employee_groups(employee_id,group_name) values ($1,$2)',[legacyMain,'ออฟฟิต']);
  await assert.doesNotReject(attendanceSave(db,{id:null,owner:legacyMain,date:'2026-12-07',request:'aaaaaaaa-7777-4777-8777-777777777778'}));

  const legacyMainCanonicalMembership='bbbbbbbb-7777-4777-8777-777777777777';
  await db.query('insert into public.employees(id,employee_name,main_group,active) values ($1,$2,$3,true)',[legacyMainCanonicalMembership,'Legacy main with canonical membership','ออฟฟิต']);
  await db.query('insert into public.employee_groups(employee_id,group_name) values ($1,$2)',[legacyMainCanonicalMembership,'ออฟฟิศ']);
  await assert.doesNotReject(attendanceSave(db,{id:null,owner:legacyMainCanonicalMembership,date:'2026-12-08',request:'bbbbbbbb-7777-4777-8777-777777777778'}));

  const created=await attendanceSave(db,{id:null,owner:OWNER,date:'2026-12-05',request:'aaaaaaaa-3333-4333-8333-333333333333'});
  await db.query("update public.employees set active=false,main_group='Admin' where id=$1",[OWNER]);
  await db.query("update public.employee_groups set group_name='Admin' where employee_id=$1 and group_name='ผลิต'",[OWNER]);
  const corrected=await attendanceSave(db,{id:created.id,owner:OWNER,date:'2026-12-05',checkIn:'08:00',checkOut:'18:00',expected:created.updated_at,request:'aaaaaaaa-4444-4444-8444-444444444444'});
  assert.equal(corrected.owner_id,OWNER);
  assert.equal((await db.query('select payload->>\'checkOut\' as check_out from public.factory_records where id=$1',[created.id])).rows[0].check_out,'18:00');
 }finally{await db.close();}
});
test('attendance rejects duplicate employee-day, stale edits, owner changes and preserves creator on corrections',async()=>{
 const db=await attendanceSetup();try{
  const original=await attendanceSave(db);
  await assert.rejects(attendanceSave(db,{request:'99999999-9999-4999-8999-999999999999'}),/ATTENDANCE_DAY_EXISTS/);
  const edit={id:original.id,expected:original.updated_at,checkOut:'18:00',request:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'};
  await assert.rejects(attendanceSave(db,{...edit,expected:STAMP}),/RECORD_CHANGED_RELOAD/);
  await assert.rejects(attendanceSave(db,{...edit,owner:ACTOR}),/OWNER_IMMUTABLE/);
  const corrected=await attendanceSave(db,edit);
  const row=(await db.query('select * from public.factory_records where id=$1',[original.id])).rows[0];
  assert.equal(row.created_by,ACTOR);assert.equal(row.payload.checkOut,'18:00');assert.equal(row.payload.overtimeMinutes,60);
  const retry=await attendanceSave(db,edit);assert.equal(retry.id,corrected.id);assert.equal(retry.duplicate,true);
 }finally{await db.close();}
});
test('attendance rejects employee/executive/unauthenticated calls and invalid timestamps or future dates',async()=>{
 const db=await attendanceSetup();try{
  for(const role of ['employee','executive']){await session(db,role);await assert.rejects(attendanceSave(db),/ATTENDANCE_ADMIN_FORBIDDEN/);}
  await session(db);await db.query("select set_config('test.auth_uid','',false)");await assert.rejects(attendanceSave(db),/ATTENDANCE_ADMIN_FORBIDDEN/);
  await session(db);
  for(const input of [{date:'2999-01-01'},{checkIn:'25:00'},{checkIn:'08:00',checkOut:'07:00'},{checkIn:'',checkOut:''},{reason:'x'}])await assert.rejects(attendanceSave(db,input),/ATTENDANCE_INPUT_INVALID|ATTENDANCE_TIME_ORDER_INVALID/);
  assert.equal((await db.query("select count(*)::int as n from public.factory_records where category='attendance'")).rows[0].n,0);
 }finally{await db.close();}
});
test('inactive machines cannot be used on a new record or assigned from another historical record',async()=>{
 const db=await setup();try{
  await assert.rejects(save(db,{id:null}),/MACHINE_INVALID/);
  await assert.rejects(save(db,{machineId:OTHER}),/MACHINE_INVALID/);
  assert.equal((await db.query('select count(*)::int as n from public.factory_records')).rows[0].n,1);
 }finally{await db.close();}
});
test('an active replacement is allowed while stale version, wrong owner and non-admin writes are rejected',async()=>{
 const db=await setup();try{
  await assert.rejects(save(db,{expected:'2026-11-30T01:00:00Z'}),/RECORD_CHANGED_RELOAD/);
  await assert.rejects(save(db,{owner:ACTOR}),/OWNER_IMMUTABLE/);
  await session(db,'employee');await assert.rejects(save(db),/ADMIN_RECORD_FORBIDDEN/);
  await session(db);await save(db,{machineId:ACTIVE});
  assert.equal((await db.query('select payload from public.factory_records where id=$1',[RECORD])).rows[0].payload.machine,'Active machine');
 }finally{await db.close();}
});
test('inactive-machine rollback restores the former active-only rule',async()=>{
 const db=await setup();try{
  await db.exec(source('supabase/rollbacks/retain_original_inactive_machine.sql'));
  await assert.rejects(save(db),/MACHINE_INVALID/);
  await save(db,{machineId:ACTIVE});
 }finally{await db.close();}
});
test('attendance server calculates lateness, half day, early leave and overtime boundary minutes',async()=>{
 const db=await attendanceSetup();try{
  const cases=[
   ['08:00','17:00',0,0,0,0,'เต็มวัน'],
   ['08:01','17:00',1,1,0,0,'เต็มวัน'],
   ['12:00','17:00',240,0,0,0,'ครึ่งวัน'],
   ['08:00','16:00',0,0,60,0,'เต็มวัน'],
   ['08:00','17:19',0,0,0,0,'เต็มวัน'],
   ['08:00','17:20',0,0,0,20,'เต็มวัน'],
   ['08:00','19:40',0,0,0,130,'เต็มวัน'],
   ['08:00','13:30',0,0,0,90,'ครึ่งวัน']
  ];
  for(let index=0;index<cases.length;index++){
   const [checkIn,checkOut,late,recordedLate,early,ot,period]=cases[index];
   const result=await attendanceSave(db,{checkIn,checkOut,date:'2026-01-'+String(index+1).padStart(2,'0'),request:randomUUID()});
   const p=(await db.query('select payload from public.factory_records where id=$1',[result.id])).rows[0].payload;
   assert.equal(p.lateMinutes,late,checkIn+' late');assert.equal(p.recordedLateMinutes,recordedLate,checkIn+' recorded late');
   assert.equal(p.earlyLeaveMinutes,early,checkOut+' early');assert.equal(p.overtimeMinutes,ot,checkOut+' OT');
   assert.equal(p.workPeriod,period);assert.equal(p.workdayStatus,'present');
  }
 }finally{await db.close();}
});
