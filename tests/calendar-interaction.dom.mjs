import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom');
const base=path.resolve(import.meta.dirname,'..');
const plain=s=>s.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
const settle=()=>new Promise(setImmediate);
function environment(){
 const dom=new JSDOM('<main id="root" data-leave-calendar-month="2026-12"><section data-leave-calendar></section></main>',{url:'https://example.invalid/#/executive/calendar'});
 const w=dom.window,root=w.document.getElementById('root'),controller=new w.AbortController(),writes=[],toasts=[];
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 const auth={authenticated:true,employee_id:'one',session_id:'session-1',permissions_version:'v1',groups:['ออฟฟิศ'],selected_group:'ออฟฟิศ'};
 const scope=vm.createContext({window:w,document:w.document,Node:w.Node,location:w.location,URL,URLSearchParams,Date,Intl,Set,Map,
  APP_MODE:'supabase-line',getAuthContext:()=>Object.freeze({...auth,groups:[...auth.groups]}),canManage:role=>['executive','admin'].includes(role),mockLiveEnabled:false,
  readNotificationTarget:()=>({month:'2026-12',group:'ออฟฟิศ'}),normalizeRoute:()=>'/executive/calendar',canonicalGroup:g=>g,
  createDraftControls:async()=>({mount(){},reconcile:async()=>true}),requireOnlineAction:()=>true,confirmAction:async()=>true,isStatusModalOpen:()=>false,
  summarizeCalendarChanges:async()=>{},leaveApi:{readApprovedLeaveCalendar:async()=>[]},
  calendarApi:{readCalendar:async()=>({groups:['ออฟฟิศ','สกรีน'],entries:[],approvedLeaves:[]}),saveCalendarDays:async entries=>{writes.push(JSON.parse(JSON.stringify(entries)));return entries.map((entry,i)=>({id:'saved-'+i,...entry}));}}});
 function run(file,names){return vm.runInContext('(function(){'+plain(fs.readFileSync(path.join(base,file),'utf8'))+';return {'+names+'};})()',scope,{filename:file});}
 Object.assign(scope,run('js/utils.js','escapeHtml,thaiDate'));
 scope.bangkokToday=()=> '2026-12-03';
 Object.assign(scope,run('js/app-update-guard.js','registerAppUpdateProtection,readAppUpdateState'));
 Object.assign(scope,run('components/detail-dialog.js','openDetailDialog'));
 Object.assign(scope,run('components/calendar-day-picker.js','openCalendarDayPicker'));
 Object.assign(scope,run('components/approved-leave-details.js','showApprovedLeaveDetails'));
 const context={signal:controller.signal,workspace:'executive',user:{role:'admin',groups:['ออฟฟิศ']},showToast:(...args)=>toasts.push(args)};
 return {dom,w,root,controller,auth,scope,context,run,writes,toasts,close(){controller.abort();dom.window.close();}};
}
async function approved(h){h.run('pages/leave/approved-calendar.js','mountApprovedLeaveCalendar').mountApprovedLeaveCalendar(h.root,h.context);await settle();}
async function work(h){await h.run('pages/calendar/index.js','render').render(h.root,h.context);}
function change(h,selector,value){const el=h.root.querySelector(selector);assert.ok(el,selector);if(el.dataset.dayType){el.click();h.w.document.querySelector('[data-calendar-type="'+value+'"]').click();}else{el.value=value;el.dispatchEvent(new h.w.Event('change',{bubbles:true}));}}
const approvedRow={date:'2026-12-04',employee:'สมชาย',group:'สกรีน',period:'morning',reason:'PRIVATE REASON',attachments:['PRIVATE IMAGE']};

test('empty approved calendar still shows every December date under the correct weekdays',async()=>{
 const h=environment();await approved(h);
 const grid=h.root.querySelector('.leave-calendar-grid');
 assert.equal(grid.querySelectorAll('[data-leave-day]').length,31);
 assert.equal([...grid.children].indexOf(grid.querySelector('[data-leave-day]')),9); // 7 weekday headings + Sunday/Monday padding
 assert.equal(grid.querySelector('[data-leave-day="2026-12-31"] [data-leave-date]').textContent,'31');
 assert.equal(grid.querySelectorAll('[data-approved-person]').length,0);
 assert.match(h.root.querySelector('.leave-calendar-details').textContent,/ไม่มีผู้ได้รับอนุมัติลา/);h.close();
});

test('month controls preserve a real date grid for leap February, normal February and year rollover',async()=>{
 const h=environment();await approved(h);
 change(h,'#leave-calendar-month','2024-02');await settle();assert.equal(h.root.querySelectorAll('[data-leave-day]').length,29);
 change(h,'#leave-calendar-month','2025-02');await settle();assert.equal(h.root.querySelectorAll('[data-leave-day]').length,28);
 change(h,'#leave-calendar-month','2026-12');await settle();h.root.querySelector('[data-month-next]').click();await settle();
 assert.equal(h.root.querySelector('#leave-calendar-month').value,'2027-01');assert.equal(h.root.querySelectorAll('[data-leave-day]').length,31);
 h.root.querySelector('[data-month-prev]').click();await settle();assert.equal(h.root.querySelector('#leave-calendar-month').value,'2026-12');h.close();
});

test('approved names live inside their dates, respect group filtering and open summary details without private fields',async()=>{
 const h=environment();h.scope.leaveApi.readApprovedLeaveCalendar=async()=>[approvedRow,{...approvedRow,employee:'อื่น',group:'ออฟฟิศ',period:'afternoon'}];await approved(h);
 const day=h.root.querySelector('[data-leave-day="2026-12-04"]');assert.equal(day.querySelectorAll('[data-approved-person]').length,2);
 const name=day.querySelector('[data-approved-person]');name.focus();name.click();
 const dialog=h.w.document.querySelector('dialog');assert.ok(dialog.open);assert.match(dialog.textContent,/สมชาย/);assert.match(dialog.textContent,/ครึ่งวันเช้า/);
 assert.match(dialog.textContent,/อนุมัติแล้ว/);assert.doesNotMatch(dialog.textContent,/PRIVATE/);
 dialog.querySelector('button').click();assert.equal(h.w.document.activeElement,name);
 change(h,'#leave-calendar-group','ออฟฟิศ');assert.equal(h.root.querySelectorAll('.leave-calendar-grid [data-approved-person]').length,1);
 assert.equal(h.root.querySelectorAll('[data-leave-day]').length,31);
 change(h,'#leave-calendar-group','ผลิต');assert.equal(h.root.querySelectorAll('.leave-calendar-grid [data-approved-person]').length,0);
 assert.equal(h.root.querySelectorAll('[data-leave-day]').length,31);h.close();
});

test('approved names are escaped, repeated summaries deduplicated, and nonexistent dates ignored',async()=>{
 const h=environment(),row={...approvedRow,employee:'<img src=x onerror=alert(1)>'};
 h.scope.leaveApi.readApprovedLeaveCalendar=async()=>[row,row,{...row,date:'2026-12-32'},{...row,date:'2026-11-30'}];await approved(h);
 assert.equal(h.root.querySelectorAll('.leave-calendar-grid [data-approved-person]').length,1);assert.equal(h.root.querySelectorAll('img').length,0);
 h.root.querySelector('[data-approved-person]').click();assert.equal(h.w.document.querySelectorAll('dialog img').length,0);
 assert.match(h.w.document.querySelector('dialog').textContent,/<img/);h.close();
});

test('a later month response wins over an older request, including an empty month',async()=>{
 const h=environment(),pending=[];h.scope.leaveApi.readApprovedLeaveCalendar=month=>new Promise(resolve=>pending.push({month,resolve}));
 await approved(h);change(h,'#leave-calendar-month','2027-01');assert.equal(pending.length,2);
 pending[1].resolve([]);await settle();assert.equal(h.root.querySelector('[data-leave-day]').dataset.leaveDay,'2027-01-01');
 pending[0].resolve([approvedRow]);await settle();assert.equal(h.root.querySelector('[data-leave-day]').dataset.leaveDay,'2027-01-01');
 assert.equal(h.root.querySelectorAll('[data-approved-person]').length,0);h.close();
});

test('leaving the page closes a leave summary and ignores late calendar responses',async()=>{
 const h=environment();h.scope.leaveApi.readApprovedLeaveCalendar=async()=>[approvedRow];await approved(h);
 h.root.querySelector('[data-approved-person]').click();assert.ok(h.w.document.querySelector('dialog'));
 let release;h.scope.leaveApi.readApprovedLeaveCalendar=()=>new Promise(resolve=>{release=resolve;});h.root.querySelector('[data-refresh-calendar]').click();
 h.controller.abort();assert.equal(h.w.document.querySelector('dialog'),null);const html=h.root.innerHTML;
 release([]);await settle();assert.equal(h.root.innerHTML,html);h.close();
});

test('changing a workday directly stages the day and color without selecting dates or sending writes',async()=>{
 const h=environment();await work(h);
 assert.equal(h.root.querySelectorAll('[data-day-type]').length,31);assert.equal(h.root.querySelector('[data-stage]'),null);
 change(h,'[data-day-type="2026-12-04"]','ครึ่งวัน');
 assert.ok(h.root.querySelector('[data-calendar-day="2026-12-04"]').classList.contains('calendar-status-half'));
 change(h,'[data-day-type="2026-12-05"]','หยุด');
 assert.ok(h.root.querySelector('[data-calendar-day="2026-12-05"]').classList.contains('calendar-status-holiday'));
 assert.ok(h.root.querySelector('[data-calendar-day="2026-12-06"]').classList.contains('calendar-status-full'));
 assert.equal(h.scope.readAppUpdateState().dirty,true);assert.equal(h.writes.length,0);
 assert.ok(h.root.querySelector('[data-save]').compareDocumentPosition(h.root.querySelector('.work-calendar-grid'))&h.w.Node.DOCUMENT_POSITION_FOLLOWING);
 h.root.querySelector('[data-save]').click();await settle();await settle();
 assert.deepEqual(h.writes,[[{group:'ออฟฟิศ',date:'2026-12-04',status:'ครึ่งวัน'},{group:'ออฟฟิศ',date:'2026-12-05',status:'หยุด'}]]);h.close();
});

test('bulk edits use the controls above the calendar and saving keeps other groups pending',async()=>{
 const h=environment();await work(h);
 h.root.querySelector('[data-date="2026-12-07"]').click();h.root.querySelector('[data-date="2026-12-08"]').click();
 h.root.querySelector('[data-apply-type="หยุด"]').click();h.root.querySelector('[data-group="สกรีน"]').click();
 change(h,'[data-day-type="2026-12-09"]','ครึ่งวัน');h.root.querySelector('[data-save]').click();await settle();await settle();
 assert.equal(h.writes.length,1);assert.deepEqual(h.writes[0],[{group:'สกรีน',date:'2026-12-09',status:'ครึ่งวัน'}]);
 assert.equal(h.root.querySelector('[data-save]').disabled,true);assert.equal(h.scope.readAppUpdateState().dirty,true);
 h.root.querySelector('[data-group="ออฟฟิศ"]').click();assert.equal(h.root.querySelector('[data-save]').disabled,false);
 assert.equal(h.root.querySelector('[data-day-type="2026-12-07"]').dataset.currentType,'หยุด');h.close();
});

test('work calendar displays approved names without overriding workday color and readonly users cannot edit',async()=>{
 const h=environment();h.scope.normalizeRoute=()=>'/employee/calendar';h.context.workspace='employee';h.context.user.role='employee';
 h.scope.calendarApi.readCalendar=async()=>({groups:['ออฟฟิศ'],entries:[{group:'ออฟฟิศ',date:'2026-12-04',status:'หยุด'}],approvedLeaves:[approvedRow]});
 await work(h);assert.equal(h.root.querySelectorAll('[data-day-type],[data-save],[data-date]').length,0);
 const day=h.root.querySelector('[data-calendar-day="2026-12-04"]');assert.ok(day.classList.contains('calendar-status-holiday'));
 assert.match(day.textContent,/สมชาย/);day.querySelector('[data-work-leave]').click();
 assert.match(h.w.document.querySelector('dialog').textContent,/ครึ่งวันเช้า/);assert.equal(h.writes.length,0);h.close();
});

test('a workday edit cannot be staged using an expired page identity',async()=>{
 const h=environment();await work(h);h.auth.session_id='replacement';
 h.root.querySelector('[data-day-type="2026-12-04"]').click();assert.equal(h.w.document.querySelector('.calendar-day-picker'),null);assert.equal(h.scope.readAppUpdateState().dirty,false);assert.equal(h.writes.length,0);h.close();
});

test('canceling workday save or being offline leaves direct edits pending without writes',async()=>{
 const h=environment();await work(h);change(h,'[data-day-type="2026-12-04"]','หยุด');
 h.scope.confirmAction=async()=>false;h.root.querySelector('[data-save]').click();await settle();
 assert.equal(h.writes.length,0);assert.equal(h.root.querySelector('[data-save]').disabled,false);
 h.scope.requireOnlineAction=()=>false;h.scope.confirmAction=async()=>{assert.fail('offline must stop before confirmation');};
 h.root.querySelector('[data-save]').click();await settle();assert.equal(h.writes.length,0);
 assert.equal(h.root.querySelector('[data-day-type="2026-12-04"]').dataset.currentType,'หยุด');h.close();
});

test('partially saved direct edits retain only failed dates for retry',async()=>{
 const h=environment(),sent=[];await work(h);
 change(h,'[data-day-type="2026-12-04"]','ครึ่งวัน');change(h,'[data-day-type="2026-12-05"]','หยุด');
 h.scope.calendarApi.saveCalendarDays=async entries=>{sent.push(JSON.parse(JSON.stringify(entries)));return {saved:[{entry:entries[0],record:{id:'ok'}}],failed:entries.slice(1)};};
 h.root.querySelector('[data-save]').click();await settle();await settle();assert.equal(sent[0].length,2);
 h.root.querySelector('[data-save]').click();await settle();await settle();assert.equal(sent[1].length,1);
 assert.equal(sent[1][0].date,'2026-12-05');h.close();
});

test('workday edits and date selection preserve horizontal position and focused controls',async()=>{
 const h=environment();await work(h);h.root.querySelector('.calendar-scroll').scrollLeft=82;
 change(h,'[data-day-type="2026-12-05"]','ครึ่งวัน');
 assert.equal(h.root.querySelector('.calendar-scroll').scrollLeft,82);
 assert.equal(h.w.document.activeElement.dataset.dayType,'2026-12-05');
 h.root.querySelector('[data-date="2026-12-12"]').click();assert.equal(h.root.querySelector('.calendar-scroll').scrollLeft,82);
 assert.equal(h.w.document.activeElement.dataset.date,'2026-12-12');h.close();
});

test('approved calendar retains horizontal position on selection, filtering and refresh, and resets for another month',async()=>{
 const h=environment();await approved(h);h.root.querySelector('.calendar-scroll').scrollLeft=82;
 h.root.querySelector('[data-leave-date="2026-12-05"]').click();assert.equal(h.root.querySelector('.calendar-scroll').scrollLeft,82);
 assert.equal(h.w.document.activeElement.dataset.leaveDate,'2026-12-05');
 change(h,'#leave-calendar-group','ผลิต');assert.equal(h.root.querySelector('.calendar-scroll').scrollLeft,82);
 h.root.querySelector('[data-refresh-calendar]').click();await settle();assert.equal(h.root.querySelector('.calendar-scroll').scrollLeft,82);
 change(h,'#leave-calendar-month','2027-01');await settle();assert.equal(h.root.querySelector('.calendar-scroll').scrollLeft,0);h.close();
});

test('day type opens a dismissible picker and canceling keeps the calendar unchanged',async()=>{
 const h=environment();await work(h);const anchor=h.root.querySelector('[data-day-type="2026-12-05"]');
 assert.equal(h.root.querySelectorAll('select[data-day-type]').length,0);anchor.click();
 assert.equal(anchor.getAttribute('aria-expanded'),'true');assert.equal(h.w.document.querySelectorAll('[data-calendar-type]').length,3);
 assert.equal(h.scope.readAppUpdateState().dirty,false);
 h.w.document.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
 assert.equal(h.w.document.querySelector('.calendar-day-picker'),null);assert.equal(h.w.document.activeElement,anchor);
 assert.equal(anchor.dataset.currentType,'เต็มวัน');assert.equal(h.writes.length,0);h.close();
});

test('picker cannot commit after permissions change and is removed when the route aborts',async()=>{
 const h=environment();await work(h);h.root.querySelector('[data-day-type]').click();
 h.auth.permissions_version='changed';h.w.document.querySelector('[data-calendar-type="หยุด"]').click();
 assert.equal(h.scope.readAppUpdateState().dirty,false);assert.equal(h.writes.length,0);assert.equal(h.w.document.querySelector('.calendar-day-picker'),null);
 h.auth.permissions_version='v1';h.root.querySelector('[data-day-type]').click();h.controller.abort();
 assert.equal(h.w.document.querySelector('.calendar-day-picker'),null);h.close();
});

test('picker dismisses on outside click or calendar scrolling and never traps focus',async()=>{
 const h=environment();await work(h);h.root.querySelector('[data-day-type]').click();
 h.root.dispatchEvent(new h.w.Event('pointerdown',{bubbles:true}));assert.equal(h.w.document.querySelector('.calendar-day-picker'),null);
 h.root.querySelector('[data-day-type]').click();h.root.querySelector('.calendar-scroll').dispatchEvent(new h.w.Event('scroll'));
 assert.equal(h.w.document.querySelector('.calendar-day-picker'),null);
 h.root.querySelector('[data-day-type]').click();h.root.querySelector('#calendarMonth').focus();
 assert.equal(h.w.document.querySelector('.calendar-day-picker'),null);assert.equal(h.writes.length,0);h.close();
});
