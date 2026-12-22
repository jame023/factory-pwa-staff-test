-- Preserve the unique invariant and refuse unexpected schema/dependencies.
do $$
declare keep pg_catalog.pg_index; duplicate pg_catalog.pg_index;
begin
 perform pg_catalog.set_config('lock_timeout','5s',true);
 -- Keep preflight and DROP atomic against concurrent schema changes.
 lock table public.item_names in access exclusive mode;
 if to_regclass('public.item_names_normalized_name_key') is null then return; end if;
 select * into keep from pg_catalog.pg_index where indexrelid=to_regclass('public.item_names_name_unique');
 select * into duplicate from pg_catalog.pg_index where indexrelid=to_regclass('public.item_names_normalized_name_key');
 if keep.indexrelid is null or duplicate.indexrelid is null or not keep.indisunique or not keep.indisvalid
   or not duplicate.indisunique or not duplicate.indisvalid
   or keep.indnullsnotdistinct is distinct from duplicate.indnullsnotdistinct
   or keep.indnkeyatts<>duplicate.indnkeyatts or keep.indnatts<>duplicate.indnatts
   or keep.indrelid<>duplicate.indrelid or keep.indkey<>duplicate.indkey
   or keep.indclass<>duplicate.indclass or keep.indcollation<>duplicate.indcollation
   or keep.indoption<>duplicate.indoption
   or coalesce(keep.indexprs::text,'')<>coalesce(duplicate.indexprs::text,'')
   or coalesce(keep.indpred::text,'')<>coalesce(duplicate.indpred::text,'') then
   raise exception 'Item index preflight failed';
 end if;
 if exists(select 1 from pg_catalog.pg_depend where refobjid=duplicate.indexrelid)
   or exists(select 1 from pg_catalog.pg_constraint where conindid=duplicate.indexrelid) then
   raise exception 'Duplicate item index has dependencies';
 end if;
 drop index public.item_names_normalized_name_key;
end $$;
