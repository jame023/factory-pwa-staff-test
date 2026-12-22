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
test('attendance selector keeps active employee work groups, excludes admin and executive groups, and preserves old owner',()=>{
 const scope=vm.createContext({});vm.runInContext(plain('pages/admin/index.js'),scope);
 const people=[
  {id:owner,employee_name:'<One>',main_group:'ผลิต',role:'employee',active:true},
  {id:actor,employee_name:'Admin',main_group:'Admin',role:'admin',active:true},
  {id:'executive',employee_name:'Executive',main_group:'ผู้บริหาร',role:'executive',active:true},
  {id:'admin-role',employee_name:'Admin role',role:'admin',main_group:'ผลิต',active:true},
  {id:'missing-role',employee_name:'Unclassified',main_group:'ผลิต',active:true},
  {id:'inactive',employee_name:'Old',main_group:'ผลิต',active:false},
  {id:'legacy-office',employee_name:'Legacy office',main_group:'ออฟฟิต',role:'employee',active:true}
 ];
 const html=scope.attendanceEmployeeField(people,null,value=>String(value).replaceAll('<','&lt;').replaceAll('>','&gt;'));
 assert.ok(html.includes('value="'+owner+'"'));assert.ok(html.includes('&lt;One&gt;'));
 assert.ok(!html.includes('value="'+actor+'"'));assert.ok(!html.includes('value="executive"'));
 assert.ok(!html.includes('value="admin-role"'));assert.ok(!html.includes('value="missing-role"'));assert.ok(!html.includes('value="inactive"'));
 assert.ok(html.includes('value="legacy-office"'),'legacy office spelling remains selectable');
 const old=scope.attendanceEmployeeField(people,{employeeId:'historic',employee:'Historic'},String);
 assert.match(old,/disabled/);assert.match(old,/value="historic" selected/);
});

test('admin employee directory derives roles from active employee group memberships',async()=>{
 const adminWorkgroup='admin-workgroup',executiveWorkgroup='executive-workgroup',noGroup='no-group',mismatchedGroup='mismatched-group',legacyAlias='legacy-alias',legacyMainGroup='legacy-main-group';
 const response=url=>url.pathname.endsWith('/employees')?[
  {id:owner,employee_name:'Worker',main_group:'ผลิต',active:true},
  {id:adminWorkgroup,employee_name:'Admin in work group',main_group:'ผลิต',active:true},
  {id:executiveWorkgroup,employee_name:'Executive in work group',main_group:'ผลิต',active:true},
  {id:actor,employee_name:'Admin',main_group:'Admin',active:true},
  {id:noGroup,employee_name:'Unclassified',main_group:'ผลิต',active:true},
  {id:mismatchedGroup,employee_name:'Mismatched',main_group:'ผลิต',active:true},
  {id:legacyAlias,employee_name:'Legacy alias group',main_group:'ออฟฟิศ',active:true},
  {id:legacyMainGroup,employee_name:'Legacy main group',main_group:'ออฟฟิต',active:true}
 ]:[
  {employee_id:owner,group_name:'ผลิต',active:true},
  {employee_id:adminWorkgroup,group_name:'ผลิต',active:true},{employee_id:adminWorkgroup,group_name:'Admin',active:true},
  {employee_id:executiveWorkgroup,group_name:'ผลิต',active:true},{employee_id:executiveWorkgroup,group_name:'ผู้บริหาร',active:true},
  {employee_id:actor,group_name:'Admin',active:true},
  {employee_id:mismatchedGroup,group_name:'สกรีน',active:true},
  {employee_id:legacyAlias,group_name:'ออฟฟิต',active:true},{employee_id:legacyAlias,group_name:'ออฟฟิศ',active:true},
  {employee_id:legacyMainGroup,group_name:'ออฟฟิต',active:true}
 ];
 const {api,calls}=apiHarness('admin',response);
 const directory=await api.request('package11','records.list',{category:'employees'});
 const roles=new Map(directory.map(person=>[person.id,person.role]));
 assert.equal(roles.get(owner),'employee');assert.equal(roles.get(adminWorkgroup),'admin');
 assert.equal(roles.get(executiveWorkgroup),'executive');assert.equal(roles.get(actor),'admin');assert.equal(roles.get(noGroup),'none');assert.equal(roles.get(mismatchedGroup),'none');assert.equal(roles.get(legacyAlias),'employee');assert.equal(roles.get(legacyMainGroup),'employee');
 const legacy=directory.find(person=>person.id===legacyMainGroup);
 assert.equal(legacy.main_group,'ออฟฟิศ');assert.equal(legacy.group,'ออฟฟิศ');assert.deepEqual(Array.from(legacy.groups),['ออฟฟิศ']);
  const worker=directory.find(person=>person.id===owner);
  assert.equal(worker.name,'Worker');assert.equal(worker.group,'ผลิต');assert.equal(worker.groups.length,1);assert.equal(worker.groups[0],'ผลิต');
 assert.equal(calls.length,2);assert.ok(calls.some(call=>call.url.pathname.endsWith('/employee_groups')));
});

test('attendance SQL accepts the legacy office main-group spelling through an active membership',()=>{
 const sql=fs.readFileSync(new URL('../supabase/changes/admin_attendance_owner.sql',import.meta.url),'utf8');
 assert.match(sql,/candidate\.main_group IN \('ออฟฟิศ','ออฟฟิต','สกรีน','ผลิต','ขนส่ง'\)/);
 assert.match(sql,/candidate\.main_group IN \('ออฟฟิศ','ออฟฟิต'\) AND membership\.group_name IN \('ออฟฟิศ','ออฟฟิต'\)/);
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
