const statuses = {pending:'รออนุมัติ', approved:'อนุมัติแล้ว', rejected:'ไม่อนุมัติ', cancelled:'ยกเลิกแล้ว'};
const periods = {full:'เต็มวัน', morning:'ครึ่งวันเช้า', afternoon:'ครึ่งวันบ่าย', none:'ไม่ลา'};
export const notificationStatus = value => Object.hasOwn(statuses, value) ? statuses[value] : String(value ?? '—');
export const notificationPeriod = value => Object.hasOwn(periods, value) ? periods[value] : String(value ?? '—');
