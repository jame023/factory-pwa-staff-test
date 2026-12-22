begin;
set local lock_timeout='2s';
create table private.factory_dashboard_signal(singleton boolean primary key check(singleton), topic text not null);
insert into private.factory_dashboard_signal values(true,'sip-'||gen_random_uuid()::text);
alter table private.factory_dashboard_signal enable row level security;
revoke all on private.factory_dashboard_signal from public,anon,authenticated;
create function private.factory_dashboard_topic_at(seed text,at_time timestamptz) returns text
language sql immutable strict set search_path='' as $$
 select 'sip-'||encode(sha256(convert_to(seed||':'||floor(extract(epoch from at_time)/300)::text,'UTF8')),'hex')
$$;
create function private.factory_dashboard_current_topic() returns text
language sql volatile security definer set search_path='' as $$
 select private.factory_dashboard_topic_at(topic,clock_timestamp()) from private.factory_dashboard_signal
$$;
revoke all on function private.factory_dashboard_topic_at(text,timestamptz),private.factory_dashboard_current_topic() from public,anon,authenticated;
create function private.factory_dashboard_topic_allowed(candidate text) returns boolean
language sql volatile security definer set search_path='' as $$
 select coalesce(candidate=private.factory_dashboard_current_topic(),false)
$$;
revoke all on function private.factory_dashboard_topic_allowed(text) from public;
grant execute on function private.factory_dashboard_topic_allowed(text) to anon,authenticated;
create policy sip_dashboard_signal_read on realtime.messages for select to anon,authenticated
 using (extension='broadcast' and private.factory_dashboard_topic_allowed((select realtime.topic())) and topic=(select realtime.topic()));
create function private.factory_dashboard_notify() returns trigger language plpgsql security definer set search_path='' as $$
declare channel_name text;
begin
 if tg_table_schema='private' then
  if not exists(select 1 from before_devices b join after_devices a using(id) where b.revoked_at is null and a.revoked_at is not null) then return null;end if;
  select private.factory_dashboard_topic_at(topic,clock_timestamp()) into channel_name from private.factory_dashboard_signal for update;
  update private.factory_dashboard_signal set topic='sip-'||gen_random_uuid()::text where singleton;
 else
  select private.factory_dashboard_current_topic() into channel_name;
 end if;
 -- A transport failure must not undo a successfully rotated topic.
 begin
  perform realtime.send('{}'::jsonb,'refresh',channel_name,true);
 exception when others then null;
 end;
 return null;
exception when others then return null;
end $$;
revoke all on function private.factory_dashboard_notify() from public,anon,authenticated;
create trigger sip_dashboard_notify after update on private.factory_dashboard_devices referencing old table as before_devices new table as after_devices for each statement execute function private.factory_dashboard_notify();
create trigger sip_dashboard_notify after insert or update or delete on public.factory_records for each statement execute function private.factory_dashboard_notify();
create trigger sip_dashboard_notify after insert or update or delete on public.employee_rfid_scan_events for each statement execute function private.factory_dashboard_notify();
create trigger sip_dashboard_notify after insert or update or delete on public.factory_production_work for each statement execute function private.factory_dashboard_notify();
create trigger sip_dashboard_notify after insert or update or delete on public.factory_screen_work for each statement execute function private.factory_dashboard_notify();
create trigger sip_dashboard_notify after insert or update or delete on public.factory_screen_work_items for each statement execute function private.factory_dashboard_notify();
create trigger sip_dashboard_notify after insert or update or delete on public.employees for each statement execute function private.factory_dashboard_notify();
commit;
