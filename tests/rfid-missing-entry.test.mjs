import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const root=path.resolve(import.meta.dirname,'..');
const load=(file,globals={})=>{
 const source=fs.readFileSync(path.join(root,file),'utf8').replace(/^import .*;\r?$/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
 const context=vm.createContext({Intl,Date,Map,Set,...globals});
 vm.runInContext(source,context,{filename:file});
 return context;
};
const utils=load('js/utils.js');
const label=vm.runInContext('attendanceCheckInLabel',utils);
const escapeHtml=vm.runInContext('escapeHtml',utils);
const missing={date:'2026-12-03',name:'TEST',group:'TEST',checkIn:null,checkOut:'17:02:00',entryStatus:'MISSED_IN',attendanceStatus:'MISSED_IN',status:'unrecorded',statusLabel:'ไม่มีเวลาเข้า / อาจลืมสแกนเข้า'};
const globals={attendanceCheckInLabel:label,escapeHtml,thaiDate:x=>x,bangkokToday:()=>missing.date,statCard:(title,value)=>`<div>${title}:${value}</div>`};

test('missing IN display keeps the raw entry timestamp empty',()=>{
 assert.equal(label(missing),'ไม่มีเวลาเข้า / อาจลืมสแกนเข้า');
 assert.equal(missing.checkIn,null);
 assert.equal(label({...missing,checkIn:'07:55:00'}),'07:55:00');
 assert.equal(label({checkIn:null,checkOut:null}),'—');
 assert.equal(label({checkIn:null,checkOut:'17:02:00'}),'—');
});
test('manager mobile and table put the label in the IN field and retain OUT',()=>{
 const app=load('pages/attendance/manager.js',globals);
 const html=app.renderDaily({daily:[missing]},missing.date);
 assert.ok(html.includes('<span>เวลาเข้า</span><strong>ไม่มีเวลาเข้า / อาจลืมสแกนเข้า</strong>'));
 assert.ok(html.includes('<td>ไม่มีเวลาเข้า / อาจลืมสแกนเข้า</td><td>17:02:00</td>'));
 assert.ok(html.includes('<span>เวลาออก</span><strong>17:02:00</strong>'));
});
test('employee history displays the missing-entry label beside IN',()=>{
 const app=load('pages/attendance/index.js',globals);
 const html=app.renderHistory({month:'2026-12',period:'first',history:[missing],summary:{daysWithRecords:1,completeEntries:0,missingCheckOut:0}},{});
 assert.ok(html.includes('เวลาเข้า ไม่มีเวลาเข้า / อาจลืมสแกนเข้า · เวลาออก 17:02:00'));
});
test('home IN card uses the label and shows the actual OUT time',async()=>{
 const app=load('pages/home/index.js',{...globals,APP_MODE:'supabase-line',
  attendanceApi:{readMyAttendance:async()=>missing},workApi:{listWorkSessions:async()=>[]},leaveApi:{listLeaveRequests:async()=>[]},
  canAccessModule:()=>false,appCard:()=>''});
 const root={innerHTML:''};
 await app.render(root,{user:{role:'employee',groups:[]}});
 assert.ok(root.innerHTML.includes('เวลาเข้าของฉัน:ไม่มีเวลาเข้า / อาจลืมสแกนเข้า'));
});
