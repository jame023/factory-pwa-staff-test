const statuses = {pending:'รออนุมัติ', approved:'อนุมัติแล้ว', rejected:'ไม่อนุมัติ', cancelled:'ยกเลิกแล้ว'};
const periods = {full:'เต็มวัน', morning:'ครึ่งวันเช้า', afternoon:'ครึ่งวันบ่าย', none:'ไม่ลา'};
export const notificationStatus = value => Object.hasOwn(statuses, value) ? statuses[value] : String(value ?? '—');
export const notificationPeriod = value => Object.hasOwn(periods, value) ? periods[value] : String(value ?? '—');

const notificationCategories = {
  daily_report:'report', weekly_report:'report', attendance_scan:'attendance',
  leave_submitted:'leave', leave_approved:'leave', leave_rejected:'leave',
  calendar:'calendar', registration:'registration'
};
const statusTones = {pending:'warning', approved:'success', rejected:'danger', cancelled:'neutral'};
const metricTones = {
  present:'success', approved:'success', completed:'success', goodPacks:'success',
  late:'warning', pending:'warning', inProgress:'warning',
  absent:'danger', rejected:'danger', screenDefects:'danger', productionDefects:'danger', defective:'danger'
};
export const notificationWorkCategory = kind => Object.hasOwn(notificationCategories, kind) ? notificationCategories[kind] : 'general';
export const notificationStatusTone = status => Object.hasOwn(statusTones, status) ? statusTones[status] : 'neutral';
export function notificationMetricTone(key, value) {
  const numeric = (typeof value === 'number' || (typeof value === 'string' && value.trim())) ? Number(value) : NaN;
  return Number.isFinite(numeric) && numeric > 0 && Object.hasOwn(metricTones, key) ? metricTones[key] : 'neutral';
}
