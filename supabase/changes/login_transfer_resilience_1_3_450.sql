-- Install before the 1.3.450 frontend. Existing 1.3.448/449 clients stay compatible.
-- Network buckets use the gateway's X-Forwarded-For, as documented by Supabase.
-- Missing/malformed addresses share one bounded bucket, never an unlimited bypass.
create table if not exists private.factory_login_start_limits (
 source_hash text not null, created_at timestamptz not null default clock_timestamp()
);
alter table private.factory_login_start_limits enable row level security;
revoke all on private.factory_login_start_limits from public,anon,authenticated;
create index if not exists factory_login_start_limits_source_time on private.factory_login_start_limits(source_hash,created_at);
create index if not exists factory_login_start_limits_time on private.factory_login_start_limits(created_at);

create or replace function public.factory_login_transfer(
 p_action text,p_id uuid,p_reader text default null,p_writer text default null,
 p_key jsonb default null,p_payload jsonb default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 r private.factory_login_transfers; result jsonb; headers jsonb;
 network_address inet; source_key text; now_at timestamptz:=clock_timestamp();
begin
 if p_action='create' then
   if p_reader is null or p_writer is null or p_reader !~ '^[0-9a-f]{64}$' or p_writer !~ '^[0-9a-f]{64}$'
     or p_key is null or p_key->>'kty' is distinct from 'RSA' or p_key->>'e' is distinct from 'AQAB'
     or length(p_key->>'n') is distinct from 512 or p_key ? 'd' or length(p_key::text)>1200 then
     raise exception 'invalid transfer';
   end if;
   begin
     headers:=nullif(current_setting('request.headers',true),'')::jsonb;
     network_address:=nullif(btrim(split_part(headers->>'x-forwarded-for',',',1)),'')::inet;
   exception when invalid_text_representation then network_address:=null;
   end;
   -- Group IPv6 privacy addresses by /64; retain no plaintext IP addresses.
   source_key:=coalesce(case when family(network_address)=6 then network(set_masklen(network_address,64))::text else host(network_address) end,'unknown');
   source_key:=encode(sha256(convert_to(source_key||':factory-login','UTF8')),'hex');
   perform pg_catalog.pg_advisory_xact_lock(133448);
   now_at:=clock_timestamp();
   delete from private.factory_login_transfers where expires<=now_at;
   delete from private.factory_login_start_limits where created_at<=now_at-interval '5 minutes';
   if (select count(*) from private.factory_login_start_limits where source_hash=source_key)>=60
     or (select count(*) from private.factory_login_start_limits)>=10000 then
     raise sqlstate 'PT429' using message='Too many login requests; try again later';
   end if;
   if (select count(*) from private.factory_login_transfers)>=1000 then
     raise sqlstate 'PT429' using message='Login queue is busy; try again later';
   end if;
   insert into private.factory_login_transfers(id,reader_hash,writer_hash,public_key)
     values(p_id,p_reader,p_writer,p_key) returning expires into r.expires;
   insert into private.factory_login_start_limits(source_hash) values(source_key);
   return jsonb_build_object('expires',r.expires);
 end if;
 select * into r from private.factory_login_transfers where id=p_id and expires>clock_timestamp() for update;
 if not found then return '{}'::jsonb; end if;
 if p_action in ('describe','send') and length(p_writer)=64
   and r.writer_hash=encode(sha256(convert_to(p_writer,'UTF8')),'hex') then
   if p_action='describe' then
     return case when r.payload is null then jsonb_build_object('key',r.public_key) else '{"sent":true}'::jsonb end;
   end if;
   if p_action='send' and r.payload is null and p_payload->>'v'='1'
     and length(p_payload::text) between 100 and 18000 then
     update private.factory_login_transfers set payload=p_payload where id=p_id;
     return '{"sent":true}'::jsonb;
   end if;
 elsif p_action in ('receive','receive_retryable','ack') and length(p_reader)=64
   and r.reader_hash=encode(sha256(convert_to(p_reader,'UTF8')),'hex') then
   if p_action='ack' then
     delete from private.factory_login_transfers where id=p_id;
     return '{"acknowledged":true}'::jsonb;
   end if;
   if r.payload is null then return '{"pending":true}'::jsonb; end if;
   result=jsonb_build_object('payload',r.payload);
   -- Legacy clients still consume exactly once. New clients acknowledge after OIDC.
   if p_action='receive' then delete from private.factory_login_transfers where id=p_id; end if;
   return result;
 end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.factory_login_transfer(text,uuid,text,text,jsonb,jsonb) from public;
grant execute on function public.factory_login_transfer(text,uuid,text,text,jsonb,jsonb) to anon,authenticated;
