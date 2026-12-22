import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.SIP_TEST_PGLITE||'@electric-sql/pglite');
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const dataSQL=read('supabase/changes/dashboard_data_1_3_451.sql');
const actor='11111111-1111-4111-8111-111111111111';
const token='a'.repeat(64);
async function setup(){
 const db=new PGlite();
 await db.exec(`create schema private;create schema auth;create role anon;create role authenticated;
 create schema realtime;
 create table private.factory_dashboard_devices(id int,revoked_at timestamptz);
 create table realtime.messages(extension text,topic text,payload jsonb);
 alter table realtime.messages enable row level security;
 grant usage on schema realtime,private to anon,authenticated;
 grant select on realtime.messages to anon,authenticated;
 create function realtime.topic() returns text language sql as $$select current_setting('test.topic',true)$$;
 create function realtime.send(jsonb,text,text,boolean) returns void language sql as $$insert into realtime.messages values('broadcast',$3,$1)$$;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function private.factory_session_state() returns jsonb language sql as $$select jsonb_build_object('authorized',auth.uid() is not null,'role',current_setting('test.role',true))$$;
 create function private.factory_dashboard_session(t text) returns uuid language sql as $$select case when t=repeat('a',64) then '11111111-1111-4111-8111-111111111111'::uuid else null end$$;
 create function private.factory_leave_days(p jsonb) returns table(date date,period text,amount numeric,label text) language sql as $$select (p->>'startDate')::date,'morning'::text,0.5::numeric,'ครึ่งวันเช้า'::text$$;
 create function private.factory_delivery_payload_event_at(t text) returns timestamptz language sql as $$select t::timestamptz$$;
 create table public.employees(id uuid,employee_name text,main_group text,active boolean);
 create table public.factory_records(id uuid,category text,owner_id uuid,group_name text,payload jsonb,bill_number text,quantity numeric,event_at timestamptz,created_at timestamptz default now(),updated_at timestamptz default now());
 create table public.employee_rfid_scan_events(employee_id uuid,employee_name text,group_name text,scan_direction text,scanned_at timestamptz,late_minutes int,attendance_status text,card_id uuid);
 create view public.employee_rfid_daily_attendance as
 select employee_id,max(employee_name) employee_name,max(group_name) group_name,(scanned_at at time zone 'Asia/Bangkok')::date work_date,
  min(scanned_at) filter(where scan_direction='IN') check_in_at,max(scanned_at) filter(where scan_direction='OUT') check_out_at,
  max(attendance_status) attendance_status,max(attendance_status) entry_status,max(late_minutes) late_minutes,max(attendance_status) status_label,null::text work_status
 from public.employee_rfid_scan_events group by employee_id,(scanned_at at time zone 'Asia/Bangkok')::date;
 create table public.factory_production_work(id uuid,work_session_id uuid,work_date date,quantity int,quantity_unit text,updated_at timestamptz);
 create table public.factory_screen_work(work_session_id uuid,work_date date,screen_defect_bottles int,production_defect_bottles int,updated_at timestamptz);
 create table public.factory_screen_work_items(id uuid,work_session_id uuid,item_name_snapshot text,pack_count int);
 insert into public.employees values ('${actor}','Worker','ผลิต',true);
 insert into public.factory_records(id,category,owner_id,group_name,payload) values
 ('22222222-2222-2222-2222-222222222222','calendar','${actor}','ผลิต','{"date":"2026-12-21","status":"เต็มวัน","secret":"hidden"}'),
 ('33333333-3333-3333-3333-333333333333','leaveRequests','${actor}','ผลิต','{"startDate":"2026-12-21","endDate":"2026-12-21","type":"ลาป่วย","status":"approved","reason":"private medical note"}'),
 ('44444444-4444-4444-4444-444444444444','workSessions','${actor}','ผลิต','{"machine":"A1","note":"secret"}'),
 ('55555555-5555-5555-5555-555555555555','screenEntries','${actor}','สกรีน','{"date":"2026-12-21","sheetName":"B1","enteredPack":10,"missingBottles":1,"productionDamagedBottles":2,"note":"secret"}');
 insert into public.factory_production_work values('66666666-6666-6666-6666-666666666666','44444444-4444-4444-4444-444444444444','2026-12-21',20,'ใบ',now());
 insert into public.factory_records(id,category,owner_id,group_name,payload,bill_number,quantity,event_at) values ('77777777-7777-7777-7777-777777777777','deliveries','${actor}','ขนส่ง','{"product":"Product","sender":"Worker","status":"ส่งสำเร็จ","note":"secret"}','SD123456789',5,'2026-12-21T05:00:00Z');
 `);
 await db.exec(read('supabase/changes/dashboard_signal_1_3_451.sql'));
 await db.exec(dataSQL);return db;
}
async function request(db,t,section,from='2026-12-21',to='2026-12-21'){return (await db.query('select public.factory_dashboard_data($1,$2,$3,$4) as result',[t,section,from,to])).rows[0].result;}
test('all 6 projections server-authorized, read-only, minimal and source quantities',async()=>{
 const db=await setup();try{
  for(const section of ['attendance','calendar','leave','screen','production','delivery']){
   assert.equal((await request(db,'bad',section)).ok,false);
   const result=await request(db,token,section);assert.equal(result.ok,true,section);
   assert.ok(!JSON.stringify(result).includes('secret'));assert.ok(!JSON.stringify(result).includes('private medical note'));
  }
  const prod=await request(db,token,'production');assert.equal(prod.rows[0].label,'A1');assert.equal(prod.rows[0].unit,'ใบ');
  const leave=await request(db,token,'leave');assert.equal(leave.rows[0].amount,0.5);
  const today=(await db.query("select (clock_timestamp() at time zone 'Asia/Bangkok')::date::text d")).rows[0].d;
  await db.exec("insert into public.employees values ('88888888-8888-4888-8888-888888888888','Worker','A',true)");
  for(const [id,owner] of [['aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',actor],['bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb','88888888-8888-4888-8888-888888888888']]){
    await db.query("insert into public.factory_records(id,category,owner_id,group_name,payload) values($1,'leaveRequests',$2,'A',$3)",[id,owner,{startDate:today,endDate:today,type:'\u0e25\u0e32\u0e1b\u0e48\u0e27\u0e22',status:'approved'}]);
  }
  const todayLeave=await request(db,token,'leave',today,today);
  assert.ok(todayLeave.extra.leaveToday>=2);assert.ok(todayLeave.extra.sickToday>=2);
  const historic=await request(db,token,"leave","2000-01-01","2000-01-31");assert.equal(historic.extra.leaveToday,todayLeave.extra.leaveToday);assert.equal(historic.extra.sickToday,todayLeave.extra.sickToday);
  assert.ok(!JSON.stringify(todayLeave).includes('88888888-8888-4888-8888-888888888888'));

  const delivery=await request(db,token,'delivery');assert.equal(delivery.rows[0].bill,'SD123456789');
  const screen=await request(db,token,'screen');assert.equal(screen.rows[0].quantity,10);
  assert.equal((await request(db,token,'admin')).ok,false);
  assert.equal((await request(db,token,'calendar','2025-01-01','2026-12-21')).ok,false);
  await db.query("select set_config('test.uid',$1,false),set_config('test.role','employee',false)",[actor]);
  assert.equal((await request(db,null,'calendar')).ok,false);
  await db.query("select set_config('test.role','executive',false)");
  assert.equal((await request(db,null,'calendar')).ok,true);
 }finally{await db.close();}
});

test('private refresh signals contain no data, rotate on revocation even if transport fails, and allow existing writes',async()=>{
 const db=await setup();try{
 const topic=(await request(db,token,'production')).signalTopic;
 assert.match(topic,/^sip-[a-f0-9]{64}$/);
 assert.ok(!(await request(db,'bad','production')).signalTopic);
 await db.exec("update public.employees set employee_name='Test';insert into private.factory_dashboard_devices values(1,null),(2,null),(3,null)");
 const bucket=(await db.query("select private.factory_dashboard_topic_at('seed','2026-12-22 00:00:00+00') first,private.factory_dashboard_topic_at('seed','2026-12-22 00:04:59+00') same,private.factory_dashboard_topic_at('seed','2026-12-22 00:05:00+00') next")).rows[0];assert.equal(bucket.first,bucket.same);assert.notEqual(bucket.first,bucket.next);
 const rows=(await db.query('select * from realtime.messages')).rows;
 assert.equal(rows.length,1);assert.equal(rows[0].topic,topic);assert.deepEqual(rows[0].payload,{});
 await db.query("insert into public.employee_rfid_scan_events(employee_id,employee_name,group_name,scan_direction,scanned_at,late_minutes,attendance_status) values($1,'Worker','A','IN','2026-12-21T01:00:00Z',0,'ON_TIME')",[actor]);
 assert.equal((await db.query('select count(*)::int n from public.employee_rfid_daily_attendance')).rows[0].n,1);
 assert.equal((await db.query('select count(*)::int n from realtime.messages')).rows[0].n,2);

 await db.query("select set_config('test.topic',$1,false)",[topic]);
 await db.exec('set role anon');
 assert.equal((await db.query('select count(*)::int n from realtime.messages')).rows[0].n,2);
 await db.exec('reset role');
 await db.exec('update private.factory_dashboard_devices set revoked_at=now() where id in (1,2)');
 const next=(await request(db,token,'production')).signalTopic;
 assert.notEqual(next,topic);
 assert.equal((await db.query('select count(*)::int n from realtime.messages')).rows[0].n,3);
 await db.exec('set role anon');
 assert.equal((await db.query('select count(*)::int n from realtime.messages')).rows[0].n,0);
 await db.exec('reset role');
 await db.exec("drop function realtime.send(jsonb,text,text,boolean);update private.factory_dashboard_devices set revoked_at=now() where id=3;update public.employees set employee_name='Still saved'");
 assert.notEqual((await request(db,token,'production')).signalTopic,next);
 assert.equal((await db.query('select employee_name from public.employees')).rows[0].employee_name,'Still saved');
 await db.exec(read('supabase/rollbacks/dashboard_data_1_3_451.sql'));
 await db.exec(read('supabase/rollbacks/dashboard_signal_1_3_451.sql'));
 await db.exec("update public.employees set employee_name='After rollback'");
 }finally{await db.close();}
});
