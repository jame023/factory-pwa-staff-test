import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root=process.env.SIP_SOURCE_ROOT||path.resolve(import.meta.dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const policySource=read('js/leave-review-policy.js').replace(/^export\s+/gm,'');
const {isOwnLeaveRequest}=vm.runInNewContext(policySource+';({isOwnLeaveRequest})');
const migration=read('supabase/migrations/20261208070000_factory_leave_self_review_v1_3_442.sql');

function functionDefinition(source,name){
  const start=source.indexOf('CREATE OR REPLACE FUNCTION private.'+name);
  const end=source.indexOf('end; $function$;',start);
  assert.notEqual(start,-1,`${name} is present`);
  assert.notEqual(end,-1,`${name} has a complete body`);
  return source.slice(start,end+'end; $function$;'.length);
}

test('leave review UI identifies both an owner and an Admin submitter as self-review',()=>{
  assert.equal(isOwnLeaveRequest({employeeId:'actor',createdBy:'employee'},'actor'),true);
  assert.equal(isOwnLeaveRequest({employeeId:'employee',createdBy:'actor'},'actor'),true);
  assert.equal(isOwnLeaveRequest({employeeId:'employee',createdBy:'other'},'actor'),false);
  assert.equal(isOwnLeaveRequest({employeeId:'',createdBy:''},''),false);
});

test('both leave workflow RPC phases reject self-review before the role check',()=>{
  const prepare=functionDefinition(migration,'factory_leave_prepare');
  const apply=functionDefinition(migration,'factory_leave_apply');
  for(const [definition,branch] of [[prepare,"if p_operation='review' then"],[apply,"if op.operation='review' then"]]){
    const branchIndex=definition.indexOf(branch);
    const guardIndex=definition.indexOf('if r.owner_id=actor or r.created_by=actor then');
    const roleCheckIndex=definition.indexOf("if not(s->>'role'='admin'");
    assert.ok(branchIndex>=0&&guardIndex>branchIndex&&roleCheckIndex>guardIndex);
    assert.match(definition,/LEAVE_SELF_REVIEW_BLOCKED/);
  }
  assert.equal((migration.match(/LEAVE_SELF_REVIEW_BLOCKED/g)||[]).length,2);
  const previous=read('supabase/migrations/20261125065746_factory_leave_policy_v1_3_408.sql');
  const rollback=read('supabase/rollbacks/20261208070000_factory_leave_self_review_v1_3_442.sql');
  for(const name of ['factory_leave_prepare','factory_leave_apply']){
    const normalize=source=>functionDefinition(source,name).replace(/\r\n/g,'\n');
    assert.equal(normalize(rollback),normalize(previous),`${name} rollback matches the prior function definition`);
  }
});

test('employee leave and Admin leave-detail screens apply the same self-review guard',()=>{
  const leave=read('pages/leave/index.js');
  const legacy=read('pages/leave/legacy.js');
  const manager=read('pages/leave/manager.js');
  const employee=read('pages/leave/employee.js');
  const admin=read('pages/admin/index.js');
  const worker=read('sw.js');
  const domHarness=read('tests/notification-pages.dom.mjs');
  assert.match(leave,/reviewControls\(item,context\.user\.id\)/);
  assert.match(leave,/renderEmployeeLeave\(selfServiceHost, context\)/);
  assert.match(leave,/renderLeaveManager\(reviewHost, context, \{ hideCalendar: true \}\)/);
  assert.match(employee,/data-leave-entitlement/);
  assert.match(manager,/canReview&&!own/);
  assert.match(legacy,/reviewControls\(item,context\.user\.id\)/);
  assert.match(admin,/leaveReviewPanelMarkup\(leaveDetail,context\.user\?\.role,context\.user\?\.id\)/);
  const version=/APP_VERSION\s*=\s*"([^"]+)"/.exec(read('js/config.js'))[1];
  assert.ok(worker.includes('./js/leave-review-policy.js?v='+version));
  assert.match(domHarness,/env\.run\('js\/leave-review-policy\.js'\)/);
  assert.match(domHarness,/user:\{id:selfId,role:'admin'/);
  for(const source of [leave,legacy,admin])assert.match(source,/isOwnLeaveRequest\(/);
});

test('Admin employee leave workspace composes employee self-service with manager review and preserves notices',async()=>{
  const hosts={
    '[data-admin-self-service]':{innerHTML:''},
    '[data-admin-review]':{innerHTML:''},
    '[data-admin-leave-notices]':{innerHTML:''}
  };
  const calls=[];
  const root={innerHTML:'',_leaveCalendarWatcher:{stop(){}},classList:{add(){}},querySelector:selector=>hosts[selector]};
  const context={workspace:'employee',user:{id:'admin-id',role:'admin'},signal:{aborted:false}};
  const scope=vm.createContext({root,context,e:String,
    api:{readLeaveNoticeHistory:async()=>[{title:'Leave notice',body:'Result',mediaPreview:null}]},
    renderLeaveMedia:()=>'<span>media</span>',
    renderEmployeeLeave:async host=>{calls.push('employee');host.innerHTML='<form id="leave-form"><section data-leave-entitlement></section></form>';},
    renderLeaveManager:async(host,_context,options)=>{calls.push(options.hideCalendar?'review-without-duplicate-calendar':'review');host.innerHTML='<div data-review-queue></div>';}
  });
  const source=read('pages/leave/index.js').replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
  const {render}=vm.runInContext(source+';({render})',scope);
  await render(root,context);
  assert.deepEqual(calls,['employee','review-without-duplicate-calendar']);
  assert.match(hosts['[data-admin-self-service]'].innerHTML,/data-leave-entitlement/);
  assert.match(hosts['[data-admin-review]'].innerHTML,/data-review-queue/);
  assert.match(hosts['[data-admin-leave-notices]'].innerHTML,/Leave notice/);
  assert.match(root.innerHTML,/data-admin-self-service[\s\S]*data-admin-review[\s\S]*data-admin-leave-notices/);
});
