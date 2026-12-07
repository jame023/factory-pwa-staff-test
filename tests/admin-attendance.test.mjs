import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const plain=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8').replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
const actor='11111111-1111-4111-8111-111111111111',owner='22222222-2222-4222-8222-222222222222';
function apiHarness(role='admin',response={id:'record',owner_id:owner,audit_verified:true},status=200){
 const calls=[];
 const token='test.'+Buffer.from(JSON.stringify({app_metadata:{role,employee_id:actor}})).toString('base64url')+'.test';
 const scope=vm.createContext({URLSearchParams,atob,decodeURIComponent,Intl,Date,Set,SUPABASE_URL:'https://example.invalid',SUPABASE_PUBLISHABLE_KEY:'test',getSupabaseLineAccessToken:()=>token,
  fetch:async(url,init)=>{calls.push({url:new URL(url),init});return {ok:status>=200&&status<300,status,text:async()=>JSON.stringify(typeof response==='function'?response(new URL(url)):response)};}});
 vm.runInContext(plain('js/screen-history-service.js'),scope);vm.runInContext(plain('js/supabase-app-api.js'),scope);
 return {api:scope.createSupabaseAppApi(),calls};
}
test('attendance selector uses active employee UUIDs even without role/name aliases and preserves old owner',()=>{
 const scope=vm.createContext({});vm.runInContext(plain('pages/admin/index.js'),scope);
 const people=[{id:owner,employee_name:'<One>',active:true},{id:actor,employee_name:'Admin',active:true},{id:'inactive',employee_name:'Old',active:false}];
 const html=scope.attendanceEmployeeField(people,null,value=>String(value).replaceAll('<','&lt;').replaceAll('>','&gt;'));
 assert.ok(html.includes('value="'+owner+'"'));assert.ok(html.includes('&lt;One&gt;'));assert.ok(html.includes('Admin'));assert.ok(!html.includes('value="inactive"'));
 const old=scope.attendanceEmployeeField(people,{employeeId:'historic',employee:'Historic'},String);
 assert.match(old,/disabled/);assert.match(old,/value="historic" selected/);
});

test('definite attendance validation rejection is distinguishable from an unknown transport outcome',async()=>{
 for(const message of ['ATTENDANCE_INPUT_INVALID','ATTENDANCE_TIME_ORDER_INVALID','EMPLOYEE_INVALID']){
  const {api}=apiHarness('admin',{code:'22023',message},400);
  await assert.rejects(api.request('package11','records.save',{category:'attendance',values:{employeeId:owner}}),error=>error.code==='VALIDATION_ERROR');
 }
});
test('attendance saves send employee UUID, optimistic timestamp, reason and retry id to the dedicated RPC',async()=>{
 const {api,calls}=apiHarness();
 const data={category:'attendance',id:null,requestId:'33333333-3333-4333-8333-333333333333',values:{employeeId:owner,employee:'Forged name',date:'2026-12-01',checkIn:'08:05',checkOut:'17:00',lateMinutes:999},reason:'Manual correction'};
 const receipt=await api.request('package11','records.save',data);
 assert.equal(receipt.owner_id,owner);assert.equal(calls.length,1);assert.ok(calls[0].url.pathname.endsWith('/rpc/factory_admin_attendance_save'));
 const body=JSON.parse(calls[0].init.body);assert.equal(body.p_employee_id,owner);assert.notEqual(body.p_employee_id,actor);assert.equal(body.p_request_id,data.requestId);assert.equal(body.p_expected_updated_at,null);assert.equal(body.p_reason,data.reason);
 assert.equal(body.employee,undefined);assert.equal(body.lateMinutes,undefined);
 await api.request('package11','records.save',{...data,id:'record',expectedBefore:{updatedAt:'2026-12-01T00:00:00Z'}});
 assert.equal(JSON.parse(calls[1].init.body).p_expected_updated_at,'2026-12-01T00:00:00Z');
});
test('non-admin and name-only owner input cannot dispatch an attendance write',async()=>{
 for(const role of ['employee','executive']){const {api,calls}=apiHarness(role);await assert.rejects(api.request('package11','records.save',{category:'attendance',values:{employeeId:owner}}),e=>e.code==='PERMISSION_DENIED');assert.equal(calls.length,0);}
 const {api,calls}=apiHarness();await assert.rejects(api.request('package11','records.save',{category:'attendance',values:{employeeId:'Name only'}}),e=>e.code==='VALIDATION_ERROR');assert.equal(calls.length,0);
});
test('screen history reads every range page and retains the 1001st entry',async()=>{
 const {api,calls}=apiHarness('admin',url=>Array.from({length:url.searchParams.get('offset')==='1000'?1:1000},(_,i)=>({id:url.searchParams.get('offset')+'-'+i,category:'screenEntries',owner_id:owner,group_name:'สกรีน',payload:{date:'2026-12-01',enteredPack:1}})));
 const rows=await api.request('package01','screenManual.history',{from:'2026-12-01',to:'2026-12-07'});
 assert.equal(rows.length,1001);assert.equal(rows.reduce((sum,row)=>sum+row.enteredPack,0),1001);assert.equal(calls.length,2);
 for(const call of calls)assert.equal(call.url.searchParams.get('and'),'(payload->>date.gte.2026-12-01,payload->>date.lte.2026-12-07)');
 await assert.rejects(api.request('package01','screenManual.history',{from:'2026-02-30',to:'2026-03-01'}));assert.equal(calls.length,2);
});
