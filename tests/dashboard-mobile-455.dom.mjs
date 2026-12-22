import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {renderDashboardData,LABELS} from '../js/dashboard-view.js';
const require=createRequire(import.meta.url);
const {JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom');
const base={ok:true,from:'2026-12-01',to:'2026-12-31',today:'2026-12-22',extra:{},rows:[]};
test('responsive labels preserve every column, calendar day controls, statuses and escaped values in all six sections',()=>{
 const row={id:'a',name:'Demo <img src=x onerror=alert(1)>',group:'ผลิต',date:'2026-12-22',label:'Long product identifier 123456789012345678901234567890',quantity:123456.5,unit:'ใบ',checkIn:'08:00',checkOut:'17:00',lateMinutes:0,status:'approved',type:'ลาป่วย',amount:.5,bill:'TEST-001',sender:'Demo sender'};
 for(const section of Object.keys(LABELS)){
  const dom=new JSDOM(renderDashboardData({...base,section,rows:[section==='calendar'?{...row,status:'เต็มวัน'}:row],extra:{recentScans:[{...row,time:'08:00',direction:'เข้า'}]}}));const d=dom.window.document;
  for(const table of d.querySelectorAll('table')){
   const headers=[...table.querySelectorAll('thead th')].map(x=>x.textContent);
   assert.ok(headers.length);for(const tr of table.querySelectorAll('tbody tr')){if(tr.querySelector('.sip-empty'))continue;const tds=[...tr.querySelectorAll('td')];assert.deepEqual(tds.map(x=>x.dataset.label),headers);assert.equal(tds.length,headers.length);assert.ok(tds.every(x=>x.getAttribute('role')==='cell'));}
  }
  if(['calendar','leave'].includes(section)){const day=d.querySelector('[data-calendar-date="2026-12-22"]');assert.ok(day);assert.ok(day.dataset.weekday);assert.equal(day.textContent,'22');assert.equal(d.querySelectorAll('[data-calendar-date]').length,31);}
  assert.equal(d.querySelector('img,script'),null);dom.window.close();
 }
});
