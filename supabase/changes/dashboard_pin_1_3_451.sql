-- SIP 1.3.451 PIN foundation, candidate only. Never run against Main without approval.
-- Existing private schema and extensions.pgcrypto were confirmed in read-only metadata.
begin;
create table private.factory_dashboard_config (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false, pin_verifier text,
 updated_at timestamptz not null default clock_timestamp()
);
insert into private.factory_dashboard_config(singleton) values(true);
create table private.factory_dashboard_devices (
 id uuid primary key default gen_random_uuid(), token_hash text not null unique,
 device_name text not null check(char_length(device_name) between 1 and 80),
 created_at timestamptz not null default clock_timestamp(), last_seen timestamptz not null default clock_timestamp(),
 revoked_at timestamptz
);
create table private.factory_dashboard_attempts (
 source_hash text not null, attempted_at timestamptz not null, failed boolean not null
);
create index factory_dashboard_attempts_time_idx on private.factory_dashboard_attempts(attempted_at);
create table private.factory_dashboard_audit (
 id uuid primary key default gen_random_uuid(), actor uuid not null, action text not null,
 device_id uuid, created_at timestamptz not null default clock_timestamp()
);
alter table private.factory_dashboard_config enable row level security;
alter table private.factory_dashboard_devices enable row level security;
alter table private.factory_dashboard_attempts enable row level security;
alter table private.factory_dashboard_audit enable row level security;
revoke all on private.factory_dashboard_config,private.factory_dashboard_devices,private.factory_dashboard_attempts,private.factory_dashboard_audit from public,anon,authenticated;

-- Internal validator; do not expose to API roles. Serialized with revocation and data checks.
create function private.factory_dashboard_session(p_token text) returns uuid
language plpgsql security definer set search_path='' as $$
declare found_id uuid;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
 perform pg_catalog.pg_advisory_xact_lock(133451);
 select d.id into found_id from private.factory_dashboard_devices d
 cross join private.factory_dashboard_config c
 where c.singleton and c.enabled and d.revoked_at is null and d.created_at>clock_timestamp()-interval '30 days'
 and d.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 if found_id is not null then
   update private.factory_dashboard_devices set last_seen=clock_timestamp()
   where id=found_id and last_seen<clock_timestamp()-interval '30 seconds';
 end if;
 return found_id;
end $$;
revoke all on function private.factory_dashboard_session(text) from public,anon,authenticated;

create function public.factory_dashboard_pin_login(p_pin text,p_device_name text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare cfg private.factory_dashboard_config; source_key text; source_address inet;
 now_at timestamptz; new_token text; new_id uuid; header_values jsonb; is_failed boolean;
begin
 if p_pin is null or p_pin !~ '^[0-9]{6}$' or p_device_name is null
 or char_length(btrim(p_device_name)) not between 1 and 80 then
  return '{"ok":false,"code":"INVALID_INPUT"}'::jsonb;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(133451);
 select * into cfg from private.factory_dashboard_config where singleton;
 if not cfg.enabled or cfg.pin_verifier is null then return '{"ok":false,"code":"DISABLED"}'::jsonb;end if;
 begin
  header_values:=nullif(current_setting('request.headers',true),'')::jsonb;
  source_address:=nullif(btrim(split_part(header_values->>'x-forwarded-for',',',1)),'')::inet;
 exception when others then source_address:=null;
 end;
 -- Network grouping is an extra limiter only. Global limits cannot be bypassed via headers.
 source_key:=encode(sha256(convert_to(coalesce(case when family(source_address)=6 then network(set_masklen(source_address,64))::text else host(source_address) end,'unknown')||':sip-dashboard','UTF8')),'hex');
 now_at:=clock_timestamp();
 delete from private.factory_dashboard_attempts where attempted_at<=now_at-interval '5 minutes';
 if (select count(*) from private.factory_dashboard_attempts where source_hash=source_key and failed)>=5
 or (select count(*) from private.factory_dashboard_attempts where failed)>=30
 or (select count(*) from private.factory_dashboard_attempts)>=60 then
  return '{"ok":false,"code":"RATE_LIMITED"}'::jsonb;
 end if;
 is_failed:=extensions.crypt(p_pin,cfg.pin_verifier) is distinct from cfg.pin_verifier;
 insert into private.factory_dashboard_attempts(source_hash,attempted_at,failed) values(source_key,now_at,is_failed);
 if is_failed then return '{"ok":false,"code":"INVALID_PIN"}'::jsonb;end if;
 if (select count(*) from private.factory_dashboard_devices where revoked_at is null and created_at>clock_timestamp()-interval '30 days')>=1000 then return '{"ok":false,"code":"DEVICE_LIMIT"}'::jsonb;end if;
 new_token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into private.factory_dashboard_devices(token_hash,device_name)
 values(encode(sha256(convert_to(new_token,'UTF8')),'hex'),btrim(p_device_name)) returning id into new_id;
 return jsonb_build_object('ok',true,'token',new_token,'device_id',new_id);
end $$;

create function public.factory_dashboard_pin_status(p_viewer_token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare found_id uuid;
begin
 found_id:=private.factory_dashboard_session(p_viewer_token);
 if found_id is null then return '{"ok":false,"code":"UNAUTHENTICATED"}'::jsonb;end if;
 return jsonb_build_object('ok',true,'device_id',found_id,
 'device_name',(select device_name from private.factory_dashboard_devices where id=found_id));
end $$;

create function public.factory_dashboard_pin_logout(p_viewer_token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare found_id uuid;
begin
 found_id:=private.factory_dashboard_session(p_viewer_token);
 if found_id is not null then update private.factory_dashboard_devices set revoked_at=clock_timestamp() where id=found_id;end if;
 return '{"ok":true}'::jsonb;
end $$;

create function public.factory_dashboard_pin_rename(p_viewer_token text,p_device_name text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare found_id uuid;
begin
 found_id:=private.factory_dashboard_session(p_viewer_token);
 if found_id is null then return '{"ok":false,"code":"UNAUTHENTICATED"}'::jsonb;end if;
 if p_device_name is null or char_length(btrim(p_device_name)) not between 1 and 80 then return '{"ok":false,"code":"INVALID_INPUT"}'::jsonb;end if;
 update private.factory_dashboard_devices set device_name=btrim(p_device_name) where id=found_id;
 return '{"ok":true}'::jsonb;
end $$;

create function public.factory_dashboard_admin(p_action text,p_pin text default null,p_device_id uuid default null,p_device_name text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); cfg private.factory_dashboard_config; device_list jsonb;
begin
 if actor_id is null or not coalesce(public.is_admin(),false) then return '{"ok":false,"code":"FORBIDDEN"}'::jsonb;end if;
 perform pg_catalog.pg_advisory_xact_lock(133451);
 select * into cfg from private.factory_dashboard_config where singleton;
 if p_action='list' then
  select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.device_name,'last_seen',d.last_seen,'revoked_at',d.revoked_at,
   'online',d.revoked_at is null and d.last_seen>clock_timestamp()-interval '2 minutes') order by d.last_seen desc),'[]'::jsonb)
   into device_list from private.factory_dashboard_devices d where d.revoked_at is null and d.created_at>clock_timestamp()-interval '30 days';
  return jsonb_build_object('ok',true,'enabled',cfg.enabled,'configured',cfg.pin_verifier is not null,'devices',device_list);
 elsif p_action='set_pin' then
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then return '{"ok":false,"code":"INVALID_INPUT"}'::jsonb;end if;
  update private.factory_dashboard_config set pin_verifier=extensions.crypt(p_pin,extensions.gen_salt('bf',10)),updated_at=clock_timestamp() where singleton;
  update private.factory_dashboard_devices set revoked_at=clock_timestamp() where revoked_at is null;
  delete from private.factory_dashboard_attempts;
 elsif p_action='enable' then
  if cfg.pin_verifier is null then return '{"ok":false,"code":"PIN_NOT_CONFIGURED"}'::jsonb;end if;
  update private.factory_dashboard_config set enabled=true,updated_at=clock_timestamp() where singleton;
 elsif p_action='disable' then
  update private.factory_dashboard_config set enabled=false,updated_at=clock_timestamp() where singleton;
  update private.factory_dashboard_devices set revoked_at=clock_timestamp() where revoked_at is null;
 elsif p_action='revoke_all' then
  update private.factory_dashboard_devices set revoked_at=clock_timestamp() where revoked_at is null;
 elsif p_action='revoke' then
  update private.factory_dashboard_devices set revoked_at=clock_timestamp() where id=p_device_id and revoked_at is null;
  if not found then return '{"ok":false,"code":"NOT_FOUND"}'::jsonb;end if;
 elsif p_action='rename' then
  if p_device_name is null or char_length(btrim(p_device_name)) not between 1 and 80 then return '{"ok":false,"code":"INVALID_INPUT"}'::jsonb;end if;
  update private.factory_dashboard_devices set device_name=btrim(p_device_name) where id=p_device_id and revoked_at is null;
  if not found then return '{"ok":false,"code":"NOT_FOUND"}'::jsonb;end if;
 else return '{"ok":false,"code":"INVALID_ACTION"}'::jsonb;
 end if;
 insert into private.factory_dashboard_audit(actor,action,device_id) values(actor_id,p_action,case when p_action in ('rename','revoke') then p_device_id else null end);
 return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.factory_dashboard_pin_login(text,text),public.factory_dashboard_pin_status(text),public.factory_dashboard_pin_logout(text),public.factory_dashboard_pin_rename(text,text),public.factory_dashboard_admin(text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.factory_dashboard_pin_login(text,text),public.factory_dashboard_pin_status(text),public.factory_dashboard_pin_logout(text),public.factory_dashboard_pin_rename(text,text) to anon;
grant execute on function public.factory_dashboard_admin(text,text,uuid,text) to authenticated;
commit;
