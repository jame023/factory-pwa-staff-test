import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const root=process.env.SIP_SOURCE_ROOT||path.resolve(import.meta.dirname,'..');
const plain=s=>s.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
function exportsFrom(file,context={}){const source=fs.readFileSync(path.join(root,file),'utf8'),names=[...source.matchAll(/export\s+(?:(?:async\s+)?function|const|let)\s+(\w+)/g)].map(m=>m[1]);return vm.runInNewContext('(function(){'+plain(source)+';return {'+names.join(',')+'};})()',{URLSearchParams,Date,Set,Map,...context});}
const destination=exportsFrom('js/notification-destination.js');
const id='00000000-0000-4000-8000-000000000001';

test('login return retains validated leave/calendar targets and rejects external paths',()=>{
 const policy=exportsFrom('js/route-policy.js',destination);
 assert.equal(policy.safeReturnRoute('#/executive/leave?leave='+id),'/executive/leave?leave='+id);
 const route=policy.safeReturnRoute('#/employee/calendar?group='+encodeURIComponent('ออฟฟิศ')+'&date=2026-12-02');
 assert.ok(route);const params=new URLSearchParams(route.split('?')[1]);assert.equal(params.get('group'),'ออฟฟิศ');assert.equal(params.get('date'),'2026-12-02');
 assert.equal(policy.safeReturnRoute('/employee/leave?leave=bad&extra=bad'),'/employee/leave');
 for(const bad of ['https://evil.invalid/','//evil.invalid/','/%65mployee/leave','/employee\\leave','/login?leave='+id])assert.equal(policy.safeReturnRoute(bad),null);
});

test('report notification preserves its immutable inbox reference through login and guard',()=>{
 const route=destination.resolveNotificationRoute('#/notifications',{id,kind:'daily_report',data:{from:'2026-12-01',to:'2026-12-01'}},{user:{role:'admin'}});
 assert.equal(new URLSearchParams(route.split('?')[1]).get('report'),id);
 const policy=exportsFrom('js/route-policy.js',destination),returned=policy.safeReturnRoute(route);
 assert.equal(new URLSearchParams(returned.split('?')[1]).get('report'),id);
 assert.equal(destination.notificationRouteWithTarget('#'+returned,returned.split('?')[0]),'#'+returned);
});

test('inbox event details translate leave statuses and periods into Thai',()=>{
 const helpers=fs.existsSync(path.join(root,'js/notification-display.js'))?exportsFrom('js/notification-display.js'):{};
 const source=plain(fs.readFileSync(path.join(root,'pages/notifications/index.js'),'utf8'));
 const context=vm.createContext({e:String,Date,Intl,...destination,...helpers});vm.runInContext(source,context);
 for(const [status,label]of [['pending','รออนุมัติ'],['approved','อนุมัติแล้ว'],['rejected','ไม่อนุมัติ'],['cancelled','ยกเลิกแล้ว']])assert.match(context.eventDetails({data:{status}}),new RegExp(label));
 for(const [period,label]of [['morning','ครึ่งวันเช้า'],['afternoon','ครึ่งวันบ่าย'],['full','เต็มวัน']])assert.match(context.eventDetails({data:{period}}),new RegExp(label));
});

test('stored reports retain their source period and reject missing or inconsistent snapshots',()=>{
 const {notificationReport}=exportsFrom('js/notification-report.js');
 const row={kind:'weekly_report',data:{from:'2026-11-30',to:'2026-12-06',report:{source:{from:'2026-11-30',to:'2026-12-06',asOf:'2026-12-06T11:00:00Z'},categories:{attendance:{present:18,late:2}}}}};
 const result=notificationReport(row);assert.equal(result.source.from,'2026-11-30');assert.equal(result.source.to,'2026-12-06');assert.equal(result.categories.attendance.present,18);assert.equal(result.categories.leave,undefined);
 for(const bad of [{kind:'calendar',data:row.data},{kind:'daily_report',data:row.data},{kind:'weekly_report',data:{}},{...row,data:{...row.data,from:'2026-11-29'}}])assert.throws(()=>notificationReport(bad));
});

test('report detail lookup uses only a validated ID and the signed-in no-store request',async()=>{
 const calls=[];
 const client=exportsFrom('js/notification-client.js',{SUPABASE_URL:'https://example.invalid',SUPABASE_PUBLISHABLE_KEY:'public-test-key',getSupabaseLineAccessToken:()=> 'test-token',AbortSignal,fetch:async(url,init)=>{calls.push({url,init});return Response.json([{id,kind:'daily_report',data:{}}]);}});
 const row=await client.readNotificationReport(id);assert.equal(row.id,id);assert.equal(calls.length,1);
 const params=new URL(calls[0].url).searchParams;assert.equal(params.get('id'),'eq.'+id);assert.equal(params.get('kind'),'in.(daily_report,weekly_report)');assert.equal(params.get('limit'),'1');assert.equal(calls[0].init.cache,'no-store');assert.equal(calls[0].init.headers.Authorization,'Bearer test-token');assert.equal(calls[0].init.method,undefined);
 await assert.rejects(client.readNotificationReport('bad'));assert.equal(calls.length,1);
});

test('missing or forbidden report records never substitute another report',async()=>{
 for(const reply of [[],[{id:'00000000-0000-4000-8000-000000000099'}]]){
  const client=exportsFrom('js/notification-client.js',{SUPABASE_URL:'https://example.invalid',getSupabaseLineAccessToken:()=> 'test-token',SUPABASE_PUBLISHABLE_KEY:'public-test-key',AbortSignal,fetch:async()=>Response.json(reply)});
  await assert.rejects(client.readNotificationReport(id),/ไม่พบรายงาน/);
 }
 const client=exportsFrom('js/notification-client.js',{SUPABASE_URL:'https://example.invalid',getSupabaseLineAccessToken:()=>null,SUPABASE_PUBLISHABLE_KEY:'public-test-key',AbortSignal,fetch:()=>assert.fail('no request without session')});await assert.rejects(client.readNotificationReport(id),/SESSION_EXPIRED/);
});

test('executive menus omit employee data-entry routes that the page router cannot open',()=>{
 const policy=exportsFrom('js/route-policy.js',destination);
 const context={authenticated:true,active:true,employee_id:'self',groups:['สกรีน','ผลิต'],selected_group:'สกรีน',session_expires_at:new Date(Date.now()+3600000).toISOString()};
 for(const route of ['/employee/screen/data','/employee/production-data','/employee/production/work-session']){
  assert.equal(policy.routeDecision({...context,role:'executive'},route).allowed,false);
  assert.equal(policy.routeDecision({...context,role:'employee'},route).allowed,true);
  assert.equal(policy.routeDecision({...context,role:'admin'},route).allowed,true);
 }
 assert.equal(policy.routeDecision({...context,role:'executive'},'/executive/production').allowed,true);
 assert.equal(policy.routeDecision({...context,role:'executive'},'/executive/production-record').allowed,true);
});
