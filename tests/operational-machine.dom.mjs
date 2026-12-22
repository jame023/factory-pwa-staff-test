import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {webcrypto} from 'node:crypto';
const require=createRequire(import.meta.url),{JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom');
const plain=s=>s.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
const source=fs.readFileSync(new URL('../pages/admin/operational-editor.js',import.meta.url),'utf8');
async function setup(id='record-1'){
 const dom=new JSDOM('<main></main>',{url:'https://example.invalid/'}),w=dom.window,calls=[];
 const machines=[{id:'old',machine_name:'Renamed machine',active:false,work_group:'ผลิต'},{id:'other-old',machine_name:'Other inactive',active:false,work_group:'ผลิต'},{id:'active',machine_name:'Active machine',active:true,work_group:'ผลิต'}];
 const record={id,owner_id:'employee',group_name:'ผลิต',updated_at:'2026-12-01T00:00:00Z',payload:{machineId:'old',machine:'Original machine snapshot',date:'2026-12-01',quantity:50,defective:2,note:'Original'}};
 const request=async(module,action,payload)=>{calls.push({action,payload});if(action==='records.options')return {employees:[{id:'employee',name:'Employee',group:'ผลิต',groups:['ผลิต']}],machines,items:[]};if(action==='records.detail')return record;if(action==='records.correct')return {id,owner_id:'employee',audit_verified:true,updated_at:record.updated_at};throw Error(action);};
 const scope=vm.createContext({window:w,document:w.document,location:w.location,sessionStorage:w.sessionStorage,FormData:w.FormData,Option:w.Option,Date,Intl,crypto:webcrypto,request,bangkokToday:()=> '2026-12-07',e:s=>String(s??'').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;'),openDetailDialog:()=>{const element=w.document.createElement('dialog'),content=w.document.createElement('div');element.append(content);w.document.body.append(element);return {content,close:()=>element.remove()};}});
 vm.runInContext(plain(source),scope);
 await scope.openOperationalEditor({category:'production',id,context:{user:{id:'admin'},showToast(){}}});
 return {w,calls,form:w.document.querySelector('form'),close:()=>w.close()};
}
test('editing preserves the original inactive machine and sends its ID with note correction',async()=>{
 const h=await setup();try{
  assert.equal(h.form.elements.machineId.value,'old');
  assert.match(h.form.elements.machineId.selectedOptions[0].textContent,/Original machine snapshot/);
  assert.deepEqual([...h.form.elements.machineId.options].map(x=>x.value),['','old','active']);
  h.form.elements.note.value='Corrected note';h.form.elements.auditReason.value='Correct historical note';
  await h.form.onsubmit({preventDefault(){}});
  const saved=h.calls.find(x=>x.action==='records.correct').payload;
  assert.equal(saved.input.machineId,'old');assert.equal(saved.input.note,'Corrected note');assert.equal(saved.owner,'employee');
 }finally{h.close();}
});
test('new work cannot select an inactive machine',async()=>{
 const h=await setup(null);try{assert.deepEqual([...h.form.elements.machineId.options].map(x=>x.value),['','active']);}finally{h.close();}
});
