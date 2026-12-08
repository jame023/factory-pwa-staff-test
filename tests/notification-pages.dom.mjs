// Isolated DOM checks: npm install --prefix /tmp/sip-dom jsdom@26.1.0
// SIP_TEST_DOM=/tmp/sip-dom/node_modules/jsdom/lib/api.js node --test tests/notification-pages.dom.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(import.meta.url);
const {JSDOM}=require(process.env.SIP_TEST_DOM || 'jsdom');
const base=path.resolve(import.meta.dirname,'..');
const plain=s=>s.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
const leaveId='00000000-0000-4000-8000-000000000001';
const selfId='00000000-0000-4000-8000-000000000002';
const row={id:leaveId,employee:'ทดสอบ',employeeId:selfId,createdBy:selfId,group:'ออฟฟิศ',type:'ลากิจ',status:'approved',startDate:'2026-11-30',endDate:'2026-11-30',reason:'ทดสอบรายละเอียด',totalDays:0.5,createdAt:'2026-12-02T02:49:00Z',attachments:[],dates:[{date:'2026-11-30',period:'morning'}]};
function environment(hash,extra={}){
 const dom=new JSDOM('<main id="root"></main>',{url:'https://example.invalid/'+hash});
 const w=dom.window,root=w.document.getElementById('root');
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 w.HTMLElement.prototype.scrollIntoView=function(){};
 w.URL.revokeObjectURL=()=>{};
 const auth={authenticated:true,active:true,employee_id:selfId,role:'admin',main_group:'ออฟฟิศ',groups:['ออฟฟิศ'],selected_group:'ออฟฟิศ'};
 const controller=new w.AbortController();
 let statusOpen=false;
 const scope=vm.createContext({window:w,document:w.document,Node:w.Node,location:w.location,sessionStorage:w.sessionStorage,
  URL:w.URL,URLSearchParams,AbortController:w.AbortController,Date,Intl,Set,Map,console,setTimeout,clearTimeout,queueMicrotask,
  APP_MODE:'supabase-line',getAuthContext:()=>auth,canManage:r=>['admin','executive'].includes(r),mockLiveEnabled:false,
  mountApprovedLeaveCalendar:()=>{},mountLeaveEntitlement:()=>({stop(){},setBlocked(){},unavailable(){},refresh(){}}),leaveEntitlementMonths:()=>[],
  isStatusModalOpen:()=>statusOpen,showStatusModal:()=>{statusOpen=true;return{isOpen:()=>statusOpen,update(){},close(){statusOpen=false;}};},
  createDraftControls:async()=>({mount(){},clear:async()=>true,reconcile:async()=>true}),loadingView:message=>message,...extra});
 function run(file){const source=fs.readFileSync(path.join(base,file),'utf8');const names=[...source.matchAll(/export\s+(?:(?:async\s+)?function|const|let)\s+(\w+)/g)].map(match=>match[1]);Object.assign(scope,vm.runInContext('(function(){'+plain(source)+';return {'+names.join(',')+'};})()',scope,{filename:file}));}
 run('js/utils.js');scope.e=scope.escapeHtml;
 run('js/notification-destination.js');
 run('js/notification-display.js');run('js/notification-report.js');run('js/live-updates.js');run('js/app-update-guard.js');
  const context={workspace:hash.includes('/executive/')?'executive':'employee',user:{id:selfId,role:'admin',groups:['ออฟฟิศ'],selectedGroup:'ออฟฟิศ'},signal:controller.signal,showToast(){}};
 return{dom,w,root,scope,context,auth,run,controller};
}

test('actual inbox markup links legacy leave/calendar rows to different pages and leaves read action intact',async()=>{
 const env=environment('#/notifications',{
 readNotificationInbox:async()=>[
 {id:'one',kind:'leave_submitted',route:'#/notifications',title:'ลา',created_at:'2026-12-02T02:49:00Z',data:{leave_id:leaveId}},
 {id:'two',kind:'calendar',route:'#/notifications',title:'ปฏิทิน',created_at:'2026-12-02T02:47:00Z',data:{group:'ออฟฟิศ',entries:[{date:'2026-11-30'}]}},
 {id:'three',kind:'unknown',route:'javascript:alert(1)',title:'ไม่ทราบ',created_at:'2026-12-02T02:47:00Z'}],
 readDeviceNotificationState:async()=>({supported:false})});
 env.run('pages/notifications/index.js');await env.scope.render(env.root,env.context);
 const links=[...env.root.querySelectorAll('[data-inbox-items] a')];
 assert.equal(links.length,2);assert.equal(links[0].getAttribute('href'),'#/executive/leave?leave='+leaveId);
 assert.equal(links[1].getAttribute('href').split('?')[0],'#/executive/calendar');
 assert.equal(env.root.querySelectorAll('[data-mark-read]').length,3);
 assert.match(env.root.querySelector('[data-notification-id="three"]').textContent,/รายละเอียดแสดงอยู่ในแจ้งเตือนนี้/);
 env.dom.window.close();
});

test('Admin employee workspace shows both leave submission and review actions',async()=>{
 const rendered=[];
 const env=environment('#/employee/leave',{
  api:{readLeaveNoticeHistory:async()=>[]},
  renderEmployeeLeave(host){rendered.push('self-service');host.innerHTML='<form id="leave-form"></form><section data-leave-entitlement></section>';},
  renderLeaveManager(host,context,options={}){rendered.push({review:true,hideCalendar:options.hideCalendar});host.innerHTML='<button data-decision="approved"></button><button data-decision="rejected"></button>';},
  renderLeaveMedia:()=>'',mountApprovedLeaveCalendar:()=>{},
  storedLeaveItems:item=>item.dates.map(day=>({date:day.date,label:'เต็มวัน'})),enumerateLeaveDates:()=>[],
  isLeaveSubmissionOpen:()=>true,LEAVE_WINDOW_MESSAGE:'',requireOnlineAction:()=>true,confirmAction:async()=>false
 });
 env.run('js/permissions.js');
  env.run('js/leave-review-policy.js');
 env.run('pages/leave/index.js');
 await env.scope.render(env.root,env.context);
 assert.deepEqual(rendered,['self-service',{review:true,hideCalendar:true}]);
 assert.ok(env.root.querySelector('#leave-form'),'Admin keeps the full employee leave submission flow');
 assert.ok(env.root.querySelector('[data-leave-entitlement]'),'Admin keeps the employee quota display');
 assert.ok(env.root.querySelector('[data-admin-review] [data-decision="approved"]'),'Admin also gets review actions');
 assert.ok(env.root.querySelector('[data-admin-review] [data-decision="rejected"]'),'Admin can reject requests too');
 assert.ok(env.root.querySelector('[data-admin-leave-notices]'),'existing leave notification history remains available');
 env.dom.window.close();
});

test('inbox distinguishes work categories and statuses while preserving text and actions',async()=>{
 const env=environment('#/notifications',{
 readNotificationInbox:async()=>['pending','approved','rejected','cancelled','unknown'].map((status,index)=>({
 id:'status-'+index,kind:'leave_submitted',route:'#/notifications',title:'การลา',body:'รายละเอียดเดิม',
 created_at:'2026-12-02T02:49:00Z',data:{status,employee_name:'<img src=x onerror=alert(1)>'}})),
 readDeviceNotificationState:async()=>({supported:false})});
 env.run('pages/notifications/index.js');await env.scope.render(env.root,env.context);
 const cards=[...env.root.querySelectorAll('[data-notification-id]')];
 assert.ok(cards.every(card=>card.dataset.workCategory==='leave'));
 assert.deepEqual(cards.map(card=>card.querySelector('[data-status-tone]').dataset.statusTone),['warning','success','danger','neutral','neutral']);
 assert.match(cards[0].textContent,/รออนุมัติ/);assert.match(cards[1].textContent,/อนุมัติแล้ว/);
 assert.match(cards[2].textContent,/ไม่อนุมัติ/);assert.match(cards[3].textContent,/ยกเลิกแล้ว/);
 assert.equal(env.root.querySelector('img'),null,'employee values remain escaped');
 assert.equal(env.root.querySelectorAll('[data-mark-read]').length,5);
 env.dom.window.close();
});

test('snapshot and full report share category and metric meanings without changing counts',async()=>{
 const categories={attendance:{records:3,present:2,late:1,absent:0},leave:{requests:2,approved:1,pending:1,rejected:0},
 calendar:{entries:1,workdays:1,holidays:0},workSessions:{total:2,completed:1,inProgress:1},
 screen:{entries:1,goodPacks:10,screenDefects:2,productionDefects:0},production:{entries:1,quantity:100,defective:3},
 delivery:{entries:1,quantity:1},overtime:{reports:1,employees:1,minutes:90}};
 const report={source:{from:'2026-12-02',to:'2026-12-02',asOf:'2026-12-02T13:50:00Z'},categories};
 const inbox=environment('#/notifications',{readNotificationInbox:async()=>[{id:'summary',kind:'daily_report',route:'#/notifications',title:'สรุป',body:'เดิม',created_at:'2026-12-02T13:50:00Z',data:{report}}],readDeviceNotificationState:async()=>({supported:false})});
 inbox.run('pages/notifications/index.js');await inbox.scope.render(inbox.root,inbox.context);
 const detail=environment('#/employee/reports',{api:{readReport:async()=>report}});
 detail.run('pages/reports/index.js');await detail.scope.render(detail.root,detail.context);
 for(const env of [inbox,detail]){
  const selector=env===inbox?'.notification-report-card':'.report-category-card';
  assert.deepEqual([...env.root.querySelectorAll(selector)].map(card=>card.dataset.workCategory),Object.keys(categories));
  const attendance=env.root.querySelector(selector+'[data-work-category=attendance]');
  assert.equal(attendance.querySelector('[data-metric-tone=warning]').textContent,'1');
  assert.equal(attendance.querySelector('[data-metric-tone=danger]'),null,'zero absence is not an alert');
  assert.match(env.root.querySelector(selector+'[data-work-category=production]').textContent,/100/);
  assert.equal(env.root.querySelector(selector+'[data-work-category=production] [data-metric-tone=danger]').textContent.trim(),env===inbox?'3':'3 ใบ');
  assert.match(env.root.querySelector(selector+'[data-work-category=overtime]').textContent,/01:30/);
  env.dom.window.close();
 }
});

for(const manager of [true,false])test((manager?'manager':'employee')+' calendar opens original month/group without selecting or writing days',async()=>{
 const calls=[];
 const env=environment('#/'+(manager?'executive':'employee')+'/calendar?group='+encodeURIComponent('ออฟฟิศ')+'&date=2026-11-30',{
 calendarApi:{readCalendar:async(month,group)=>{calls.push([month,group]);return{groups:['สกรีน','ออฟฟิศ'],entries:[{group:'ออฟฟิศ',date:'2026-11-30',status:'หยุด'}]};},saveCalendarDays(){assert.fail('opening must never save');}}});
 env.run('js/route-policy.js');env.run('pages/calendar/index.js');await env.scope.render(env.root,env.context);
 assert.deepEqual(calls,[['2026-11',manager?undefined:'ออฟฟิศ']]);
 assert.equal(env.root.querySelector('#calendarMonth').value,'2026-11');
 assert.match(env.root.querySelector('[data-notification-date]').textContent,/30.*หยุด/);
 assert.match(env.root.textContent,/เปิดจากแจ้งเตือน: ออฟฟิศ/);
 assert.equal(env.root.querySelectorAll('[aria-pressed="true"][data-date]').length,0);
 if(manager)assert.equal(env.root.querySelector('[data-save]').disabled,true);
 else assert.equal(env.root.querySelector('[data-save]'),null);
 env.dom.window.close();
});

test('a calendar URL cannot grant membership in another group',async()=>{
 let reads=0;
 const env=environment('#/employee/calendar?group='+encodeURIComponent('ผลิต')+'&date=2026-11-30',{calendarApi:{readCalendar(){reads++;}}});
 env.auth.role='employee';env.context.user.role='employee';
 env.run('js/route-policy.js');env.run('pages/calendar/index.js');await env.scope.render(env.root,env.context);
 assert.equal(reads,0);assert.match(env.root.textContent,/ไม่มีสิทธิ์/);env.dom.window.close();
});

test('manager auto-opens referenced leave outside the pending queue and keeps self-review blocked',async()=>{
 const calls=[];
 const env=environment('#/executive/leave?leave='+leaveId,{api:{readLeaveManagerQueuePage:async()=>({items:[],pending_count:0,total_count:0,has_more:false,available_groups:['ออฟฟิศ']}),readLeaveDetail:async id=>{calls.push(id);return{...row,status:'pending'};}}});
 env.run('js/leave-rules.js');env.run('js/leave-manager-rules.js');env.run('pages/leave/manager.js');
 await env.scope.renderLeaveManager(env.root,env.context);
 assert.deepEqual(calls,[leaveId]);assert.equal(env.root.querySelector('[data-leave-detail-dialog]').open,true);
 assert.match(env.root.querySelector('[data-leave-detail-content]').textContent,/ทดสอบรายละเอียด/);
 assert.equal(env.root.querySelector('[data-decision]'),null);assert.equal(env.root.querySelector('[data-cancel-leave]'),null);
 env.controller.abort();assert.equal(env.root.children.length,0);env.dom.window.close();
});

test('a forbidden linked leave displays an error and offers retry without mutating',async()=>{
 const env=environment('#/executive/leave?leave='+leaveId,{api:{readLeaveManagerQueuePage:async()=>({items:[],pending_count:0,total_count:0,has_more:false,available_groups:['ออฟฟิศ']}),readLeaveDetail:async()=>{throw Object.assign(new Error('ไม่มีสิทธิ์อ่านรายการนี้'),{code:'FORBIDDEN'});}}});
 env.run('js/leave-rules.js');env.run('js/leave-manager-rules.js');env.run('pages/leave/manager.js');
 await env.scope.renderLeaveManager(env.root,env.context);
 assert.match(env.root.querySelector('[data-leave-detail-content]').textContent,/ไม่มีสิทธิ์อ่านรายการนี้/);
 assert.ok(env.root.querySelector('[data-retry-detail]'));env.controller.abort();env.dom.window.close();
});

test('employee opens linked approved leave even when first history page is empty',async()=>{
 const calls=[];
 const env=environment('#/employee/leave?leave='+leaveId,{api:{readLeaveOptions:async()=>({employee_name:'ทดสอบ',employee_id:selfId,server_time:new Date().toISOString(),holidays:[]}),recoverLeaveOperations:async()=>({pending:[],recovered:[]}),readLeaveHistoryPage:async()=>({items:[],has_more:false,total:0}),readLeaveDetail:async id=>{calls.push(id);return row;}}});
 env.run('js/leave-rules.js');env.run('components/detail-dialog.js');env.run('pages/leave/employee.js');
 await env.scope.renderEmployeeLeave(env.root,env.context);
 assert.deepEqual(calls,[leaveId]);assert.equal(env.w.document.querySelector('[data-app-detail-dialog]').open,true);
 assert.match(env.w.document.querySelector('[data-app-detail-dialog]').textContent,/ทดสอบรายละเอียด/);
 assert.equal(env.w.document.querySelector('[data-confirm-cancel]'),null);
 env.controller.abort();assert.equal(env.w.document.querySelector('[data-app-detail-dialog]'),null);env.dom.window.close();
});

for(const action of ['view','edit','cancel'])test('existing employee history '+action+' still reads the selected request without writing',async()=>{
 const calls=[];
 const record={...row,status:'pending',startDate:'2099-12-03',endDate:'2099-12-03',dates:[{date:'2099-12-03',period:'morning'}]};
 const env=environment('#/employee/leave',{api:{readLeaveOptions:async()=>({employee_name:'ทดสอบ',employee_id:selfId,server_time:new Date().toISOString(),holidays:[]}),recoverLeaveOperations:async()=>({pending:[],recovered:[]}),readLeaveHistoryPage:async()=>({items:[record],has_more:false,total:1}),readLeaveDetail:async id=>{calls.push(id);return record;},mutateLeaveRequest(){assert.fail('detail opening must not mutate');}}});
 env.run('js/leave-rules.js');env.run('components/detail-dialog.js');env.run('pages/leave/employee.js');
 await env.scope.renderEmployeeLeave(env.root,env.context);
 const button=env.root.querySelector('[data-'+action+']');assert.ok(button);button.click();await new Promise(setImmediate);
 assert.deepEqual(calls,[leaveId]);
 if(action==='edit'){assert.match(env.root.querySelector('[data-form-title]').textContent,/แก้ไข/);assert.equal(env.root.querySelector('[name=reason]').value,record.reason);}
 else {assert.ok(env.w.document.querySelector('[data-app-detail-dialog]'));assert.equal(Boolean(env.w.document.querySelector('[data-confirm-cancel]')),action==='cancel');}
 env.controller.abort();env.dom.window.close();
});

for(const kind of ['daily_report','weekly_report'])test(kind+' opens the saved period and snapshot without asking for today totals',async()=>{
 const from=kind==='daily_report'?'2026-12-01':'2026-11-23',to=kind==='daily_report'?'2026-12-01':'2026-11-29',reads=[];
 const env=environment('#/employee/reports?report='+leaveId,{readNotificationReport:async id=>{reads.push(id);return{id,kind,data:{from,to,report:{source:{from,to,asOf:to+'T13:50:00Z'},categories:{attendance:{records:18,present:17,late:1,absent:0}}}}};},api:{readReport:()=>assert.fail('must not request current totals')}});
 env.run('pages/reports/index.js');await env.scope.render(env.root,env.context);
 assert.deepEqual(reads,[leaveId]);assert.match(env.root.textContent,new RegExp(env.scope.thaiDate(from)));assert.match(env.root.textContent,/ฉบับรายงานที่บันทึกไว้/);assert.equal(env.root.querySelectorAll('[data-period]').length,0);
 assert.equal(env.root.querySelectorAll('.report-category-card').length,1);assert.ok(env.root.querySelector('a[href="#/employee/reports"]'));
 env.root.querySelector('[data-refresh]').click();await new Promise(setImmediate);assert.deepEqual(reads,[leaveId,leaveId]);env.dom.window.close();
});

test('zero and missing primary counts stay neutral while positive totals keep category color',async()=>{
 const report={source:{from:'2026-12-02',to:'2026-12-02',asOf:'2026-12-02T13:50:00Z'},
 categories:{attendance:{records:0,present:0},calendar:{},production:{entries:'0',quantity:0,defective:0},delivery:{entries:2,quantity:10}}};
 const env=environment('#/employee/reports',{api:{readReport:async()=>report}});
 env.run('pages/reports/index.js');await env.scope.render(env.root,env.context);
 for(const category of ['attendance','calendar','production']){
  const value=env.root.querySelector('[data-work-category='+category+'] .report-category-primary strong');
  assert.equal(value.dataset.primaryCount,'neutral');
  assert.equal(value.textContent,category==='calendar'?'—':'0');
 }
 const positive=env.root.querySelector('[data-work-category=delivery] .report-category-primary strong');
 assert.equal(positive.dataset.primaryCount,'positive');assert.equal(positive.textContent,'2');
 env.dom.window.close();
});

test('report read failure shows retry and never falls back to current totals',async()=>{
 const env=environment('#/employee/reports?report='+leaveId,{readNotificationReport:async()=>{throw new Error('ไม่พบรายงานนี้หรือคุณไม่มีสิทธิ์เปิดรายงาน');},api:{readReport:()=>assert.fail('no fallback to today')}});
 env.run('pages/reports/index.js');await env.scope.render(env.root,env.context);assert.match(env.root.querySelector('[role=alert]').textContent,/ไม่มีสิทธิ์/);assert.ok(env.root.querySelector('[data-retry-summary]'));env.dom.window.close();
});

test('normal report page retains today/week/month controls',async()=>{
 const reads=[],from='2026-12-02',env=environment('#/employee/reports',{api:{readReport:async period=>{reads.push(period);return{source:{from,to:from,asOf:from+'T06:00:00Z'},categories:{attendance:{records:1,present:1}}};}}});
 env.run('pages/reports/index.js');await env.scope.render(env.root,env.context);assert.deepEqual(reads,['today']);assert.equal(env.root.querySelectorAll('[data-period]').length,3);env.root.querySelector('[data-period=week]').click();await new Promise(setImmediate);assert.deepEqual(reads,['today','week']);env.dom.window.close();
});

test('real calendar selected days and hidden staged groups protect updates',async()=>{
 const env=environment('#/executive/calendar',{calendarApi:{readCalendar:async()=>({groups:['ออฟฟิศ','สกรีน'],entries:[]}),saveCalendarDays(){assert.fail('no writes during draft check');}}});
 env.run('js/route-policy.js');env.run('pages/calendar/index.js');await env.scope.render(env.root,env.context);
 assert.equal(env.scope.readAppUpdateState().dirty,false);env.root.querySelector('[data-date]').click();assert.equal(env.scope.readAppUpdateState().dirty,true);
 env.root.querySelector('[data-apply-type="หยุด"]').click();
 env.root.querySelector('[data-group="สกรีน"]').click();assert.equal(env.root.querySelector('[data-save]').disabled,true);assert.equal(env.scope.readAppUpdateState().dirty,true);
 env.controller.abort();assert.equal(env.scope.readAppUpdateState().dirty,false);env.dom.window.close();
});

test('old partial snapshots label missing counts instead of inventing zero',async()=>{
 const env=environment('#/employee/reports?report='+leaveId,{readNotificationReport:async()=>({id:leaveId,kind:'daily_report',data:{from:'2026-12-01',to:'2026-12-01',report:{categories:{attendance:{present:18,late:2}}}}}),api:{readReport:()=>assert.fail('no fallback')}});
 env.run('pages/reports/index.js');await env.scope.render(env.root,env.context);assert.equal(env.root.querySelector('.report-category-primary strong').textContent,'—');assert.match(env.root.textContent,/มาทำงาน18/);env.dom.window.close();
});

test('a private report response cannot paint after the route is aborted',async()=>{
 let finish;const waiting=new Promise(resolve=>finish=resolve),env=environment('#/employee/reports?report='+leaveId,{readNotificationReport:()=>waiting});
 env.run('pages/reports/index.js');const rendering=env.scope.render(env.root,env.context);env.controller.abort();finish({id:leaveId,kind:'daily_report',data:{from:'2026-12-01',to:'2026-12-01',report:{categories:{attendance:{present:18}}}}});await rendering;assert.equal(env.root.querySelector('.report-category-card'),null);env.dom.window.close();
});
