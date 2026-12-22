import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkCalendar, summarizeOutput } from '../js/dashboard-data.js';

test('calendar uses existing SIP statuses, all groups, and preserves unconfigured days',()=>{
 const model=createWorkCalendar('2026-12',[
  {date:'2026-12-01',group:'ออฟฟิต',status:'เต็มวัน'},
  {date:'2026-12-01',group:'ผลิต',status:'หยุด'},
  {date:'2026-12-01',group:'สกรีน',status:'ครึ่งวัน'},
 ]);
 assert.equal(model.length,31);
 assert.deepEqual(model[0].groups.map(({group,status})=>[group,status]),[
  ['ออฟฟิศ','เต็มวัน'],['สกรีน','ครึ่งวัน'],['ผลิต','หยุด'],['ขนส่ง',null]
 ]);
 assert.ok(model[1].groups.every(g=>g.status===null));
 assert.deepEqual(createWorkCalendar('2026-12',[], 'ผลิต')[0].groups,[{group:'ผลิต',status:null}]);
});
test('calendar rejects conflicting duplicate rows instead of inventing a status',()=>{
 assert.throws(()=>createWorkCalendar('2026-12',[{date:'2026-12-01',group:'ผลิต',status:'เต็มวัน'},{date:'2026-12-01',group:'ผลิต',status:'หยุด'}]));
 assert.throws(()=>createWorkCalendar('2026-12',[{date:'2026-12-01',group:'ผลิต',status:'other'}]));
});
test('output totals separate true units, retain null/zero distinction and group by machine or item',()=>{
 const result=summarizeOutput([
 {id:'a',date:'2026-12-01',label:'A1',unit:'ใบ',quantity:100},
 {id:'b',date:'2026-12-01',label:'A1',unit:'ใบ',quantity:20},
 {id:'c',date:'2026-12-02',label:'B2',unit:'แพ็ก',quantity:5},
 {id:'d',date:'2026-12-02',label:'B2',unit:'แพ็ก',quantity:0},
 {id:'e',date:'2026-12-03',label:'B2',unit:'แพ็ก',quantity:null},
 ],{from:'2026-12-01',to:'2026-12-03'});
 assert.deepEqual(result.totals.map(({unit,total})=>[unit,total]),[['ใบ',120],['แพ็ก',5]]);
 assert.equal(result.missing,1);assert.equal(result.byDate.find(r=>r.date==='2026-12-03').total,null);
 assert.equal(result.byDate.find(r=>r.date==='2026-12-02').total,5);
 assert.equal(result.byLabel.find(r=>r.label==='B2').total,5);
});
test('out-of-period, invalid, duplicate and unknown-unit data is rejected',()=>{
 const range={from:'2026-12-01',to:'2026-12-02'},valid={id:'a',date:'2026-12-01',label:'A1',unit:'ใบ',quantity:1};
 for(const rows of [[{...valid,date:'2026-12-03'}],[{...valid,quantity:-1}],[valid,valid],[{...valid,unit:''}]])assert.throws(()=>summarizeOutput(rows,range));
});
