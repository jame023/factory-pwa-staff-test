import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root=process.env.SIP_SOURCE_ROOT||path.resolve(import.meta.dirname,'..');
const plain=source=>source.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
function exportsFrom(file){
  const source=fs.readFileSync(path.join(root,file),'utf8');
  const names=[...source.matchAll(/export\s+(?:(?:async\s+)?function|const|let)\s+(\w+)/g)].map(match=>match[1]);
  return vm.runInNewContext('(function(){'+plain(source)+';return {'+names.join(',')+'};})()');
}

const permissions=exportsFrom('js/permissions.js');

test('Admin receives employee entry and executive management capabilities without changing either role',()=>{
  assert.equal(permissions.canEnterData('employee'),true);
  assert.equal(permissions.canManage('employee'),false);
  assert.equal(permissions.canEnterData('executive'),false);
  assert.equal(permissions.canManage('executive'),true);
  assert.equal(permissions.canEnterData('admin'),true);
  assert.equal(permissions.canManage('admin'),true);
});

test('Admin can open every employee and executive workspace module',()=>{
  const workspaces={
    employee:['attendance','work-session','leave','calendar','delivery','production','production-record','production-work','production-data','production-report','ot','reports','ot-report','notifications'],
    executive:['attendance','work-session','leave','calendar','delivery','production','production-record','production-report','reports','ot','reports-menu','notifications']
  };
  const admin={role:'admin',groups:[]};
  for(const [workspace,modules] of Object.entries(workspaces)){
    for(const module of modules){
      const route=permissions.resolveWorkspaceRoute(`${workspace}/${module}`,'admin');
      assert.equal(route.allowed,true,`${workspace}/${module} should be allowed`);
      assert.equal(route.workspace,workspace);
      assert.equal(permissions.canAccessModule(admin,module),true,`${module} should be available to Admin`);
    }
  }
  assert.equal(permissions.canAccessModule(admin,'devices'),false,'disabled device controls stay disabled');
});

test('Admin can submit and review leave in the employee workspace; employee stays self-service',()=>{
  assert.equal(permissions.usesEmployeeLeaveSelfService('employee','employee'),true);
  assert.equal(permissions.canReviewLeaveWorkspace('employee','employee'),false);
  assert.equal(permissions.usesEmployeeLeaveSelfService('admin','employee'),false);
  assert.equal(permissions.canReviewLeaveWorkspace('admin','employee'),true);
  assert.equal(permissions.canReviewLeaveWorkspace('executive','executive'),true);
  assert.equal(permissions.resolveWorkspaceRoute('executive/leave','admin').allowed,true);
  assert.doesNotThrow(()=>permissions.assertMockPermission('admin','package09.leave.submit'));
  assert.doesNotThrow(()=>permissions.assertMockPermission('admin','package09.leave.review'));
  assert.throws(()=>permissions.assertMockPermission('employee','package09.leave.review'),/สิทธิ์|ผู้บริหาร|Admin/);
});
