const groups = new Set(['สกรีน', 'ผลิต', 'ขนส่ง', 'ออฟฟิศ']);
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : '';
const calendarDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : '';
};

export function readNotificationTarget(hash = '') {
  const params = new URLSearchParams(String(hash).split('?')[1] || '');
  const date = calendarDate(params.get('date'));
  return {reportId: uuid(params.get('report')), reportRequested: params.has('report'), leaveId: uuid(params.get('leave')), group: groups.has(params.get('group')) ? params.get('group') : '', date, month: date.slice(0, 7)};
}

// Keep only parameters consumed by these pages after an allowed, same-path
// session check. Never transfer a target onto a permission/login redirect.
export function notificationRouteWithTarget(hash, path) {
  const target = readNotificationTarget(hash);
  const params = new URLSearchParams();
  if (['/employee/leave', '/executive/leave'].includes(path) && target.leaveId) params.set('leave', target.leaveId);
  if (['/employee/reports', '/executive/reports'].includes(path) && target.reportId) params.set('report', target.reportId);
  if (['/employee/calendar', '/executive/calendar'].includes(path)) {
    if (target.group) params.set('group', target.group);
    if (target.date) params.set('date', target.date);
  }
  return '#' + path + (params.size ? '?' + params : '');
}

export function resolveNotificationRoute(route, row, context) {
  const role = context?.user?.role || context?.role;
  const manager = ['admin', 'executive'].includes(role);
  const workspace = manager ? 'executive' : 'employee';
  const data = row?.data && typeof row.data === 'object' ? row.data : {};
  if (['leave_submitted', 'leave_approved', 'leave_rejected', 'leave_cancelled'].includes(row?.kind)) {
    const id = uuid(data.leave_id);
    return '#/' + workspace + '/leave' + (id ? '?leave=' + encodeURIComponent(id) : '');
  }
  if (row?.kind === 'calendar') {
    const params = new URLSearchParams();
    if (groups.has(data.group)) params.set('group', data.group);
    const date = calendarDate(data.date) || (Array.isArray(data.entries) ? data.entries.map(item => calendarDate(item?.date)).find(Boolean) : '');
    if (date) params.set('date', date);
    return '#/' + workspace + '/calendar' + (params.size ? '?' + params : '');
  }
  if (row?.kind === 'attendance_scan') return '#/' + workspace + '/attendance';
  if (['daily_report', 'weekly_report'].includes(row?.kind)) {
    const id = uuid(row?.id);
    return '#/' + (role === 'executive' ? 'executive' : 'employee') + '/reports' + (id ? '?report=' + encodeURIComponent(id) : '');
  }
  if (row?.kind === 'registration') return manager ? '#/' + (role === 'admin' ? 'admin' : 'executive') + '/registration-requests' : '#/notifications';
  // Only exact internal destinations are accepted for older, unclassified rows.
  const allowed = new Set(['#/notifications', '#/employee/leave', '#/employee/calendar', '#/employee/reports']);
  if (manager) ['#/executive/leave', '#/executive/calendar', '#/executive/reports', '#/executive/registration-requests'].forEach(value => allowed.add(value));
  if (role === 'admin') allowed.add('#/admin/registration-requests');
  return allowed.has(route) ? route : '#/notifications';
}
