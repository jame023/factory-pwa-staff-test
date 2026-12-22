import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{PGlite}=require(process.env.SIP_TEST_PGLITE||'@electric-sql/pglite');
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('dedupe preserves item uniqueness, existing rows and rollback; changed index semantics and wrong objects are refused',async()=>{
 const db=new PGlite();try{
  await db.exec("create table public.item_names(item_name text);insert into public.item_names values ('Test');create unique index item_names_name_unique on public.item_names(lower(btrim(item_name)));create unique index item_names_normalized_name_key on public.item_names(lower(btrim(item_name)));");
  await db.exec(read('supabase/changes/dedupe_item_index_1_3_450.sql'));
  assert.equal((await db.query("select to_regclass('public.item_names_normalized_name_key') as idx")).rows[0].idx,null);
  assert.equal((await db.query('select count(*)::int n from public.item_names')).rows[0].n,1);
  await assert.rejects(db.exec("insert into public.item_names values (' test ');"),e=>e.code==='23505');
  await db.exec(read('supabase/changes/dedupe_item_index_1_3_450.sql'));
  await db.exec(read('supabase/rollbacks/dedupe_item_index_1_3_450.sql'));
  assert.ok((await db.query("select to_regclass('public.item_names_normalized_name_key') as idx")).rows[0].idx);
  await db.exec('drop index public.item_names_normalized_name_key;create unique index item_names_normalized_name_key on public.item_names(lower(btrim(item_name))) nulls not distinct;insert into public.item_names values (null)');
  await assert.rejects(db.exec('insert into public.item_names values (null)'),e=>e.code==='23505');
  await assert.rejects(db.exec(read('supabase/changes/dedupe_item_index_1_3_450.sql')),/preflight/);
  await assert.rejects(db.exec('insert into public.item_names values (null)'),e=>e.code==='23505');
  await db.exec('drop index public.item_names_normalized_name_key;create view public.item_names_normalized_name_key as select 1 as n');
  await assert.rejects(db.exec(read('supabase/changes/dedupe_item_index_1_3_450.sql')),/preflight/);
  await db.exec('drop view public.item_names_normalized_name_key;create unique index item_names_normalized_name_key on public.item_names(item_name)');
  await assert.rejects(db.exec(read('supabase/changes/dedupe_item_index_1_3_450.sql')),/preflight/);
  assert.ok((await db.query("select to_regclass('public.item_names_normalized_name_key') as idx")).rows[0].idx);
 }finally{await db.close();}
});
