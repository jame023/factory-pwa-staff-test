-- Update only the existing read-only Dashboard projection. Keep existing grants, owner and auth checks.
begin;
do $guard$
begin
 if md5(pg_get_functiondef('public.factory_dashboard_data(text,text,date,date)'::regprocedure)) <> '7f77bff63ff255cdeaeb119884568a40' then
  raise exception 'Dashboard function drift; stop and review the current definition';
 end if;
end $guard$;
CREATE OR REPLACE FUNCTION public.factory_dashboard_data(p_viewer_token text, p_section text, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare state jsonb; rows_json jsonb:='[]'; extra_json jsonb:='{}'; today date:=(clock_timestamp() at time zone 'Asia/Bangkok')::date;
begin
 if p_viewer_token is not null then
  if private.factory_dashboard_session(p_viewer_token) is null then return '{"ok":false,"code":"UNAUTHENTICATED"}'::jsonb;end if;
 else
  if auth.uid() is null then return '{"ok":false,"code":"UNAUTHENTICATED"}'::jsonb;end if;
  state:=private.factory_session_state();
  if not coalesce((state->>'authorized')::boolean,false) or coalesce(state->>'role','') not in ('admin','executive') then return '{"ok":false,"code":"FORBIDDEN"}'::jsonb;end if;
 end if;
 if p_section is null or p_section not in ('attendance','leave','screen','production','delivery','calendar') then return '{"ok":false,"code":"INVALID_SECTION"}'::jsonb;end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>365 then return '{"ok":false,"code":"INVALID_RANGE"}'::jsonb;end if;
 if p_section='attendance' then
  if p_from<>p_to then return '{"ok":false,"code":"INVALID_RANGE"}'::jsonb;end if;
  -- Per employee/day, RFID has priority; absence must not be inferred from a missing record.
  with rf as (select distinct on(employee_id) employee_id,group_name,
    to_char(check_in_at at time zone 'Asia/Bangkok','HH24:MI') in_time,
    to_char(check_out_at at time zone 'Asia/Bangkok','HH24:MI') out_time,
    late_minutes,status_label,attendance_status,entry_status,work_status
    from public.employee_rfid_daily_attendance where work_date=p_from order by employee_id,group_name),
  legacy as (select distinct on(owner_id) owner_id,group_name,payload
    from public.factory_records where category='attendance' and payload->>'date'=p_from::text
    order by owner_id,updated_at desc,id desc),
  scoped as (select jsonb_build_object('name',e.employee_name,'group',coalesce(r.group_name,l.group_name,e.main_group),
   'checkIn',case when r.employee_id is not null then r.in_time else nullif(l.payload->>'checkIn','') end,
   'checkOut',case when r.employee_id is not null then r.out_time else nullif(l.payload->>'checkOut','') end,
   'lateMinutes',case when r.employee_id is not null then r.late_minutes
     when l.payload->>'lateMinutes' ~ '^[0-9]+$' then (l.payload->>'lateMinutes')::numeric else null end,
   'status',case when r.employee_id is not null then coalesce(r.status_label,r.attendance_status)
     when l.payload->>'absent'='true' then 'ขาดงาน'
     when l.payload->>'workdayStatus'='leave' then 'ลางาน'
     when l.payload->>'workdayStatus'='holiday' then 'วันหยุด'
     when l.payload->>'workdayStatus'='absent' then 'ขาดงาน'
     when nullif(l.payload->>'checkOut','') is not null then 'ออกงานแล้ว'
     when nullif(l.payload->>'checkIn','') is not null and l.payload->>'lateMinutes' ~ '^[1-9][0-9]*$' then 'มาสาย'
     when nullif(l.payload->>'checkIn','') is not null then 'เข้างานแล้ว'
     when exists(select 1 from public.factory_records c where c.category='calendar' and c.group_name=e.main_group and c.payload->>'date'=p_from::text and c.payload->>'status'='หยุด') then 'วันหยุด'
     when exists(select 1 from public.factory_records q cross join lateral private.factory_leave_days(q.payload) d where q.category='leaveRequests' and q.owner_id=e.id and q.payload->>'status'='approved' and d.date=p_from and d.amount=1) then 'ลางาน'
     else 'ยังไม่พบข้อมูล' end) as row
   from public.employees e left join rf r on r.employee_id=e.id left join legacy l on l.owner_id=e.id
   where e.active is true
     and (md5(e.id::text)='5c674e53131a67aafd45c3316cd7de3f' or (
       e.main_group is distinct from 'ผู้บริหาร'
       and not exists(select 1 from public.employee_groups g where g.employee_id=e.id and g.active is true and g.group_name='ผู้บริหาร')
       and coalesce(r.group_name,l.group_name,e.main_group) is distinct from 'ผู้บริหาร'
     ))
   order by e.employee_name,e.id limit 5001)
  select coalesce(jsonb_agg(row),'[]') into rows_json from scoped;
  select jsonb_build_object('recentScans',coalesce(jsonb_agg(jsonb_build_object('name',s.employee_name,'group',s.group_name,'time',to_char(s.scanned_at at time zone 'Asia/Bangkok','HH24:MI:SS'),'direction',s.scan_direction,'status',s.attendance_status,'lateMinutes',s.late_minutes) order by s.scanned_at desc),'[]'))
  into extra_json from (select employee_name,group_name,scan_direction,scanned_at,attendance_status,late_minutes from public.employee_rfid_scan_events s0
   where scanned_at >= (p_from::timestamp at time zone 'Asia/Bangkok') and scanned_at < ((p_to+1)::timestamp at time zone 'Asia/Bangkok')
   and (md5(s0.employee_id::text)='5c674e53131a67aafd45c3316cd7de3f' or (
     s0.group_name is distinct from 'ผู้บริหาร'
     and not exists(select 1 from public.employees e where e.id=s0.employee_id and e.main_group='ผู้บริหาร')
     and not exists(select 1 from public.employee_groups g where g.employee_id=s0.employee_id and g.active is true and g.group_name='ผู้บริหาร')
   ))
   order by scanned_at desc limit 30) s;
 elsif p_section='calendar' then
  select coalesce(jsonb_agg(row),'[]') into rows_json from (
   select jsonb_build_object('date',r.payload->>'date','group',r.group_name,'status',r.payload->>'status') row
   from public.factory_records r where category='calendar' and payload->>'date' between p_from::text and p_to::text order by payload->>'date',group_name limit 5001) q;
 elsif p_section='leave' then
  select coalesce(jsonb_agg(row),'[]') into rows_json from (
   select jsonb_build_object('id',r.id,'name',coalesce(e.employee_name,r.payload->>'employee','ไม่ระบุชื่อ'),'group',r.group_name,
    'date',d.date,'amount',d.amount,'period',d.period,'type',r.payload->>'type','status',r.payload->>'status',
    'startDate',r.payload->>'startDate','endDate',r.payload->>'endDate') row
   from public.factory_records r left join public.employees e on r.owner_id=e.id
   cross join lateral private.factory_leave_days(r.payload) d
   where r.category='leaveRequests' and d.date between p_from and p_to and d.amount>0
   and r.payload->>'status' in ('pending','approved','rejected','cancelled')
   order by d.date,r.id limit 5001) q;
  -- Distinct owners are counted on the server; never expose employee IDs to the display.
  select jsonb_build_object('leaveToday',count(distinct r.owner_id),
   'businessToday',count(distinct r.owner_id) filter(where r.payload->>'type'='ลากิจ'),
   'sickToday',count(distinct r.owner_id) filter(where r.payload->>'type'='ลาป่วย'))
   into extra_json from public.factory_records r cross join lateral private.factory_leave_days(r.payload) d
   where r.category='leaveRequests' and r.payload->>'status'='approved' and d.amount>0 and d.date=today;
 elsif p_section='production' then
  with all_rows as (
   select w.id::text id,w.work_date::text date,coalesce(nullif(s.payload->>'machine',''),'ไม่ระบุเครื่อง') label,
    w.quantity_unit unit,w.quantity::numeric quantity,w.updated_at stamp
   from public.factory_production_work w join public.factory_records s on s.id=w.work_session_id and s.category='workSessions' and s.group_name='ผลิต'
   where w.work_date between p_from and p_to
   union all
   select r.id::text,r.payload->>'date',coalesce(nullif(r.payload->>'machine',''),'ไม่ระบุเครื่อง'),'ใบ',
    case when r.payload->>'quantity' ~ '^[0-9]+([.][0-9]+)?$' then (r.payload->>'quantity')::numeric else null end,r.updated_at
   from public.factory_records r where r.category='production' and r.payload->>'date' between p_from::text and p_to::text
   and not exists(select 1 from public.factory_production_work w where w.work_session_id::text=r.payload->>'workSessionId')
  ) select coalesce(jsonb_agg(to_jsonb(q)),'[]') into rows_json from (select * from all_rows order by date desc,stamp desc,id limit 5001) q;
 elsif p_section='screen' then
  with all_rows as (
   select i.id::text id,w.work_date::text date,coalesce(nullif(i.item_name_snapshot,''),'ไม่ระบุสินค้า') label,'แพ็ก' unit,i.pack_count::numeric quantity,w.updated_at stamp
   from public.factory_screen_work w join public.factory_screen_work_items i on i.work_session_id=w.work_session_id
   where w.work_date between p_from and p_to
   union all
   select r.id::text,r.payload->>'date','ไม่ระบุสินค้า ('||coalesce(nullif(r.payload->>'sheetName',''),'ไม่ระบุเครื่อง')||')','แพ็ก',
      case when r.payload->>'enteredPack' ~ '^[0-9]+([.][0-9]+)?$' then (r.payload->>'enteredPack')::numeric else null end,r.updated_at
   from public.factory_records r where r.category='screenEntries' and r.payload->>'date' between p_from::text and p_to::text
    and not exists(select 1 from public.factory_screen_work w where w.work_session_id::text=r.payload->>'workSessionId')
  ) select coalesce(jsonb_agg(to_jsonb(q)),'[]') into rows_json from (select * from all_rows order by date desc,stamp desc,id limit 5001) q;
  -- Defects are session-level, not attributed to individual products.
  with defects as (
   select screen_defect_bottles::numeric screen,production_defect_bottles::numeric production from public.factory_screen_work where work_date between p_from and p_to
   union all
   select case when payload->>'missingBottles' ~ '^[0-9]+([.][0-9]+)?$' then (payload->>'missingBottles')::numeric else null end,
    case when payload->>'productionDamagedBottles' ~ '^[0-9]+([.][0-9]+)?$' then (payload->>'productionDamagedBottles')::numeric else null end
   from public.factory_records r where category='screenEntries' and payload->>'date' between p_from::text and p_to::text
   and not exists(select 1 from public.factory_screen_work w where w.work_session_id::text=r.payload->>'workSessionId')
  ) select jsonb_build_object('screenDefects',sum(screen),'productionDefects',sum(production),'unit','ขวด') into extra_json from defects;
 elsif p_section='delivery' then
  with scoped as (
   select r.id::text id,coalesce(r.event_at,private.factory_delivery_payload_event_at(r.payload->>'dateTime')) stamp,
    coalesce(r.bill_number,r.payload->>'billNumber') bill,coalesce(r.payload->>'sender',e.employee_name) sender,
    r.payload->>'product' label,coalesce(r.quantity,case when r.payload->>'quantity' ~ '^[0-9]+([.][0-9]+)?$' then (r.payload->>'quantity')::numeric end) quantity,
    r.payload->>'status' status
   from public.factory_records r left join public.employees e on e.id=r.owner_id where r.category='deliveries'
  ) select coalesce(jsonb_agg(to_jsonb(q)),'[]') into rows_json from
   (select *, (stamp at time zone 'Asia/Bangkok')::date date from scoped where stamp >= (p_from::timestamp at time zone 'Asia/Bangkok') and stamp < ((p_to+1)::timestamp at time zone 'Asia/Bangkok') order by stamp desc,id limit 5001) q;
 end if;
 if jsonb_array_length(rows_json)>5000 then return '{"ok":false,"code":"RANGE_TOO_LARGE"}'::jsonb;end if;
 return jsonb_build_object('ok',true,'section',p_section,'from',p_from,'to',p_to,'signalTopic',private.factory_dashboard_current_topic(),'asOf',clock_timestamp(),'today',today,'rows',rows_json,'extra',extra_json);
end $function$;
commit;
