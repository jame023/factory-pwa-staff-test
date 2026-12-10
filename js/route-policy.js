import { notificationRouteWithTarget } from './notification-destination.js?v=1.3.447';
// Display/navigation policy only. Data access remains enforced by Supabase RLS/RPC.
export const canonicalGroup = value => value === 'ออฟฟิต' ? 'ออฟฟิศ' : value;
const entries = [
  ['/', 'หน้าหลัก', 'public'], ['/login','เข้าสู่ระบบ','public'], ['/login/line','LINE Login','public'],
  ['/register','ลงทะเบียน','public'], ['/register/status','สถานะลงทะเบียน','public'],
  ['/not-found','ไม่พบหน้าที่ต้องการ','public'], ['/unauthorized','ไม่มีสิทธิ์เข้าหน้านี้','public'], ['/account-blocked','บัญชีถูกระงับ','public'],
  ['/notifications','แจ้งเตือนระบบงาน','member'],
  ['/employee','พื้นที่พนักงาน','member'], ['/employee/home','หน้าหลักพนักงาน','member'],
  ['/employee/profile','ข้อมูลของฉัน','member'], ['/employee/select-group','เลือกพื้นที่ทำงาน','member'],
  ['/employee/attendance','เวลาของฉัน','member'], ['/employee/leave','การลา','member'],
  ['/employee/calendar','ปฏิทิน','member'], ['/employee/ot','OT','ot'], ['/employee/reports','รายงานสรุป','member'], ['/employee/ot-report','รายงาน OT','member'],
  ['/employee/screen','งานสกรีน','สกรีน'], ['/employee/screen/work-menu','งานสกรีน','สกรีน'], ['/employee/screen/work-session','เริ่มงาน–จบงานสกรีน','สกรีน'], ['/employee/screen/data','บันทึกงานสกรีน','สกรีน'],
  ['/employee/production','งานผลิต','ผลิต'], ['/employee/production/work-session','งานผลิต','ผลิต'], ['/employee/production-data','กรอกข้อมูลผลิต','ผลิต'], ['/employee/production/report','รายงานการผลิต','ผลิต'],
  ['/employee/delivery','งานขนส่ง','ขนส่ง'], ['/employee/delivery/record','บันทึกการขนส่ง','ขนส่ง'], ['/employee/office','งานออฟฟิศ','ออฟฟิศ'],
  ['/executive','พื้นที่ผู้บริหาร','executive'], ['/executive/attendance','เวลาพนักงาน','executive'],
  ['/executive/work-session','ข้อมูลการทำงาน','executive'], ['/executive/leave','คำขอลา','executive'],
  ['/executive/calendar','ปฏิทินการทำงาน','executive'], ['/executive/production','ข้อมูลสกรีน','executive'],
  ['/executive/delivery','ข้อมูลการขนส่ง','executive'], ['/executive/production-record','ข้อมูลผลิต','executive'],
  ['/executive/reports','รายงาน','executive'], ['/executive/ot','รายงาน OT','executive'], ['/executive/production-report','รายงานการผลิต','executive'], ['/executive/reports-menu','เมนูรายงาน','executive'],
  ['/admin/system-status','สถานะระบบ','admin'], ['/admin','พื้นที่ Admin','admin'], ['/admin/manage','เมนูจัดการของ Admin','admin'], ['/admin/employees','พนักงาน','admin'], ['/admin/groups','กลุ่มงาน','admin'],
  ['/admin/machines','เครื่องจักร','admin'], ['/admin/items','รายชื่อสินค้า','admin'],
  ['/admin/registration-requests','คำขอลงทะเบียน','admin'], ['/admin/records','รายการจากแบบฟอร์ม','admin'], ['/admin/audit-logs','ประวัติระบบ','admin']
];
entries.push(
  ['/executive/manage','เมนูจัดการข้อมูล','executive'],
  ['/executive/employees','พนักงาน','executive'], ['/executive/groups','กลุ่มงาน','executive'],
  ['/executive/machines','เครื่องจักร','executive'], ['/executive/items','รายชื่อสินค้า','executive'],
  ['/executive/registration-requests','คำขอลงทะเบียน','executive'], ['/executive/audit-logs','ประวัติระบบ','executive'],
  ['/admin/records/employees','พนักงานและสิทธิ์','admin'], ['/admin/records/attendance','เวลาเข้า–ออก','admin'],
  ['/admin/records/leave','การลา','admin'], ['/admin/records/calendar','ปฏิทินการทำงาน','admin'],
  ['/admin/records/work-sessions','เริ่มงาน–จบงาน','admin'], ['/admin/records/production','งานผลิต','admin'], ['/admin/records/production-reports','รายงานการผลิต','admin'],
  ['/admin/records/deliveries','การขนส่ง','admin'], ['/admin/records/screen','งานสกรีน','admin'],
  ['/admin/records/ot','ทำงานล่วงเวลา (OT)','admin'], ['/admin/records/audit','ประวัติการแก้ไข','admin']
);
export const ROUTES = Object.freeze(Object.fromEntries(entries.map(([path,label,rule])=>[path,Object.freeze({path,label,rule})])));
const aliases = {'/admin-employees':'/admin/employees','/admin-groups':'/admin/groups','/admin-machines':'/admin/machines','/admin-item-names':'/admin/items','/admin-registrations':'/admin/registration-requests','/admin/item-names':'/admin/items','/admin/registrations':'/admin/registration-requests',
  '/employee/production-record':'/employee/production','/employee/work-session':'/employee/screen/work-session',
  '/admin/audit-logs':'/admin/records/audit'};
export function normalizeRoute(value) {
  let path=String(value||'/').replace(/^#/, '').split('?')[0];
  if(!path.startsWith('/'))path='/'+path;
  path=path.replace(/\/+$/,'')||'/';
  return aliases[path]||path;
}
export function routeBackTarget(currentPath, trail=[], role=null) {
  if(Array.isArray(trail)&&trail.length) {
    const previous=normalizeRoute(trail[trail.length-1]);
    if(previous!==normalizeRoute(currentPath))return previous;
  }
  if(!currentPath)return null;
  const path=normalizeRoute(currentPath);
  if(path==='/employee'||path==='/employee/select-group')return role==='admin'?'/admin':role==='executive'?'/executive':'/employee/profile';
  if(path==='/employee/home')return '/employee/select-group';
  if(path==='/notifications')return role==='admin'?'/admin':role==='executive'?'/executive':'/employee/select-group';
  if(path==='/executive'||path==='/admin')return '/employee/select-group';
  if(['/unauthorized','/not-found','/account-blocked'].includes(path))return '/employee/select-group';
  if(path.startsWith('/admin/records/'))return '/admin/manage';
  if(path==='/admin/manage')return '/admin';
  if(path.startsWith('/admin/'))return '/admin/manage';
  if(path==='/employee/screen/work-session'||path==='/employee/screen/data')return '/employee/screen/work-menu';
  if(path==='/employee/screen/work-menu')return '/employee/screen';
  if(path==='/employee/production-data'||path==='/employee/production/report')return '/employee/production';
  if(path==='/employee/production/work-session'||path==='/employee/production-record')return '/employee/production';
  if(path==='/employee/delivery/record')return '/employee/delivery';
  if(path.startsWith('/employee/'))return '/employee';
  if(path==='/executive/manage'||path==='/executive/reports-menu')return '/executive';
  if(['/executive/employees','/executive/groups','/executive/machines','/executive/items','/executive/registration-requests','/executive/audit-logs'].includes(path))return '/executive/manage';
  if(path.startsWith('/executive/'))return '/executive/reports-menu';
  if(role==='admin')return '/admin';
  if(role==='executive')return '/executive';
  if(role==='employee')return '/employee/select-group';
  return null;
}
export const workspaceGroups = context => (context?.groups||[]).map(canonicalGroup).filter(g=>['สกรีน','ผลิต','ขนส่ง','ออฟฟิศ'].includes(g));
export function groupRoute(group) {return {'สกรีน':'/employee/screen','ผลิต':'/employee/production','ขนส่ง':'/employee/delivery','ออฟฟิศ':'/employee/office'}[canonicalGroup(group)]||'/unauthorized';}
export function routeDecision(context,value) {
  const path=normalizeRoute(value),entry=ROUTES[path];
  if(entry?.rule==='public')return {allowed:true,path};
  if(!context?.authenticated)return {allowed:false,path,redirect:'/login',reason:'ยังไม่ได้เข้าสู่ระบบ'};
  if(!Number.isFinite(Date.parse(context.session_expires_at))||Date.parse(context.session_expires_at)<=Date.now())return {allowed:false,path,redirect:'/login',reason:'Session หมดอายุ'};
  if(context.active!==true)return {allowed:false,path,redirect:'/account-blocked',reason:'บัญชีถูกระงับ'};
  if(!context.employee_id||!['employee','executive','admin'].includes(context.role))return {allowed:false,path,redirect:'/unauthorized',reason:'ข้อมูลสิทธิ์ไม่สอดคล้อง'};
  const groups=workspaceGroups(context),rule=entry?.rule;
  // Admin can enter every workspace; Executive has the routes explicitly assigned to that role.
  const employeeEntryOnly = ['/employee/screen/data','/employee/production-data','/employee/production/work-session'].includes(path);
  const allowed=Boolean(entry&&!(context.role==='executive'&&employeeEntryOnly)&&(rule==='member'||rule===context.role||
    (context.role==='admin')||
    (rule==='ot'&&context.role==='employee'&&groups.some(g=>['สกรีน','ผลิต','ขนส่ง'].includes(g)))||
    groups.includes(rule)));
  if(!entry)return {allowed:false,path,redirect:'/not-found',reason:'ไม่พบหน้าที่ต้องการ'};
  if(!allowed)return {allowed:false,path,redirect:'/unauthorized',reason:'ไม่มีสิทธิ์เข้าหน้านี้'};
  const selfServiceRoute=['/notifications','/employee/profile','/employee/attendance','/employee/leave','/employee/reports','/employee/ot-report','/executive/attendance'].includes(path);
  if(context.role==='employee'&&groups.length>1&&!groups.includes(context.selected_group)&&!groups.includes(rule)&&path!=='/employee/select-group'&&!selfServiceRoute)return {allowed:false,path,redirect:'/employee/select-group',reason:'กรุณาเลือกพื้นที่ทำงาน'};
  return {allowed:true,path};
}
export function defaultRoute(context) {
  if(!context?.authenticated)return '/login';
  if(context.role==='admin')return '/admin';
  if(context.role==='executive')return '/executive';
  const groups=workspaceGroups(context);
  if(groups.length>1)return '/employee/select-group';
  return groups.length===1?groupRoute(groups[0]):'/unauthorized';
}

// Only registered internal destinations can survive a login. Query values grant nothing.
export function safeReturnRoute(value) {
  if(typeof value!=='string'||value.length>2048)return null;
  const base=value.split('?')[0];
  if(!/^#?\/(?!\/)/.test(base)||/[\\%\x00-\x20]/.test(base))return null;
  const path=normalizeRoute(base);
  if(!ROUTES[path]||['/','/login','/login/line','/register','/register/status','/unauthorized','/account-blocked','/not-found'].includes(path))return null;
  // Only typed internal targets survive sign-in; queries never grant access.
  return notificationRouteWithTarget(value,path).slice(1);
}
