-- LOCAL CANDIDATE: apply only with release authorization. No employee/RLS changes.
-- The relay holds ciphertext, never a LINE token or Supabase session in plaintext.
create table private.factory_login_transfers (
 id uuid primary key, reader_hash text not null, writer_hash text not null,
 public_key jsonb not null, payload jsonb,
 expires timestamptz not null default (clock_timestamp()+interval '5 minutes')
);
alter table private.factory_login_transfers enable row level security;
revoke all on private.factory_login_transfers from public,anon,authenticated;
create or replace function public.factory_login_transfer(
 p_action text,p_id uuid,p_reader text default null,p_writer text default null,
 p_key jsonb default null,p_payload jsonb default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.factory_login_transfers; result jsonb;
begin
 if p_action='create' then
   if p_reader is null or p_writer is null or p_reader !~ '^[0-9a-f]{64}$' or p_writer !~ '^[0-9a-f]{64}$'
     or p_key is null or p_key->>'kty' is distinct from 'RSA' or p_key->>'e' is distinct from 'AQAB'
     or length(p_key->>'n') is distinct from 512 or p_key ? 'd' or length(p_key::text)>1200 then
     raise exception 'invalid transfer';
   end if;
   perform pg_catalog.pg_advisory_xact_lock(133448);
   delete from private.factory_login_transfers where expires<=clock_timestamp();
   if (select count(*) from private.factory_login_transfers)>=1000 then raise exception 'transfer capacity'; end if;
   insert into private.factory_login_transfers(id,reader_hash,writer_hash,public_key)
     values(p_id,p_reader,p_writer,p_key) returning expires into r.expires;
   return jsonb_build_object('expires',r.expires);
 end if;
 select * into r from private.factory_login_transfers where id=p_id and expires>clock_timestamp() for update;
 if not found then return '{}'::jsonb; end if;
 if p_action in ('describe','send') and length(p_writer)=64
   and r.writer_hash=encode(sha256(convert_to(p_writer,'UTF8')),'hex') then
   if p_action='describe' and r.payload is null then return jsonb_build_object('key',r.public_key); end if;
   if p_action='send' and r.payload is null and p_payload->>'v'='1'
     and length(p_payload::text) between 100 and 18000 then
     update private.factory_login_transfers set payload=p_payload where id=p_id;
     return '{"sent":true}'::jsonb;
   end if;
 elsif p_action='receive' and length(p_reader)=64
   and r.reader_hash=encode(sha256(convert_to(p_reader,'UTF8')),'hex') then
   if r.payload is null then return '{"pending":true}'::jsonb; end if;
   result=jsonb_build_object('payload',r.payload);
   delete from private.factory_login_transfers where id=p_id;
   return result;
 end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.factory_login_transfer(text,uuid,text,text,jsonb,jsonb) from public;
grant execute on function public.factory_login_transfer(text,uuid,text,text,jsonb,jsonb) to anon,authenticated;
