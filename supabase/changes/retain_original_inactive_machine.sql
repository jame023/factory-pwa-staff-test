-- Retain the original inactive machine when correcting historical work.
-- New records and selecting a different machine still require an active machine.
BEGIN;
CREATE OR REPLACE FUNCTION public.factory_admin_record_save(p_category text, p_id uuid, p_owner uuid, p_group text, p_expected_updated_at timestamp with time zone, p_request_id uuid, p_input jsonb, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
<<admin_edit>>
declare
 actor uuid:=public.current_employee_id(); oldrow public.factory_records%rowtype; rec public.factory_records%rowtype;
 op private.factory_admin_record_operations%rowtype; rid uuid:=coalesce(p_id,gen_random_uuid());
 owner_name text; machine public.machines%rowtype; item public.item_names%rowtype;
 payload jsonb; allowed text[]; clean_reason text:=btrim(coalesce(p_reason,'')); fingerprint text;
 d date; t1 timestamptz; t2 timestamptz; n integer; loss integer; q numeric; leaves jsonb; screen_item jsonb; screen_items jsonb:='[]'; packs bigint:=0; product public.item_names%rowtype;
 file_list jsonb; input jsonb:=coalesce(p_input,'{}'); result jsonb;
begin
 perform public.factory_admin_record_options();
 if p_request_id is null or p_owner is null or p_category is null or p_group is null
 or p_category not in ('workSessions','production','screenEntries','deliveries','otRequests','leaveRequests')
 or length(clean_reason) not between 3 and 300 or jsonb_typeof(input)<>'object' then raise exception 'ADMIN_RECORD_INVALID' using errcode='22023'; end if;
 fingerprint:=encode(extensions.digest(convert_to(jsonb_build_object('category',p_category,'id',p_id,'owner',p_owner,'group',p_group,'expected',p_expected_updated_at,'input',input,'reason',clean_reason)::text,'UTF8'),'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(actor::text||':'||p_request_id::text,0));
 select * into op from private.factory_admin_record_operations where actor_id=actor and request_id=p_request_id;
 if found then
  if op.fingerprint<>fingerprint then raise exception 'ADMIN_REQUEST_CONFLICT' using errcode='22023'; end if;
  if op.state='complete' then return op.result; end if;
  raise exception 'ADMIN_OPERATION_PENDING' using errcode='40001';
 end if;
 if p_category='leaveRequests' then perform pg_advisory_xact_lock(43030001); end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text||':'||p_category,0));
 if p_id is not null then
  select * into oldrow from public.factory_records where id=p_id and category=p_category for update;
  if not found then raise exception 'RECORD_NOT_FOUND' using errcode='P0002'; end if;
  if oldrow.owner_id is distinct from p_owner or oldrow.group_name is distinct from p_group then raise exception 'OWNER_IMMUTABLE' using errcode='42501'; end if;
  if p_expected_updated_at is null or oldrow.updated_at is distinct from p_expected_updated_at then raise exception 'RECORD_CHANGED_RELOAD' using errcode='40001'; end if;
 end if;
 select employee_name into owner_name from public.employees e where e.id=p_owner
  and (e.active is true or (p_id is not null and oldrow.owner_id=p_owner));
 if not found or not (exists(select 1 from public.employee_groups where employee_id=p_owner and group_name=p_group and active is true)
   or (p_id is not null and oldrow.owner_id=p_owner and oldrow.group_name=p_group)) then raise exception 'OWNER_GROUP_INVALID' using errcode='22023'; end if;
 if p_category in ('workSessions','production','screenEntries') then
  if p_group not in ('สกรีน','ผลิต') or (p_category='production' and p_group<>'ผลิต') or (p_category='screenEntries' and p_group<>'สกรีน') then raise exception 'WORK_GROUP_INVALID' using errcode='22023'; end if;
  -- An inactive machine is valid only when retaining this exact record's original machine.
  select * into machine from public.machines
    where id=(input->>'machineId')::uuid and work_group=p_group
      and (active is true or (p_id is not null and id=nullif(oldrow.payload->>'machineId','')::uuid));
  if p_id is not null and machine.id=nullif(oldrow.payload->>'machineId','')::uuid then
    machine.machine_name:=coalesce(oldrow.payload->>'machine',oldrow.payload->>'sheetName',machine.machine_name);
    machine.machine_code:=coalesce(oldrow.payload->>'machineCode',machine.machine_code);
  end if;
  if not found then raise exception 'MACHINE_INVALID' using errcode='22023'; end if;
 end if;
 payload:=coalesce(oldrow.payload,'{}');
 if p_category='workSessions' then
  allowed:=array['machineId','itemNameId','startedAt','endedAt','note'];
  t1:=(input->>'startedAt')::timestamptz;t2:=nullif(input->>'endedAt','')::timestamptz;
  if t1 is null or t1>now()+interval '1 minute' or (t2 is not null and (t2<t1 or t2>now()+interval '1 minute')) then raise exception 'WORK_TIME_INVALID' using errcode='22023'; end if;
  if p_group='สกรีน' then
   select * into item from public.item_names where id=(input->>'itemNameId')::uuid and (active is true or (p_id is not null and id=(oldrow.payload->>'itemNameId')::uuid));
   if not found then raise exception 'WORK_ITEM_INVALID' using errcode='22023'; end if;
  elsif nullif(input->>'itemNameId','') is not null then raise exception 'WORK_ITEM_NOT_ALLOWED' using errcode='22023'; end if;
  -- Machine/item snapshots of sessions with dependent work records cannot move.
  if p_id is not null and (((oldrow.payload->>'machineId')::uuid is distinct from machine.id or oldrow.payload->>'itemNameId' is distinct from item.id::text) and (exists(select 1 from public.factory_production_work where work_session_id=p_id) or exists(select 1 from public.factory_screen_work where work_session_id=p_id))) then raise exception 'LINKED_WORK_MACHINE_IMMUTABLE' using errcode='22023'; end if;
  payload:=payload||jsonb_build_object('employee',owner_name,'workType',p_group,'machineId',machine.id,'machine',machine.machine_name,'machineCode',machine.machine_code,'itemNameId',case when p_group='สกรีน' then item.id end,'orderName',case when p_group='สกรีน' then item.item_name else '' end,'startedAt',t1,'endedAt',t2,'note',coalesce(input->>'note',''));
  if p_id is null then payload:=payload||jsonb_build_object('quantity',0); end if;
 elsif p_category in ('production','screenEntries') then
  allowed:=case when p_category='production' then array['date','machineId','quantity','defective','note'] else array['date','machineId','enteredPack','missingBottles','productionDamagedBottles','note','items'] end;
  d:=(input->>'date')::date;if d is null or d>(now() at time zone 'Asia/Bangkok')::date then raise exception 'WORK_DATE_INVALID' using errcode='22023'; end if;
  payload:=payload||input||jsonb_build_object('date',d,'machineId',machine.id,'machine',machine.machine_name,'sheetName',machine.machine_name,'operator',owner_name,'operatorName',owner_name);
  if p_category='production' then
   n:=(input->>'quantity')::integer;loss:=(input->>'defective')::integer;
   if n is null or loss is null or n not between 1 and 1000000000 or loss<0 or loss>n then raise exception 'PRODUCTION_COUNT_INVALID' using errcode='22023'; end if;
  else
   foreach owner_name in array array['enteredPack','missingBottles','productionDamagedBottles'] loop
    if coalesce(input->>owner_name,'')!~'^[0-9]+$' or (input->>owner_name)::numeric>1000000000 then raise exception 'SCREEN_COUNT_INVALID' using errcode='22023'; end if;
   end loop;
   if input ? 'items' then
    if jsonb_typeof(input->'items')<>'array' or jsonb_array_length(input->'items')>100 then raise exception 'SCREEN_ITEMS_INVALID' using errcode='22023'; end if;
    for screen_item in select value from jsonb_array_elements(input->'items') loop
     select * into product from public.item_names where id=(screen_item->>'item_name_id')::uuid and active is true;
     if not found or coalesce(screen_item->>'pack_count','')!~'^[0-9]+$' or (screen_item->>'pack_count')::numeric>1000000000 or coalesce(screen_item->>'work_period','') not in ('REGULAR','OT') then raise exception 'SCREEN_ITEMS_INVALID' using errcode='22023'; end if;
     packs:=packs+(screen_item->>'pack_count')::bigint;
     screen_items:=screen_items||jsonb_build_array(jsonb_build_object('item_name_id',product.id,'item_name_snapshot',product.item_name,'pack_count',(screen_item->>'pack_count')::int,'work_period',screen_item->>'work_period'));
    end loop;
    if packs<>(input->>'enteredPack')::bigint then raise exception 'SCREEN_ITEMS_TOTAL_MISMATCH' using errcode='22023'; end if;
    payload:=payload||jsonb_build_object('items',screen_items);
   elsif jsonb_array_length(coalesce(oldrow.payload->'items','[]'))>0 and input->'enteredPack' is distinct from oldrow.payload->'enteredPack' then raise exception 'LINKED_SCREEN_ITEMS_REQUIRE_ITEM_EDITOR' using errcode='22023'; end if;
  end if;
 elsif p_category='deliveries' then
  allowed:=array['itemNameId','billNumber','quantity','dateTime','note'];
  if p_group<>'ขนส่ง' then raise exception 'DELIVERY_GROUP_INVALID' using errcode='22023'; end if;
  select * into item from public.item_names where id=(input->>'itemNameId')::uuid and active is true;
  q:=(input->>'quantity')::numeric;t1:=(input->>'dateTime')::timestamptz;
  if item.id is null or q is null or q<=0 or q>1000000000 or t1 is null or t1>now()+interval '1 minute' or coalesce(input->>'billNumber','')!~'^SD[0-9]{9}$' then raise exception 'DELIVERY_INPUT_INVALID' using errcode='22023'; end if;
  payload:=payload||jsonb_build_object('itemNameId',item.id,'product',item.item_name,'billNumber',input->>'billNumber','bill_number',input->>'billNumber','quantity',q,'dateTime',t1,'sender',owner_name,'note',coalesce(input->>'note',''),'status',coalesce(oldrow.payload->>'status','ส่งสำเร็จ'));
 elsif p_category='otRequests' then
  allowed:=array['date','otStart','otEnd','details'];d:=(input->>'date')::date;
  if (p_group not in ('สกรีน','ผลิต','ขนส่ง') and not (p_id is not null and oldrow.group_name=p_group)) or d is null or d>(now() at time zone 'Asia/Bangkok')::date or length(btrim(coalesce(input->>'details',''))) not between 5 and 1000 then raise exception 'OT_INPUT_INVALID' using errcode='22023'; end if;
  t1:=((d::text||' '||(input->>'otStart'))::timestamp at time zone 'Asia/Bangkok');
  t2:=((d::text||' '||(input->>'otEnd'))::timestamp at time zone 'Asia/Bangkok');
  if t2<t1 then t2:=t2+interval '1 day'; end if;
  n:=extract(epoch from(t2-t1))::integer/60;
  if t1 is null or t2 is null or n not between 1 and 779 then raise exception 'OT_DURATION_INVALID' using errcode='22023'; end if;
  payload:=payload||jsonb_build_object('employee',owner_name,'date',d,'details',btrim(input->>'details'),'hours',n::numeric/60,'duration_minutes',n,'otStart',input->>'otStart','otEnd',input->>'otEnd','status',coalesce(oldrow.payload->>'status','submitted'));
 elsif p_category='leaveRequests' then
  allowed:=array['type','startDate','endDate','dates','reason'];
  if p_id is not null and oldrow.payload->>'status'<>'pending' and (oldrow.owner_id=actor or oldrow.created_by=actor) then raise exception 'LEAVE_SELF_REVIEW_BLOCKED' using errcode='42501'; end if;
  -- Serialize all leave checks because overlaps apply across employees/groups.

  perform 1 from public.factory_records where category='leaveRequests' order by id for update;
  select coalesce(jsonb_agg(jsonb_build_object('storage_path',storage_path,'original_name',original_name,'mime_type',mime_type,'byte_size',byte_size,'sha256',sha256)),'[]') into file_list from public.factory_record_attachments where record_id=p_id;
  leaves:=private.factory_leave_normalize(input||jsonb_build_object('attachments',file_list),p_owner,p_group,p_id,p_request_id);
  payload:=payload||leaves||jsonb_build_object('employee',owner_name,'status',coalesce(oldrow.payload->>'status','pending'));
 end if;
 if exists(select 1 from jsonb_object_keys(input) key where not(key=any(allowed))) or length(coalesce(input->>'note',''))>500 then raise exception 'ADMIN_FIELDS_INVALID' using errcode='22023'; end if;
 insert into private.factory_admin_record_operations(actor_id,request_id,record_id,owner_id,category,fingerprint,state,apply_tx)
 values(actor,p_request_id,rid,p_owner,p_category,fingerprint,'applying',txid_current());
 if p_id is null then
  insert into public.factory_records(id,category,owner_id,group_name,payload,created_by,updated_by,reason,request_id,duration_minutes,ot_request_fingerprint,item_name_id,bill_number,quantity,event_at)
  values(rid,p_category,p_owner,p_group,payload,actor,actor,clean_reason,p_request_id,
   case when p_category='otRequests' then n end,case when p_category='otRequests' then fingerprint end,
   case when p_category='deliveries' then item.id end,case when p_category='deliveries' then input->>'billNumber' end,
   case when p_category='deliveries' then q end,case when p_category='deliveries' then t1 end) returning * into rec;
 else
  -- Qualify the local variable to avoid ambiguity with the column name.
  update public.factory_records r set payload=admin_edit.payload,updated_by=actor,updated_at=clock_timestamp(),reason=clean_reason,
   duration_minutes=case when p_category='otRequests' then n else r.duration_minutes end,
   ot_version=case when p_category='otRequests' then r.ot_version+1 else r.ot_version end,
   ot_request_fingerprint=case when p_category='otRequests' then fingerprint else r.ot_request_fingerprint end,
   item_name_id=case when p_category='deliveries' then item.id else r.item_name_id end,
   bill_number=case when p_category='deliveries' then input->>'billNumber' else r.bill_number end,
   quantity=case when p_category='deliveries' then q else r.quantity end,
   event_at=case when p_category='deliveries' then t1 else r.event_at end,
   delivery_version=case when p_category='deliveries' then r.delivery_version+1 else r.delivery_version end
  where r.id=rid returning * into rec;
 end if;
 if rec.owner_id is distinct from p_owner or not exists(select 1 from public.audit_logs where record_id=rid and actor_employee_id=actor and reason=clean_reason and table_name='factory_records:'||p_category and new_value->>'updated_at'=to_jsonb(rec)->>'updated_at') then raise exception 'ADMIN_AUDIT_RECEIPT_MISSING'; end if;
 result:=jsonb_build_object('id',rec.id,'owner_id',rec.owner_id,'category',rec.category,'updated_at',rec.updated_at,'request_id',p_request_id,'audit_verified',true);
 update private.factory_admin_record_operations set state='complete',result=admin_edit.result where actor_id=actor and request_id=p_request_id;
 return result;
end; $function$;

COMMIT;

