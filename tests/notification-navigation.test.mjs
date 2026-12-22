import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.env.SIP_SOURCE_ROOT || path.resolve(import.meta.dirname, '..');
const plain = source => source.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm, '').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g, '');
const helpers = {};
const helperFile = path.join(root, 'js/notification-destination.js');
if (fs.existsSync(helperFile)) {
  const context = vm.createContext({URLSearchParams, Date, Set});
  vm.runInContext(plain(fs.readFileSync(helperFile, 'utf8')), context);
  for (const key of ['resolveNotificationRoute', 'readNotificationTarget']) helpers[key] = context[key];
}
const context = vm.createContext({URLSearchParams, Date, Set, ...helpers});
vm.runInContext(plain(fs.readFileSync(path.join(root, 'pages/notifications/index.js'), 'utf8')), context);
const route = (row, role) => context.safeRoute(row.route, row, {user: {role}});
const parse = value => {
  const [pathname, query = ''] = value.split('?');
  return {pathname, query: new URLSearchParams(query)};
};
const leaveId = '00000000-0000-4000-8000-000000000001';

test('legacy leave notifications open the referenced request instead of the inbox', () => {
  for (const kind of ['leave_submitted', 'leave_approved', 'leave_rejected', 'leave_cancelled']) {
    for (const role of ['employee', 'executive', 'admin']) {
      const result = parse(route({kind, route: '#/notifications', data: {leave_id: leaveId}}, role));
      assert.equal(result.pathname, role === 'employee' ? '#/employee/leave' : '#/executive/leave');
      assert.equal(result.query.get('leave'), leaveId);
    }
  }
});

test('a grouped calendar summary opens its group and original date', () => {
  for (const role of ['employee', 'executive', 'admin']) {
    const result = parse(route({kind: 'calendar', route: '#/notifications', data: {
      group: 'ออฟฟิศ', entries: [{date: '2026-12-02', status: 'เต็มวัน'}]
    }}, role));
    assert.equal(result.pathname, role === 'employee' ? '#/employee/calendar' : '#/executive/calendar');
    assert.equal(result.query.get('group'), 'ออฟฟิศ');
    assert.equal(result.query.get('date'), '2026-12-02');
  }
});

test('old calendar routes are resolved without sending a member into management', () => {
  const result = parse(route({kind: 'calendar', route: '#/executive/calendar', data: {group: 'สกรีน', date: '2026-11-30'}}, 'employee'));
  assert.equal(result.pathname, '#/employee/calendar');
  assert.equal(result.query.get('date'), '2026-11-30');
});

test('scan and report notifications retain role-appropriate destinations', () => {
  assert.equal(route({kind: 'attendance_scan', route: '#/notifications'}, 'employee'), '#/employee/attendance');
  assert.equal(route({kind: 'attendance_scan', route: '#/notifications'}, 'admin'), '#/executive/attendance');
  for (const kind of ['daily_report', 'weekly_report']) {
    assert.equal(route({kind, route: '#/notifications'}, 'employee'), '#/employee/reports');
    assert.equal(route({kind, route: '#/notifications'}, 'executive'), '#/executive/reports');
  }
});

test('registration notifications resolve to the authorized management page', () => {
  assert.equal(route({kind: 'registration', route: '#/notifications'}, 'admin'), '#/admin/registration-requests');
  assert.equal(route({kind: 'registration', route: '#/notifications'}, 'executive'), '#/executive/registration-requests');
  assert.equal(route({kind: 'registration', route: '#/admin/registration-requests'}, 'employee'), '#/notifications');
});

test('untrusted stored routes cannot navigate outside the app', () => {
  for (const value of ['https://example.invalid/', '//example.invalid', 'javascript:alert(1)', '#/unknown']) {
    assert.equal(route({kind: 'unknown', route: value}, 'admin'), '#/notifications');
  }
});

test('deep links validate request IDs, real dates and canonical groups', () => {
  const target=helpers.readNotificationTarget('#/employee/leave?leave='+leaveId+'&group='+encodeURIComponent('ออฟฟิศ')+'&date=2026-11-30');
  assert.equal(target.leaveId,leaveId);assert.equal(target.group,'ออฟฟิศ');assert.equal(target.date,'2026-11-30');assert.equal(target.month,'2026-11');
  for(const date of ['2026-02-30','2026-13-01','bad','2026-12-02<script>'])assert.equal(helpers.readNotificationTarget('#/employee/calendar?date='+encodeURIComponent(date)).date,'');
  assert.equal(helpers.readNotificationTarget('#/employee/leave?leave=bad&group=unknown').leaveId,'');
  assert.equal(helpers.readNotificationTarget('#/employee/leave?leave=bad&group=unknown').group,'');
  assert.equal(helpers.readNotificationTarget('#/employee/calendar?date=2028-02-29').date,'2028-02-29');
});

test('invalid row details never become executable query parameters', () => {
  assert.equal(route({kind:'leave_submitted',data:{leave_id:'"><script>alert(1)</script>'}},'employee'),'#/employee/leave');
  assert.equal(route({kind:'calendar',data:{group:'unknown',date:'2026-02-30'}},'employee'),'#/employee/calendar');
});
