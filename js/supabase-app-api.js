import { createLeaveService } from './leave-service.js?v=1.3.445';
import { createOtService } from './ot-service.js?v=1.3.445';
import { createDeliveryService } from './delivery-service.js?v=1.3.445';
import { validateScreenHistoryRange } from './screen-history-service.js?v=1.3.445';
import { validateLeaveSubmission, storedLeaveItems } from './leave-rules.js?v=1.3.445';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js?v=1.3.445';

import { RECORD_SCHEMAS, validateRecord } from './record-schema.js?v=1.3.445';
import { bangkokToday } from './utils.js?v=1.3.445';
import { getSupabaseLineAccessToken } from './auth.js?v=1.3.445';
import { normalizeExecutiveAttendanceRows, summarizeExecutiveAttendance, validateAttendanceRange } from './executive-attendance-rules.js?v=1.3.445';
import { ADMIN_AUDIT_PAGE_SIZE, buildAuditDetailSelect, buildAuditListParams, auditAllowsReason, resolveAuditActor, safeAuditChanges, validateAuditFilters } from './admin-audit-contract.js?v=1.3.445';

const CATEGORIES = new Set(['attendance','workSessions','leaveRequests','calendar','deliveries','production','screenEntries','otRequests']);
const GENERIC_ADMIN_WRITE_BLOCKED = new Set(['workSessions','leaveRequests','deliveries','production','screenEntries','otRequests']);
const GROUP_BY_CATEGORY = { screenEntries:'สกรีน', production:'ผลิต', deliveries:'ขนส่ง' };
const fail = (message, code='API_ERROR') => Object.assign(new Error(message), { code });
const canonical = value => value === 'ออฟฟิต' ? 'ออฟฟิศ' : value;
const safeJson = async response => {
  const raw = await response.text();
  let data = null; try { data = raw ? JSON.parse(raw) : null; } catch (_) {}
  if (!response.ok) {
    if(data?.code==='PGRST202'&&String(data.message||'').includes('factory_admin_attendance_save'))
      throw fail('ยังไม่ได้ติดตั้งส่วนลงเวลาแทนพนักงาน กรุณาติดต่อผู้ดูแลระบบ','BACKEND_NOT_READY');
    if(String(data?.message||'').includes('ATTENDANCE_DAY_EXISTS'))
      throw fail('พนักงานมีรายการลงเวลาของวันที่เลือกแล้ว กรุณาเปิดแก้ไขรายการเดิม','REQUEST_REJECTED');
    if(['ATTENDANCE_INPUT_INVALID','ATTENDANCE_TIME_ORDER_INVALID','EMPLOYEE_INVALID'].some(code=>String(data?.message||'').includes(code)))
      throw fail('ตรวจสอบพนักงาน วันที่ และเวลาเข้า–ออกให้ถูกต้อง โดยเวลาออกต้องไม่ก่อนเวลาเข้า','VALIDATION_ERROR');
    if (response.status === 401) throw fail('Session หมดอายุ กรุณาเข้าสู่ระบบ LINE อีกครั้ง','SESSION_EXPIRED');
    if(String(data?.message||'').includes('RECORD_CHANGED_RELOAD'))throw fail('รายการนี้ถูกแก้ไขแล้ว กรุณาปิดแล้วเปิดรายการล่าสุดก่อนแก้ไข','REQUEST_REJECTED');
    if(String(data?.message||'').includes('LEAVE_SELF_REVIEW_BLOCKED'))throw fail('ไม่สามารถแก้คำขอที่ตนเองเกี่ยวข้องหลังพิจารณาแล้ว ให้ผู้ตรวจคนอื่นดำเนินการ','PERMISSION_DENIED');
    if(String(data?.message||'').includes('LINKED_SCREEN_ITEMS_REQUIRE_ITEM_EDITOR'))throw fail('ยอดนี้ผูกกับรายการสินค้าย่อย ต้องแก้ยอดสินค้าย่อยให้ตรงกัน','REQUEST_REJECTED');
    if (response.status === 403) throw fail('ไม่มีสิทธิ์ดำเนินการ','PERMISSION_DENIED');
    if (data?.code === '42501') throw fail('ไม่มีสิทธิ์ดูรายงานผู้บริหาร','PERMISSION_DENIED');
    if (data?.code === '22023' && String(data?.message || '').includes('ATTENDANCE_RANGE_TOO_LARGE'))
      throw fail('ช่วงวันที่กว้างเกิน 366 วัน กรุณาเลือกช่วงที่แคบลง','RANGE_TOO_LARGE');
    if (data?.code === '22023' && String(data?.message || '').includes('ATTENDANCE_RANGE_INVALID'))
      throw fail('ช่วงวันที่ไม่ถูกต้อง','RANGE_INVALID');
    if (data?.code === '22023' && String(data?.message || '').includes('OT_INVALID_HISTORY_FILTER'))
      throw fail('ตัวกรองรายงาน OT ไม่ถูกต้อง หรือช่วงวันที่กว้างเกิน 366 วัน','OT_FILTER_INVALID');
    if (data?.code === '22023' && String(data?.message || '').includes('OT_DATA_ANOMALY'))
      throw fail('พบข้อมูล OT เก่าหรือข้อมูลระยะเวลาที่ไม่ตรงกัน ระบบหยุดสรุปเพื่อไม่แสดงยอดคลาดเคลื่อน','OT_DATA_ANOMALY');
    if (data?.code === '22023' && String(data?.message || '').includes('LEAVE_REPORT_RANGE_TOO_LARGE'))
      throw fail('ช่วงวันที่กว้างเกิน 366 วัน กรุณาเลือกช่วงให้แคบลง','RANGE_TOO_LARGE');
    if (data?.code === '22023' && String(data?.message || '').includes('LEAVE_REPORT_RANGE_INVALID'))
      throw fail('ช่วงวันที่ไม่ถูกต้อง กรุณาตรวจวันเริ่มและวันสิ้นสุด','RANGE_INVALID');
    if (data?.code === '22023' && String(data?.message || '').includes('LEAVE_STATUS_ANOMALY'))
      throw fail('พบสถานะคำขอลาที่ไม่ตรงกับ Contract ระบบหยุดแสดงผลเพื่อให้ตรวจสอบข้อมูล','DATA_ANOMALY');
    if (data?.code === '22023' && String(data?.message || '').includes('LEAVE_REPORT_FILTER_INVALID'))
      throw fail('ตัวกรองรายงานการลาไม่ถูกต้อง','VALIDATION_ERROR');
    if (data?.code === '22023' && String(data?.message || '').includes('LEAVE_MANAGER_FILTER_INVALID'))
      throw fail('ตัวกรองรายการคำขอลาไม่ถูกต้อง','VALIDATION_ERROR');
    if (data?.code === '22023' && String(data?.message || '').includes('LEAVE_REPORT_OVERLAP'))
      throw fail('พบวันลาที่มีคำขอซ้อนกัน ยอดวันลาอนุมัติจึงยังไม่แสดง','DATA_ANOMALY');
    if (data?.code === 'P0002' && String(data?.message || '').includes('OT_NOT_FOUND'))
      throw fail('ไม่พบรายงาน OT หรือไม่มีสิทธิ์เปิดรายการนี้','NOT_FOUND');
    if (data?.code === '54000' && String(data?.message || '').includes('ATTENDANCE_RESULT_TOO_LARGE'))
      throw fail('ช่วงนี้มีรายการลงเวลาเกิน 1,000 รายการ กรุณาเลือกช่วงวันที่แคบลง','TOO_MANY_ATTENDANCE_ROWS');
    if (data?.code === 'PGRST202' && String(data?.message || '').includes('factory_attendance_manager_dashboard'))
      throw fail('ยังไม่ได้ติดตั้ง RPC รายงานเวลาสำหรับผู้บริหารบน Supabase','BACKEND_NOT_READY');
    if (data?.code === 'PGRST205' && String(data?.message || '').includes('employee_rfid_daily_attendance'))
      throw fail('ยังไม่ได้ติดตั้งข้อมูลเวลาเข้าออกจาก RFID บน Supabase','BACKEND_NOT_READY');
    if (data?.code === 'PGRST202' && String(data?.message || '').includes('ot_report_manager_dashboard'))
      throw fail('รายงาน OT สำหรับผู้บริหารยังไม่ได้ติดตั้งบน Supabase','BACKEND_NOT_READY');
    if (data?.code === 'PGRST202' && String(data?.message || '').includes('ot_report_detail_manager'))
      throw fail('รายละเอียดรายงาน OT สำหรับผู้บริหารยังไม่ได้ติดตั้งบน Supabase','BACKEND_NOT_READY');
    if (data?.code === 'PGRST202' && String(data?.message || '').includes('factory_work_report_summary'))
      throw fail('รายงานสรุปยังไม่พร้อมใช้งาน กรุณาติดต่อผู้ดูแลระบบ','BACKEND_NOT_READY');
    if (data?.code === 'PGRST202' && String(data?.message || '').includes('factory_admin_record_'))
      throw fail('การจัดการรายการยังไม่พร้อมใช้งาน กรุณาติดต่อผู้ดูแลระบบ','BACKEND_NOT_READY');
    if (data?.code === 'PGRST202' && String(data?.message || '').includes('factory_notification_push_status'))
      throw fail('ยังอ่านสถานะการแจ้งเตือนของอุปกรณ์ไม่ได้ กรุณาลองอีกครั้ง','BACKEND_NOT_READY');
    if (data?.code === 'PGRST202') throw fail('ระบบเริ่ม–จบงานยังไม่ได้ติดตั้งบน Supabase','BACKEND_NOT_READY');
    if (data?.code === '40001' || String(data?.message || '').includes('SCREEN_WORK_STALE_VERSION'))
      throw fail('งานถูกเปลี่ยนแปลง กรุณาโหลดข้อมูลล่าสุดก่อนแก้ไข','CONFLICT');
    if (data?.code === 'P0001' || String(data?.message || '').includes('WORK_SESSION_END_CONFLICT') || String(data?.message || '').includes('WORK_SESSION_IDEMPOTENCY_CONFLICT'))
      throw fail('ข้อมูลการทำงานเปลี่ยนไปแล้ว กรุณาโหลดสถานะล่าสุด','CONFLICT');
    if (String(data?.message || '').includes('WORK_SESSION_ALREADY_ACTIVE_OR_MACHINE_BUSY'))
      throw fail('มีงานที่กำลังทำอยู่หรือเครื่องนี้ถูกใช้งานแล้ว กรุณาโหลดสถานะใหม่','WORK_SESSION_BUSY');
    if (String(data?.message || '').includes('WORK_SESSION_MACHINE_UNAVAILABLE') || String(data?.message || '').includes('WORK_SESSION_ITEM_UNAVAILABLE'))
      throw fail('ข้อมูลเครื่องจักรหรือรายการเปลี่ยนแปลง กรุณาโหลดใหม่','OPTIONS_CHANGED');
    if (String(data?.message || '').includes('PRODUCTION_MACHINE_UNAVAILABLE'))
      throw fail('เครื่องจักรถูกปิดหรือเปลี่ยนสิทธิ์ กรุณาโหลดตัวเลือกใหม่และเลือกเครื่องอีกครั้ง','OPTIONS_CHANGED');
    if (String(data?.message || '').includes('WORK_SESSION_NOT_FOUND')) throw fail('ไม่พบงานที่กำลังทำอยู่','NOT_FOUND');
    if (String(data?.message || '').includes('INDEPENDENT_OUTPUT_RETRY_CONFLICT')) throw fail('คำขอนี้ไม่ตรงกับข้อมูลเดิม กรุณาติดต่อ Admin','CONFLICT');
    if (data?.code === '23505') throw fail('พบข้อมูลซ้ำ ไม่สามารถบันทึกซ้ำได้','DUPLICATE_RECORD');
    if (response.status >= 400 && response.status < 500) throw fail('ข้อมูลไม่ผ่านการตรวจสอบจากระบบ กรุณาตรวจข้อมูลก่อนส่งใหม่','REQUEST_REJECTED');
    throw fail(data?.code === '42501' ? 'ไม่มีสิทธิ์ดำเนินการ' : 'บันทึกหรืออ่านข้อมูลไม่สำเร็จ กรุณาลองใหม่','API_ERROR');
  }
  return data;
};

export function createSupabaseAppApi() {
  const token = getSupabaseLineAccessToken();
  if (!token) throw fail('กรุณาเข้าสู่ระบบ LINE ใหม่','SESSION_EXPIRED');
  const base = SUPABASE_URL.replace(/\/$/,'');
  let leaveApi, otApi, deliveryApi;
  const leave = () => leaveApi ||= createLeaveService({url:base,key:SUPABASE_PUBLISHABLE_KEY,token,getToken:getSupabaseLineAccessToken});
  const overtime = () => otApi ||= createOtService({url:base,key:SUPABASE_PUBLISHABLE_KEY,token,getToken:getSupabaseLineAccessToken});
  const delivery = () => deliveryApi ||= createDeliveryService({url:base,key:SUPABASE_PUBLISHABLE_KEY,token,getToken:getSupabaseLineAccessToken});
  async function call(path, init={}) {
    let response;
    try { response = await fetch(base + path, { ...init, cache:'no-store', redirect:'error', headers:{
      apikey:SUPABASE_PUBLISHABLE_KEY, Authorization:`Bearer ${token}`, Accept:'application/json',
      ...(init.body ? {'Content-Type':'application/json'} : {}), ...(init.headers || {})
    }}); } catch (error) {
      if (init.signal?.aborted || error?.name === 'AbortError') throw error;
      throw Object.assign(fail('เชื่อมต่อ Supabase ไม่ได้ กรุณาตรวจอินเทอร์เน็ต','NETWORK_ERROR'),{cause:error});
    }
    return safeJson(response);
  }
    const claims = JSON.parse(decodeURIComponent(Array.from(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(token.split('.')[1].length/4)*4,'='))).map(c=>'%'+c.charCodeAt(0).toString(16).padStart(2,'0')).join('')));
  const userId = async () => {
    if (!claims?.app_metadata?.employee_id || !['admin','employee','executive'].includes(claims.app_metadata.role)) throw fail('สิทธิ์บัญชีไม่ถูกต้อง','PERMISSION_DENIED');
    return claims.app_metadata.employee_id;
  };const rowMap = row => ({ ...row.payload, startedAt:row.payload?.startedAt || (row.category==='workSessions' ? row.created_at : undefined), id:row.id, employeeId:row.owner_id, group:row.group_name, createdAt:row.created_at, updatedAt:row.updated_at, employee:row.payload.employee || row.payload.operator || row.payload.sender || row.payload.operatorName });
  async function rows(category, filters={}) {
    if (!CATEGORIES.has(category)) throw fail('ไม่พบหมวดข้อมูล','VALIDATION_ERROR');
    const params = new URLSearchParams({select:'id,category,owner_id,group_name,payload,created_at,updated_at',category:`eq.${category}`,order:'created_at.desc',limit:'1000',...filters});
    return (await call('/rest/v1/factory_records?'+params)).map(rowMap);
  }
  async function allRows(category, filters={}) {
    const result=[];
    for (let offset=0;;offset+=1000) {
      const page=await rows(category,{...filters,order:'created_at.desc,id.desc',limit:'1000',offset:String(offset)});
      result.push(...page);
      if(page.length<1000)return result;
    }
  }
  const RFID_ATTENDANCE_COLUMNS = 'employee_id,employee_name,group_name,work_date,check_in_at,check_out_at,attendance_status,entry_status,approved_leave_period,work_period,late_minutes,is_late,work_status,workday_credit,early_leave_minutes,overtime_gross_minutes,overtime_break_minutes,overtime_minutes,accepted_scan_count,status_label';
  const rfidMinute = (value, field) => {
    if (value == null) return null;
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < 0) throw fail('ข้อมูล RFID มีค่านาทีไม่ถูกต้อง','INVALID_ATTENDANCE_DATA');
    return number;
  };
  const rfidTime = value => {
    if (value == null) return null;
    const instant = new Date(value);
    if (!Number.isFinite(instant.getTime())) throw fail('เวลาในรายการ RFID ไม่ถูกต้อง','INVALID_ATTENDANCE_DATA');
    return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(instant);
  };
  function mapRfidAttendance(row) {
    const allowedLeave = [null,'full','morning','afternoon'];
    const allowedEntry = ['RECORDED','ON_TIME','LATE','MISSED_IN'];
    const allowedWork = [null,'HALF_DAY','FULL_DAY'];
    if (!row || typeof row.employee_id !== 'string' || !row.employee_id ||
        typeof row.employee_name !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.work_date || '') ||
        !allowedEntry.includes(row.entry_status ?? 'RECORDED') || !allowedLeave.includes(row.approved_leave_period ?? null) ||
        !allowedWork.includes(row.work_status ?? null) || typeof row.status_label !== 'string' ||
        !(row.is_late == null || typeof row.is_late === 'boolean') || !Number.isInteger(Number(row.accepted_scan_count)) ||
        Number(row.accepted_scan_count) < 1) {
      throw fail('รูปแบบเวลาเข้าออกจาก RFID ไม่ถูกต้อง','INVALID_ATTENDANCE_DATA');
    }
    const credit = row.workday_credit == null ? null : Number(row.workday_credit);
    if (credit !== null && ![0,0.5,1].includes(credit)) throw fail('เครดิตวันทำงาน RFID ไม่ถูกต้อง','INVALID_ATTENDANCE_DATA');
    const lateMinutes = rfidMinute(row.late_minutes,'late_minutes');
    const earlyLeaveMinutes = rfidMinute(row.early_leave_minutes,'early_leave_minutes');
    const overtimeGrossMinutes = rfidMinute(row.overtime_gross_minutes,'overtime_gross_minutes');
    const overtimeBreakMinutes = rfidMinute(row.overtime_break_minutes,'overtime_break_minutes');
    const overtimeMinutes = rfidMinute(row.overtime_minutes,'overtime_minutes');
    const checkIn = rfidTime(row.check_in_at);
    const checkOut = rfidTime(row.check_out_at);
    const status = !checkIn ? 'unrecorded' : !checkOut ? 'in-progress' :
      row.approved_leave_period && row.approved_leave_period !== 'full' ? 'present-half' :
      row.work_status === 'HALF_DAY' ? 'present-half' : 'present-full';
    const detail = [];
    if (row.approved_leave_period === 'full') detail.push('ลาเต็มวันแต่มีการแตะบัตร นับตามการทำงานปกติ');
    else if (row.approved_leave_period === 'morning') detail.push('ลาครึ่งวันเช้า · เข้างานบ่าย');
    else if (row.approved_leave_period === 'afternoon') detail.push('ลาครึ่งวันบ่าย · เข้างานเช้า');
    if (row.is_late && lateMinutes > 0) detail.push(`สาย ${lateMinutes} นาที`);
    if (earlyLeaveMinutes > 0) detail.push(`ออกก่อน ${earlyLeaveMinutes} นาที`);
    if (overtimeGrossMinutes > 0) detail.push(`OT สุทธิ ${String(Math.floor(overtimeMinutes/60)).padStart(2,'0')}:${String(overtimeMinutes%60).padStart(2,'0')}${overtimeBreakMinutes>0?` · หักพัก ${overtimeBreakMinutes} นาที`:''}`);
    if (credit !== null) detail.push(`นับ ${credit} วัน`);
    return {
      id:`rfid:${row.employee_id}:${row.work_date}`, employeeId:row.employee_id,
      name:row.employee_name, group:typeof row.group_name==='string'?canonical(row.group_name):null,
      date:row.work_date, checkIn, checkOut, status, statusLabel:row.status_label,
      attendanceStatus:allowedEntry.includes(row.attendance_status)?row.attendance_status:'RECORDED', entryStatus:row.entry_status??null,
      approvedLeavePeriod:row.approved_leave_period??null, workPeriod:row.work_period??null,
      workStatus:row.work_status??null, workdayCredit:credit, isLate:row.is_late,
      lateMinutes, earlyLeaveMinutes, overtimeGrossMinutes, overtimeBreakMinutes,
      overtimeMinutes, acceptedScanCount:Number(row.accepted_scan_count),
      recordSource:'rfid', detail:detail.join(' · ') || null
    };
  }
  async function readRfidAttendance(startDate,endDate,{employeeId=null,signal:requestSignal}={}) {
    const params=new URLSearchParams({select:RFID_ATTENDANCE_COLUMNS,order:'work_date.asc,employee_id.asc',limit:'1001'});
    params.append('work_date',`gte.${startDate}`); params.append('work_date',`lte.${endDate}`);
    if(employeeId) params.set('employee_id',`eq.${employeeId}`);
    const result=await call('/rest/v1/employee_rfid_daily_attendance?'+params,{signal:requestSignal});
    if(!Array.isArray(result)||result.length>1000) throw fail('ช่วงเวลามีรายการ RFID มากเกินกำหนด กรุณาเลือกช่วงให้แคบลง','TOO_MANY_ATTENDANCE_ROWS');
    if(result.length===1000){
      // PostgREST may cap a request for 1001 rows at 1000. Probe the next row
      // before treating a capped response as a complete attendance summary.
      params.set('offset','1000');params.set('limit','1');
      const overflow=await call('/rest/v1/employee_rfid_daily_attendance?'+params,{signal:requestSignal});
      if(!Array.isArray(overflow)||overflow.length)throw fail('ช่วงเวลามีรายการ RFID มากเกินกำหนด กรุณาเลือกช่วงให้แคบลง','TOO_MANY_ATTENDANCE_ROWS');
    }
    return result.map(mapRfidAttendance);
  }
function normalizeImages(images) {
    if (!Array.isArray(images) || images.length > 10) throw fail('แนบรูปได้ไม่เกิน 10 รูป','VALIDATION_ERROR');
    let total = 0;
    return images.map(image => {
      if (!image || typeof image !== 'object' || typeof image.dataUrl !== 'string' ||
          !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(image.dataUrl) ||
          image.dataUrl.length > 1450000) throw fail('รูปแนบไม่ถูกต้องหรือมีขนาดใหญ่เกินกำหนด','VALIDATION_ERROR');
      const mimeType = image.dataUrl.slice(5,image.dataUrl.indexOf(';'));
      const bytes = Math.floor((image.dataUrl.length - image.dataUrl.indexOf(',') - 1) * 3 / 4);
      total += bytes;
      if (total > 2 * 1024 * 1024) throw fail('รูปแนบรวมต้องไม่เกิน 2 MB','VALIDATION_ERROR');
      return {name:String(image.name||'รูปแนบ').slice(0,120),mimeType,size:Number(image.size)||bytes,dataUrl:image.dataUrl};
    });
  }
  async function verifySaved(row) {
    if (!row?.id) throw fail('ยังยืนยันผลการบันทึกไม่ได้','INCOMPLETE_WRITE');
    const params = new URLSearchParams({select:'*', id:`eq.${row.id}`, category:`eq.${row.category}`});
    const [saved] = await call('/rest/v1/factory_records?'+params);
    if (!saved || saved.updated_at !== row.updated_at || JSON.stringify(saved.payload) !== JSON.stringify(row.payload))
      throw fail('บันทึกแล้วแต่ตรวจข้อมูลกลับไม่สำเร็จ กรุณาตรวจรายการก่อนบันทึกซ้ำ','INCOMPLETE_WRITE');
    // The database audit trigger commits atomically with every record mutation.
    if (claims.app_metadata.role === 'admin') {
      const audit = new URLSearchParams({select:'id',record_id:`eq.${row.id}`,table_name:`eq.factory_records:${row.category}`,limit:'1'});
      const logs = await call('/rest/v1/audit_logs?'+audit);
      if (!logs?.length) throw fail('ยังตรวจสอบประวัติการบันทึกไม่สำเร็จ','INCOMPLETE_AUDIT');
    }
    return rowMap(saved);
  }
  async function insert(category, values, groupName=null, ownerId=null) {
    const id = await userId();
    const requestId = category==='production' ? String(values.requestId || '') : '';
    if(category==='production' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId))
      throw fail('รหัสคำขอบันทึกผลิตไม่ถูกต้อง','VALIDATION_ERROR');
    const productionMachineId=category==='production'?String(values.machineId||values.machine||''):'';
    if(category==='production' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productionMachineId))
      throw fail('กรุณาเลือกเครื่องจักรจากรายการล่าสุด','VALIDATION_ERROR');
let normalized;
    try{
      normalized = category === 'leaveRequests' && Array.isArray(values.leaveItems)
        ? {...validateRecord(category,{...values,period:'เต็มวัน'}),period:values.period,leaveItems:values.leaveItems,totalDays:values.totalDays,attachments:values.attachments,hasMedicalCertificate:values.hasMedicalCertificate}
        : validateRecord(category, category === 'otRequests' ? {...values,photo:''} : values);
    }catch(error){throw fail(error.message||'ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบก่อนบันทึก','VALIDATION_ERROR');}
    if (category === 'deliveries') {
      const bill = String(values.billNumber || '').trim().toUpperCase();
      if (!/^SD[0-9]{9}$/.test(bill)) throw fail('เลขที่บิลต้องเป็น SD ตามด้วยตัวเลข 9 หลัก','VALIDATION_ERROR');
      normalized.billNumber = bill;
    }
    if (category === 'otRequests' || category === 'leaveRequests' || category === 'deliveries') normalized.images = normalizeImages(values.images || values.photos || []);
    const owner=ownerId || id;
    if(category==='production') normalized.machineId=productionMachineId;
    const productionMatch = async () => {
      const params=new URLSearchParams({select:'*',category:'eq.production',owner_id:`eq.${owner}`,request_id:`eq.${requestId}`,limit:'1'});
      const [saved]=await call('/rest/v1/factory_records?'+params);
      if(!saved)return null;
      const fields=['date','quantity','defective','operator','note'];
      if(fields.some(key=>String(saved.payload?.[key] ?? '')!==String(normalized[key] ?? '')))
        throw fail('รหัสคำขอนี้เคยใช้กับข้อมูลผลิตชุดอื่น กรุณาโหลดใหม่','CONFLICT');
      if(saved.payload?.machineId && saved.payload.machineId!==productionMachineId)
        throw fail('รหัสคำขอนี้เคยใช้กับเครื่องจักรอื่น กรุณาโหลดใหม่','CONFLICT');
      if(!saved.payload?.machineId && String(saved.payload?.machine||'')!==String(values.machine||''))
        throw fail('รหัสคำขอนี้เคยใช้กับเครื่องจักรอื่น กรุณาโหลดใหม่','CONFLICT');
      return verifySaved(saved);
    };
    if(category==='production'){
      const saved=await productionMatch();
      if(saved)return saved;
    }
    const row = { category, owner_id:owner, group_name:canonical(groupName || GROUP_BY_CATEGORY[category] || null), payload:normalized, created_by:id, updated_by:id, ...(category==='production'?{request_id:requestId}:{}) };
    let data;
    try { data=await call('/rest/v1/factory_records?select=*',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(row)}); }
    catch(error){
      if(category!=='production' || error.code!=='DUPLICATE_RECORD')throw error;
      const saved=await productionMatch();
      if(saved)return saved;
      throw error;
    }
    if(category==='production'){
      try{return await verifySaved(data[0]);}
      catch(error){throw fail(error.message||'บันทึกแล้วแต่ตรวจผลกลับไม่สำเร็จ กรุณาลองตรวจรายการเดิมอีกครั้ง','INCOMPLETE_WRITE');}
    }
    return verifySaved(data[0]);
  }
  async function update(id, category, values, reason='') {
    const actor = await userId();
    if (!reason.trim() || reason.trim().length>500) throw fail('กรุณาระบุเหตุผลการแก้ไขไม่เกิน 500 ตัวอักษร','VALIDATION_ERROR');
    let normalized;
    try { normalized=validateRecord(category,values); }
    catch(error){throw fail(error.message||'ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบก่อนบันทึก','VALIDATION_ERROR');}
    if(category==='production'){
      const params=new URLSearchParams({id:`eq.${id}`,category:'eq.production',select:'*',limit:'1'});
      const [existing]=await call('/rest/v1/factory_records?'+params);
      if(!existing)throw fail('ไม่พบรายการผลิตที่แก้ไข','NOT_FOUND');
      const requested=String(values.machineId||values.machine||'').trim();
      if(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requested))
        normalized.machineId=requested;
      else if(!requested || requested===String(existing.payload?.machine||'')){
        normalized.machine=String(existing.payload?.machine||'');
        normalized.machineId=existing.payload?.machineId||null;
      }else throw fail('เปลี่ยนเครื่องจักรได้เมื่อเลือก id จากข้อมูลกลางเท่านั้น กรุณาโหลดข้อมูลเครื่องใหม่','OPTIONS_CHANGED');
    }
    const params = new URLSearchParams({id:`eq.${id}`,category:`eq.${category}`,select:'*'});
    const data = await call('/rest/v1/factory_records?'+params,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({payload:normalized,reason:reason.trim(),updated_by:actor,updated_at:new Date().toISOString()})});
    if (!data?.length) throw fail('ไม่พบรายการที่แก้ไข','NOT_FOUND');
    return verifySaved(data[0]);
  }
  async function requireAdminAuditAccess() {
    await userId();
    if (!['admin','executive'].includes(claims?.app_metadata?.role)) throw fail('ไม่มีสิทธิ์ดูประวัติการแก้ไข','PERMISSION_DENIED');
  }
  async function readAdminAuditPage(filters={}, {signal}={}) {
    await requireAdminAuditAccess();
    const validation=validateAuditFilters(filters);
    if(!validation.valid)throw fail('ตัวกรองประวัติการแก้ไขไม่ถูกต้อง','VALIDATION_ERROR');
    const offset=Number(filters.offset||0), limit=Number(filters.limit||ADMIN_AUDIT_PAGE_SIZE);
    if (!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>ADMIN_AUDIT_PAGE_SIZE)
      throw fail('ตัวกรองประวัติการแก้ไขไม่ถูกต้อง','VALIDATION_ERROR');
    const params=buildAuditListParams(filters,{offset,limit:limit+1});
    const logs=await call('/rest/v1/audit_logs?'+params,{signal});
    const items=logs.slice(0,limit);
    const actorIds=[...new Set(items.map(row=>row.actor_employee_id).filter(Boolean))];
    let employees=[];
    if(actorIds.length) {
      const employeeParams=new URLSearchParams({select:'id,employee_name,employee_code',id:`in.(${actorIds.join(',')})`});
      try { employees=await call('/rest/v1/employees?'+employeeParams,{signal}); }
      catch(error) { if(signal?.aborted||error?.name==='AbortError'||error?.code==='SESSION_EXPIRED')throw error; }
    }
    return {items:items.map(row=>({...row,actorName:resolveAuditActor(row.actor_employee_id,employees)})),
      offset,hasMore:logs.length>limit};
  }
  async function readAdminAuditDetail(id, {signal}={}) {
    await requireAdminAuditAccess();
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(id||'')))
      throw fail('รหัสเหตุการณ์ประวัติไม่ถูกต้อง','VALIDATION_ERROR');
    const metadataParams=new URLSearchParams({select:'id,actor_employee_id,table_name,record_id,action,created_at',id:`eq.${id}`,limit:'1'});
    const [metadata]=await call('/rest/v1/audit_logs?'+metadataParams,{signal});
    if(!metadata)return null;
    const detailParams=new URLSearchParams({select:buildAuditDetailSelect(metadata.table_name),id:`eq.${id}`,limit:'1'});
    const [detail]=await call('/rest/v1/audit_logs?'+detailParams,{signal});
    if(!detail)return null;
    return {...detail,reasonProtected:!auditAllowsReason(metadata.table_name),changes:safeAuditChanges(detail,metadata.table_name)};
  }
  async function dispatch(module, action, p={}, {signal,onPhase}={}) {
    if (module==='package01' && action==='devices.read') return call('/rest/v1/machines?select=id,machine_code,machine_name,work_group,active,display_order&order=display_order.asc');
    if (module==='package01' && action==='screenManual.read') return rows('screenEntries');
    if (module==='package01' && action==='screenManual.history') {
      const {from,to}=validateScreenHistoryRange(p);
      return allRows('screenEntries',{and:`(payload->>date.gte.${from},payload->>date.lte.${to})`});
    }
    if (module==='package01' && action==='screenManual.create') return insert('screenEntries',{...p,operatorName:await currentName()});
    if (module==='package04' && action==='delivery.list') {
      const result=await delivery().history(p);
      return {...result,rows:(result.rows||[]).map(row=>({...row,billNumber:row.bill_number,product:row.product,dateTime:row.event_at,
        createdAt:row.created_at,sender:row.sender,images:Array(Number(row.attachment_count)||0).fill(null)}))};
    }
    if (module==='package04' && action==='delivery.admin.list') {
      await userId();
      if(claims?.app_metadata?.role!=='admin')throw fail('ไม่มีสิทธิ์ดูรายการขนส่งทุกคน','PERMISSION_DENIED');
      const from=p.from||null,to=p.to||null,employeeId=p.employeeId||null,group=p.group||null,status=p.status||null;
      const query=String(p.query||'').trim(),limit=Number(p.limit??25),offset=Number(p.offset??0);
      const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to)
        ||(employeeId&&!uuid.test(employeeId))||(group&&group!=='ขนส่ง')||(status&&!['ส่งสำเร็จ','ยกเลิก'].includes(status))
        ||!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||query.length>100)
        throw fail('ตัวกรองรายการขนส่งไม่ถูกต้อง','VALIDATION_ERROR');
      const result=await call('/rest/v1/rpc/delivery_history_admin_filtered',{method:'POST',body:JSON.stringify({
        p_query:query,p_from:from,p_to:to,p_status:status,p_employee_id:employeeId,p_work_group:group,p_limit:limit,p_offset:offset
      })});
      return {...result,rows:(result.rows||[]).map(row=>({...row,billNumber:row.bill_number,product:row.product,dateTime:row.event_at,
        createdAt:row.created_at,sender:row.sender,images:Array(Number(row.attachment_count)||0).fill(null)}))};
    }
    if (module==='package04' && action==='delivery.detail') return delivery().detail(p.id);
    if (module==='package04' && action==='delivery.options') {
      const result=await delivery().options();
      return {allowed:true,products:result.products||[],sender:result.sender||'',source:'supabase'};
    }
    if (module==='package04' && action==='delivery.create') return delivery().create(p,p.files||[],p.requestId,p.onPhase);
    if (module==='package04' && action==='delivery.cancel') return delivery().cancel(p.id,p.expectedVersion);
    if (module==='package04' && action==='delivery.undo') {
      const actor=await userId(); const raw=await call('/rest/v1/factory_records?select=id,owner_id,group_name,payload,created_at,updated_at&id=eq.'+encodeURIComponent(p.id)+'&category=eq.deliveries');
      const row=raw?.[0]; if(!row || row.payload?.status==='ยกเลิก') throw fail('ไม่พบรายการขนส่งที่ยังยกเลิกได้','NOT_FOUND');
      const next={...row.payload,status:'ยกเลิก',legacyStatus:'UNDONE',undoneAt:new Date().toISOString()};
      const data=await call('/rest/v1/factory_records?id=eq.'+encodeURIComponent(row.id)+'&category=eq.deliveries&select=*',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({payload:next,reason:'ยกเลิกรายการขนส่ง',updated_by:actor,updated_at:new Date().toISOString()})}); return verifySaved(data[0]);
    }
    if (module==='package05' && action==='production.list') return rows('production');
    if (module==='package05' && action==='production.create') return insert('production',{...p,operator:await currentName()},'ผลิต');
    if (module==='package05' && action==='production.resolve') {
      const actor=await userId();
      const requestId=String(p.requestId||'');
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId))
        throw fail('รหัสคำขอบันทึกผลิตไม่ถูกต้อง','VALIDATION_ERROR');
      const params=new URLSearchParams({select:'*',category:'eq.production',owner_id:`eq.${actor}`,request_id:`eq.${requestId}`,limit:'1'});
      const [saved]=await call('/rest/v1/factory_records?'+params);
      if(!saved)return null;
      try{return await verifySaved(saved);}
      catch(error){throw fail(error.message||'พบรายการเดิมแต่ตรวจสอบกลับไม่สำเร็จ','INCOMPLETE_WRITE');}
    }
    if (module==='package07' && action==='work.admin.history') {
      await userId();
      if(claims?.app_metadata?.role!=='admin')throw fail('ไม่มีสิทธิ์เปิดประวัติงานทุกกลุ่ม','PERMISSION_DENIED');
      const from=p.from||null,to=p.to||null,employeeId=p.employeeId||null,workGroup=p.group||null;
      const status=p.status||'all',query=String(p.query||'').trim(),dateBasis=p.dateBasis||'start',sourceCategory=p.sourceCategory||'workSessions',limit=Number(p.limit??25),offset=Number(p.offset??0);
      const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to)
        ||(employeeId&&!uuid.test(employeeId))||(workGroup&&!['สกรีน','ผลิต'].includes(workGroup))||!['all','open','closed'].includes(status)||!['start','business'].includes(dateBasis)
        ||!['workSessions','screenEntries','production'].includes(sourceCategory)
        ||(sourceCategory==='screenEntries'&&workGroup!=='สกรีน')||(sourceCategory==='production'&&workGroup!=='ผลิต')
        ||!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||query.length>100)
        throw fail('ตัวกรองประวัติงานไม่ถูกต้อง','VALIDATION_ERROR');
      return call('/rest/v1/rpc/work_session_history_admin',{method:'POST',body:JSON.stringify({
        p_from:from,p_to:to,p_employee_id:employeeId,p_work_group:workGroup,p_status:status,p_query:query,
        p_date_basis:dateBasis,p_record_category:sourceCategory,p_limit:limit,p_offset:offset
      })});
    }
    if (module==='package07' && action==='work.admin.detail') {
      await userId();
      if(claims?.app_metadata?.role!=='admin')throw fail('ไม่มีสิทธิ์เปิดรายละเอียดงานทุกกลุ่ม','PERMISSION_DENIED');
      const sourceCategory=p.sourceCategory||'workSessions';
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(p.id||'')
        ||!['workSessions','screenEntries','production'].includes(sourceCategory))throw fail('รหัสรายการหรือหมวดไม่ถูกต้อง','VALIDATION_ERROR');
      return call('/rest/v1/rpc/work_session_detail_admin',{method:'POST',body:JSON.stringify({p_id:p.id,p_record_category:sourceCategory})});
    }
    if (module==='package07' && action==='ot.admin.history') {
      await userId();
      if(claims?.app_metadata?.role!=='admin')throw fail('ไม่มีสิทธิ์ดูรายงาน OT ทุกคน','PERMISSION_DENIED');
      const from=p.from||null,to=p.to||null,employeeId=p.employeeId||null,group=p.group||null;
      const status=p.status||'all',query=String(p.query||'').trim(),limit=Number(p.limit??25),offset=Number(p.offset??0);
      const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if(!/^\d{4}-\d{2}-\d{2}$/.test(from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(to||'')||from>to
        ||(employeeId&&!uuid.test(employeeId))||(group&&!['สกรีน','ผลิต','ขนส่ง'].includes(group))
        ||!['all','submitted'].includes(status)||!Number.isInteger(limit)||limit<1||limit>100
        ||!Number.isInteger(offset)||offset<0||query.length>100)
        throw fail('ตัวกรองรายงาน OT ไม่ถูกต้อง','VALIDATION_ERROR');
      return call('/rest/v1/rpc/ot_report_history_admin_filtered',{method:'POST',body:JSON.stringify({
        p_from:from,p_to:to,p_employee_id:employeeId,p_work_group:group,p_status:status,p_query:query,p_limit:limit,p_offset:offset
      })});
    }
    if (module==='package07' && action==='ot.manager.dashboard') {
      await userId();
      if(!['admin','executive','employee'].includes(claims?.app_metadata?.role))throw fail('ไม่มีสิทธิ์ดูรายงาน OT','PERMISSION_DENIED');
      const from=p.from||null,to=p.to||null,group=p.group||null,query=String(p.query||'').trim();
      const limit=Number(p.limit??25),offset=Number(p.offset??0);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(to||'')||from>to
        ||(group&&!['สกรีน','ผลิต','ขนส่ง'].includes(group))||!Number.isInteger(limit)||limit<1||limit>100
        ||!Number.isInteger(offset)||offset<0||query.length>100)throw fail('ตัวกรองรายงาน OT ไม่ถูกต้อง','OT_FILTER_INVALID');
      return call('/rest/v1/rpc/ot_report_manager_dashboard',{method:'POST',signal,body:JSON.stringify({
        p_from:from,p_to:to,p_work_group:group,p_query:query,p_limit:limit,p_offset:offset
      })});
    }
    if (module==='package07' && action==='work.read') {
      // RLS applies self-service ownership and the server-authorized manager scope.
      return allRows('workSessions');
    }
    if (module==='package07' && action==='work.active.read') {
      const actor=await userId();
      return rows('workSessions',{owner_id:`eq.${actor}`,or:'(payload->>endedAt.is.null,payload->>endedAt.eq.)'});
    }
    if (module==='package07' && action==='work.options') {
      const group=canonical(p.workType);
      if(!['สกรีน','ผลิต'].includes(group))throw fail('เลือกพื้นที่ทำงานที่ได้รับสิทธิ์','VALIDATION_ERROR');
      const machineParams=new URLSearchParams({select:'id,machine_code,machine_name,work_group,active,display_order',active:'eq.true',work_group:`eq.${group}`,order:'display_order.asc,machine_code.asc'});
      const machines=await call('/rest/v1/machines?'+machineParams);
      const orders=group==='สกรีน'&&p.includeOrders!==false?await call('/rest/v1/item_names?'+new URLSearchParams({select:'id,item_name,active',active:'eq.true',order:'item_name.asc,id.asc'})):[];
      return {machines,orders,source:'supabase',directorySnapshotDate:null};
    }
    if (module==='package07' && action==='screen.work.read') {
      const sessionIds=Array.isArray(p.sessionIds)?p.sessionIds:[];
      if(sessionIds.some(id=>typeof id!=='string'||!/^[-0-9a-f]{36}$/i.test(id)))throw fail('รหัส session ไม่ถูกต้อง','VALIDATION_ERROR');
      return call('/rest/v1/rpc/screen_work_read',{method:'POST',body:JSON.stringify({p_work_session_ids:sessionIds})});
    }
    if (module==='package07' && action==='screen.work.save') {
      if(!p.workSessionId||!p.requestId||!Number.isInteger(p.expectedVersion)||p.expectedVersion<0||!Array.isArray(p.items))throw fail('ข้อมูลรายละเอียดงานสกรีนไม่ครบ','VALIDATION_ERROR');
      const integer=(value,min)=>Number.isInteger(value)&&value>=min;
      if(!integer(p.screenDefectBottles,0)||!integer(p.productionDefectBottles,0)||typeof p.note!=='string'||p.note.length>500
        ||p.items.length>100||p.items.some((item,index)=>!item||!/^[-0-9a-f]{36}$/i.test(item.item_name_id||'')||!integer(item.pack_count,1)||!['REGULAR','OT'].includes(item.work_period)||item.sort_order!==index))
        throw fail('จำนวนแพ็คต้องเป็นจำนวนเต็มมากกว่า 0 และของเสียต้องเป็นจำนวนขวดเต็มตั้งแต่ 0','VALIDATION_ERROR');
      return call('/rest/v1/rpc/screen_work_save',{method:'POST',body:JSON.stringify({p_work_session_id:p.workSessionId,p_request_id:p.requestId,p_expected_version:p.expectedVersion,p_items:p.items,p_screen_defect_bottles:p.screenDefectBottles,p_production_defect_bottles:p.productionDefectBottles,p_note:p.note})});
    }
    if (module==='package07' && action==='work.start') {
      if(!p.requestId || !p.machineId)throw fail('เลือกเครื่องจักรแล้วลองใหม่','VALIDATION_ERROR');
      const result=await call('/rest/v1/rpc/work_session_start',{method:'POST',body:JSON.stringify({p_request_id:p.requestId,p_work_group:canonical(p.workType),p_machine_id:p.machineId,p_item_name_id:p.itemNameId||null,p_note:p.note||''})});
      return verifySaved(result);
    }
    if (module==='package07' && action==='independent.output.read') {
      const group=canonical(p.group);
      if(!['สกรีน','ผลิต'].includes(group))throw fail('เลือกกลุ่มงานให้ถูกต้อง','VALIDATION_ERROR');
      const actor=await userId();
      const date=String(p.date||'');
      if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(`${date}T00:00:00Z`))||new Date(`${date}T00:00:00Z`).toISOString().slice(0,10)!==date))
        throw fail('วันที่ที่เลือกไม่ถูกต้อง','VALIDATION_ERROR');
      const filters={owner_id:`eq.${actor}`};
      if(date)filters['payload->>date']=`eq.${date}`;
      return date?allRows(group==='สกรีน'?'screenEntries':'production',filters):rows(group==='สกรีน'?'screenEntries':'production',{...filters,limit:'100'});
    }
    if (module==='package07' && action==='independent.output.save') {
      const group=canonical(p.group);
      if(!['สกรีน','ผลิต'].includes(group)||!p.requestId||!p.date||!p.machineId)throw fail('กรุณากรอกข้อมูลให้ครบ','VALIDATION_ERROR');
      let result;
      try {
        if(group==='สกรีน' && p.packCount!==undefined) {
          const validCount=value=>Number.isSafeInteger(value)&&value>=0&&value<=1000000000;
          if(!validCount(p.packCount)||!validCount(p.screenDefects)||!validCount(p.productionDefects))
            throw Object.assign(fail('จำนวนต้องเป็นจำนวนเต็มตั้งแต่ 0 ถึง 1,000,000,000','VALIDATION_ERROR'),{serverRejected:true});
          result=await call('/rest/v1/rpc/factory_screen_simple_output_save',{method:'POST',body:JSON.stringify({
            p_request_id:p.requestId,p_work_date:p.date,p_machine_id:p.machineId,p_good_packs:p.packCount,
            p_screen_defects:p.screenDefects,p_production_defects:p.productionDefects,p_note:p.note||''
          })});
        } else {
          result=await call('/rest/v1/rpc/factory_independent_output_save',{method:'POST',body:JSON.stringify({
            p_request_id:p.requestId,p_group:group,p_work_date:p.date,p_machine_id:p.machineId,
            p_quantity:group==='ผลิต'?p.quantity:null,p_defective:group==='ผลิต'?p.defective:null,
            p_screen_items:group==='สกรีน'?p.items:null,p_screen_defects:group==='สกรีน'?p.screenDefects:null,
            p_production_defects:group==='สกรีน'?p.productionDefects:null,p_note:p.note||''
          })});
        }
      } catch(error) { if(error.code==='REQUEST_REJECTED')error.serverRejected=true; throw error; }
      return verifySaved(result);
    }
    if (module==='package07' && action==='work.end.time-only') {
      if(!p.id || !p.requestId)throw fail('ข้อมูลจบงานไม่ครบ กรุณาลองใหม่','VALIDATION_ERROR');
      const result=await call('/rest/v1/rpc/work_session_end_time_only',{method:'POST',body:JSON.stringify({p_id:p.id,p_request_id:p.requestId})});
      return verifySaved(result);
    }
    if (module==='package07' && action==='work.end') {
      if(!p.id || !p.requestId || !Number.isInteger(p.quantity) || p.quantity<0)throw fail('กรุณาระบุจำนวนเต็มตั้งแต่ 0 ขึ้นไป','VALIDATION_ERROR');
      const result=await call('/rest/v1/rpc/work_session_end',{method:'POST',body:JSON.stringify({p_id:p.id,p_request_id:p.requestId,p_quantity:p.quantity})});
      return verifySaved(result);
    }
    if (module==='package07' && action==='work.end.screen') {
      if(!p.id || !p.requestId || !Number.isInteger(p.quantity) || p.quantity<0 || !Number.isSafeInteger(p.expectedScreenVersion) || p.expectedScreenVersion<1)throw fail('กรุณาตรวจรายละเอียดงานสกรีนก่อนจบงาน','VALIDATION_ERROR');
      const result=await call('/rest/v1/rpc/work_session_end_screen',{method:'POST',body:JSON.stringify({p_id:p.id,p_request_id:p.requestId,p_quantity:p.quantity,p_expected_screen_version:p.expectedScreenVersion})});
      return verifySaved(result);
    }
    if (module==='package07' && action==='production.work.read') {
      const from=p.from || null, to=p.to || null, limit=Number(p.limit ?? 20), offset=Number(p.offset ?? 0);
      const ids=Array.isArray(p.sessionIds)?p.sessionIds:[];
      if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) ||
        !Number.isInteger(limit) || limit<1 || limit>100 || !Number.isInteger(offset) || offset<0 ||
        ids.some(id=>typeof id!=='string'||!/^[-0-9a-f]{36}$/i.test(id))) throw fail('ตัวกรองประวัติงานผลิตไม่ถูกต้อง','VALIDATION_ERROR');
      return call('/rest/v1/rpc/production_work_read',{method:'POST',body:JSON.stringify({p_from:from,p_to:to,p_limit:limit,p_offset:offset,p_work_session_ids:ids})});
    }
    if (module==='package07' && action==='production.work.save') {
      const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
      if (!p.workSessionId || !p.requestId || !Number.isSafeInteger(p.expectedVersion) || p.expectedVersion<0 ||
        !integer(p.quantity,1,1000000000) || !integer(p.defective,0,p.quantity) || typeof p.note!=='string' || p.note.length>500)
        throw fail('จำนวนผลิตต้องเป็นจำนวนเต็ม 1 ถึง 1,000,000,000 ใบ และของเสียต้องไม่เกินยอดผลิต','VALIDATION_ERROR');
      const saved=await call('/rest/v1/rpc/production_work_save',{method:'POST',body:JSON.stringify({p_work_session_id:p.workSessionId,p_request_id:p.requestId,p_expected_version:p.expectedVersion,p_quantity:p.quantity,p_defective:p.defective,p_note:p.note})});
      const check=await call('/rest/v1/rpc/production_work_read',{method:'POST',body:JSON.stringify({p_from:null,p_to:null,p_limit:1,p_offset:0,p_work_session_ids:[p.workSessionId]})});
      if (!check?.items?.[0] || check.items[0].version!==saved.version || check.items[0].quantity!==p.quantity || check.items[0].defective!==p.defective || check.items[0].note!==p.note)
        throw fail('บันทึกแล้วแต่ตรวจข้อมูลผลิตกลับไม่สำเร็จ กรุณาโหลดข้อมูลก่อนส่งซ้ำ','INCOMPLETE_WRITE');
      return check.items[0];
    }
    if (module==='package07' && action==='production.work.end') {
      if (!p.id || !p.requestId || !Number.isSafeInteger(p.expectedProductionVersion) || p.expectedProductionVersion<1)
        throw fail('กรุณาโหลดรายละเอียดผลิตล่าสุดก่อนจบงาน','VALIDATION_ERROR');
      const result=await call('/rest/v1/rpc/production_work_end',{method:'POST',body:JSON.stringify({p_id:p.id,p_request_id:p.requestId,p_expected_production_version:p.expectedProductionVersion})});
      return verifySaved(result);
    }
    if (module==='package07' && action==='ot.read') return overtime().history(p);
    if (module==='package07' && action==='ot.detail') return overtime().detail(p.id,p.scope||"self",{signal,onPhase});
    if (module==='package07' && action==='ot.recover') return overtime().recover(p.owner_id);
    if (module==='package07' && action==='ot.abandon') return overtime().abandon(p.owner_id);
    if (module==='package07' && action==='ot.edit.recover') return overtime().recoverEdit(p.owner_id);
    if (module==='package07' && action==='ot.edit.abandon') return overtime().abandonEdit(p.owner_id);
    if (module==='package07' && action==='ot.edit') return overtime().edit(p);
    if (module==='package07' && action==='ot.submit') return overtime().submit(p);
    if (module==='package09') {
      if(action==='leave.read')return leave().list(p.scope||'self');
      if(action==='leave.history')return leave().historyPage({limit:p.limit,offset:p.offset,status:p.status,from:p.from,to:p.to,dateBasis:p.dateBasis});
      if(action==='leave.manager.queue')return leave().managerQueuePage(p,{signal});
      if(action==='leave.manager.report')return leave().managerReportPage(p,{signal});
      if(action==='leave.admin.history') {
        await userId();
        if(claims?.app_metadata?.role!=='admin')throw fail('ไม่มีสิทธิ์ดูคำขอลาทุกคน','PERMISSION_DENIED');
        const from=p.from||null,to=p.to||null,employeeId=p.employeeId||null,group=p.group||null;
        const status=p.status||'all',dateBasis=p.dateBasis||'leave',query=String(p.query||'').trim();
        const limit=Number(p.limit??25),offset=Number(p.offset??0);
        const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
        if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))
          ||Boolean(from)!==Boolean(to)||(from&&to&&from>to)||(employeeId&&!uuid.test(employeeId))
          ||(group&&!['ออฟฟิศ','สกรีน','ผลิต','ขนส่ง'].includes(group))
          ||!['all','pending','approved','rejected','cancelled'].includes(status)||!['leave','submitted'].includes(dateBasis)
          ||!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||query.length>100)
          throw fail('ตัวกรองคำขอลาไม่ถูกต้อง','VALIDATION_ERROR');
        return call('/rest/v1/rpc/factory_leave_admin_history_page',{method:'POST',body:JSON.stringify({
          p_from:from,p_to:to,p_status:status,p_date_basis:dateBasis,p_employee_id:employeeId,p_group:group,
          p_query:query,p_limit:limit,p_offset:offset
        })});
      }
      if(action==='leave.calendar')return leave().calendar(p.month);
      if(action==='leave.options')return leave().options();
      if(action==='leave.entitlement')return leave().entitlement(p,{signal});
      if(action==='leave.detail')return leave().detail(p.id,{signal});
      if(action==='leave.images')return leave().images(p.id,{signal});
      if(action==='leave.recover')return leave().recover();
      if(action==='leave.mutate')return leave().mutate(p.operation,p);
      if(action==='leave.submit')return leave().mutate('create',p);
      if(action==='leave.proxy.submit') {
        await userId();
        if(claims?.app_metadata?.role!=='admin')throw fail('การยื่นลาแทนใช้ได้เฉพาะ Admin','PERMISSION_DENIED');
        return leave().adminProxySubmit(p);
      }
      if(action==='leave.cancel')return leave().mutate('cancel',p);
      if(action==='leave.review')return leave().mutate('review',{...p,reason:p.rejectionReason||(p.decision==='approved'?'อนุมัติคำขอลา':'')});
    }
    if (module==='package08' && action==='calendar.read') {
      if(typeof p.month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.month)||p.month.startsWith('0000'))throw fail('กรุณาเลือกเดือนให้ถูกต้อง','VALIDATION_ERROR');
      const filters={'payload->>date':`like.${p.month}-*`}; if(p.group) filters.group_name=`eq.${canonical(p.group)}`;
      const result=await allRows('calendar',filters);
      const role=claims?.app_metadata?.role;
      const allWorkGroups=['ออฟฟิศ','สกรีน','ผลิต','ขนส่ง'];
      let groups;
      if(role==='admin'||role==='executive') groups=allWorkGroups;
      else {
        const id=await userId();
        const memberships=await call('/rest/v1/employee_groups?select=group_name,employee_id,active&employee_id=eq.'+encodeURIComponent(id)+'&active=eq.true');
        groups=[...new Set(memberships.map(r=>canonical(r.group_name)))].filter(g=>allWorkGroups.includes(g));
      }
      const approvedLeaves=await leave().calendar(p.month);
      return {groups,month:p.month,entries:result.filter(r=>r.date?.startsWith(p.month)),approvedLeaves};
    }
    if (module==='package08' && action==='calendar.save') {
      const [existing]=await rows('calendar',{group_name:`eq.${canonical(p.group)}`, 'payload->>date':`eq.${p.date}`});
      const values={...p,group:canonical(p.group)==='ออฟฟิศ'?'ออฟฟิต':p.group};
      return existing ? update(existing.id,'calendar',values,'แก้ไขปฏิทิน') : insert('calendar',values,canonical(p.group));
    }
    if (module==='package08' && action==='calendar.batch.save') {
      const entries=Array.isArray(p.entries)?p.entries:[];
      const settled=await Promise.allSettled(entries.map(entry=>dispatch(module,'calendar.save',entry)));
      return {saved:settled.flatMap((result,index)=>result.status==='fulfilled'?[{entry:entries[index],record:result.value}]:[]),
        failed:settled.flatMap((result,index)=>result.status==='rejected'?[{entry:entries[index],message:String(result.reason?.message||'บันทึกไม่สำเร็จ')}]:[])};
    }
    if (module==='package08' && action==='calendar.notifications.read') return [];
    if (module==='package09' && ['leave.notifications.read','leave.notices.read'].includes(action)) return [];
    if (module==='package10' && action==='attendance.notifications.read') return [];
    if (module==='package10' && action==='attendance.manager') return {pendingLeaves:(await rows('leaveRequests',{ 'payload->>status':'eq.pending'})).length,date:bangkokToday(),source:{kind:'real'}};
    if (module==='package10' && action==='profile.read') {
      const id=await userId();
      const [employees,groups,cards]=await Promise.all([
        call('/rest/v1/employees?select=id,employee_name,employee_code,main_group,active&id=eq.'+encodeURIComponent(id)),
        call('/rest/v1/employee_groups?select=group_name,active&employee_id=eq.'+encodeURIComponent(id)+'&active=eq.true&order=group_name.asc'),
        call('/rest/v1/employee_rfid_cards?select=card_uid,active&employee_id=eq.'+encodeURIComponent(id)+'&active=eq.true&order=card_uid.asc')
      ]);
      const employee=employees?.[0];
      if(!employee || employee.id!==id || employee.active!==true) throw fail('ไม่มีสิทธิ์ดูข้อมูลบัญชีนี้','PERMISSION_DENIED');
      return {id:employee.id,name:employee.employee_name,code:employee.employee_code||null,rfidUids:[...new Set((cards||[]).filter(card=>card.active===true).map(card=>String(card.card_uid||'').trim()).filter(Boolean))],mainGroup:canonical(employee.main_group),groups:[...new Set((groups||[]).filter(row=>row.active===true).map(row=>canonical(row.group_name)).filter(Boolean))],source:{kind:'real'}};
    }
    if (module==='package10' && action==='profile.attendance.read') {
      const id=await userId();
      const first= p.period==='second' ? 16 : 1;
      const lastDay=new Date(Date.UTC(Number(p.month.slice(0,4)),Number(p.month.slice(5,7)),0)).getUTCDate();
      const last=p.period==='first' ? 15 : lastDay;
      const from=p.month+'-'+String(first).padStart(2,'0');
      const to=p.month+'-'+String(last).padStart(2,'0');
      const params=new URLSearchParams({select:'id,owner_id,payload,created_at',category:'eq.attendance',owner_id:`eq.${id}`,order:'created_at.asc',limit:'1000'});
      params.append('payload->>date',`gte.${from}`);params.append('payload->>date',`lte.${to}`);
      const [data,rfidHistory]=await Promise.all([
        call('/rest/v1/factory_records?'+params,{signal}),
        readRfidAttendance(from,to,{employeeId:id,signal})
      ]);
      const historyByDate=new Map((data||[]).map(row=>{
        const payload=row?.payload;
        if(row?.owner_id!==id || !payload || typeof payload!=='object' || !/^\d{4}-\d{2}-\d{2}$/.test(payload.date||'') || payload.date<from || payload.date>to) throw fail('รูปแบบประวัติเวลาไม่ถูกต้อง','INVALID_ATTENDANCE_DATA');
        for(const field of ['checkIn','checkOut']) if(payload[field]!=null && (typeof payload[field]!=='string' || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(payload[field]))) throw fail('รูปแบบเวลาในประวัติไม่ถูกต้อง','INVALID_ATTENDANCE_DATA');
        return [payload.date,{id:row.id,date:payload.date,checkIn:payload.checkIn||null,checkOut:payload.checkOut||null,status:typeof payload.status==='string'?payload.status:null,detail:typeof payload.detail==='string'?payload.detail:null,recordSource:'legacy',lateMinutes:null,earlyLeaveMinutes:null,overtimeMinutes:null,workdayCredit:null}];
      }));
      for(const row of rfidHistory){
        if(row.employeeId!==id || row.date<from || row.date>to) throw fail('ข้อมูล RFID ไม่ตรงกับบัญชีหรือช่วงวันที่','INVALID_ATTENDANCE_DATA');
        historyByDate.set(row.date,row);
      }
      const history=[...historyByDate.values()].sort((a,b)=>a.date.localeCompare(b.date)||String(a.id).localeCompare(String(b.id)));
      const daysWithRecords=new Set(history.map(row=>row.date)).size;
      const rfidRows=history.filter(row=>row.recordSource==='rfid');
      const completedCredits=rfidRows.filter(row=>row.workdayCredit!==null&&row.workdayCredit!==undefined);
      const rfidTotals=rfidRows.length?{
        creditedWorkDays:completedCredits.length?completedCredits.reduce((sum,row)=>sum+row.workdayCredit,0):null,
        lateMinutes:rfidRows.reduce((sum,row)=>sum+(row.lateMinutes||0),0),
        earlyLeaveMinutes:rfidRows.reduce((sum,row)=>sum+(row.earlyLeaveMinutes||0),0),
        overtimeMinutes:rfidRows.reduce((sum,row)=>sum+(row.overtimeMinutes||0),0)
      }:{};
      return {month:p.month,period:p.period,from,to,history,summary:{daysWithRecords,completeEntries:history.filter(row=>row.checkIn&&row.checkOut).length,missingCheckOut:history.filter(row=>row.checkIn&&!row.checkOut).length,...rfidTotals},source:{kind:'real',asOf:new Date().toISOString()}};
    }
    if (module==='package10' && action==='attendance.read') {
      const id=await userId();
      const lastDay=new Date(Date.UTC(Number(p.month.slice(0,4)),Number(p.month.slice(5,7)),0)).getUTCDate();
      const monthStart=p.month+'-01',monthEnd=p.month+'-'+String(lastDay).padStart(2,'0');
      const [attendance,calendarRows,leaves,rfidRows] = await Promise.all([
        rows('attendance',{owner_id:`eq.${id}`, 'payload->>date':`gte.${p.month}-01`}),
        rows('calendar',{ 'payload->>date':`gte.${p.month}-01`}),
        rows('leaveRequests',{owner_id:`eq.${id}`}),
        readRfidAttendance(monthStart,monthEnd,{employeeId:id,signal})
      ]);
      const historyByDate=new Map(attendance.filter(r=>r.date?.startsWith(p.month)).map(r=>[r.date,{...r,date:r.date,checkIn:r.checkIn||null,checkOut:r.checkOut||null,status:r.status||({'present':'present-full','leave':'leave','absent':'absent','holiday':'holiday'}[r.workdayStatus]||'unrecorded'),lateMinutes:Number(r.lateMinutes)||0,earlyLeaveMinutes:Number(r.earlyLeaveMinutes)||0,overtimeMinutes:Number(r.overtimeMinutes)||0,workdayCredit:null,recordSource:'legacy'}]));
      for(const row of rfidRows){if(row.employeeId!==id)throw fail('ข้อมูล RFID ไม่ตรงกับบัญชี','INVALID_ATTENDANCE_DATA');historyByDate.set(row.date,row);}
      const history=[...historyByDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
      const today=history.find(r=>r.date===bangkokToday())||{date:bangkokToday(),checkIn:null,checkOut:null,status:'unrecorded',lateMinutes:0,earlyLeaveMinutes:0,overtimeMinutes:0};
      const calendarDays=calendarRows.filter(r=>r.date?.startsWith(p.month)).map(r=>({date:r.date,status:({'เต็มวัน':'scheduled','ครึ่งวัน':'present-half','หยุด':'holiday'}[r.status]||'scheduled')}));
      const myLeaves=leaves.filter(r=>r.employeeId===id && ['approved','pending'].includes(r.status) && r.startDate<=bangkokToday() && r.endDate>=bangkokToday());
      const status=today.status==='unrecorded' && myLeaves.some(r=>r.status==='approved') ? 'leave' : today.status;
      const completeRfid=history.filter(r=>r.recordSource==='rfid'&&r.workdayCredit!==null&&r.workdayCredit!==undefined);
      const legacyAttendedDates=new Set(history.filter(r=>r.recordSource==='legacy'&&r.checkIn&&!rfidRows.some(scan=>scan.date===r.date)).map(r=>r.date));
      const attendanceDays=completeRfid.length||legacyAttendedDates.size?completeRfid.reduce((sum,r)=>sum+r.workdayCredit,0)+legacyAttendedDates.size:null;
      const knownRfid=rfidRows.length>0;
      const summary={attendanceDays,leaveDays:history.some(r=>r.status==='leave')?history.filter(r=>r.status==='leave').length:null,absentDays:history.some(r=>r.status==='absent')?history.filter(r=>r.status==='absent').length:null,lateMinutes:knownRfid?rfidRows.reduce((s,r)=>s+(r.lateMinutes||0),0):null,earlyLeaveMinutes:knownRfid?rfidRows.reduce((s,r)=>s+(r.earlyLeaveMinutes||0),0):null,overtimeMinutes:knownRfid?rfidRows.reduce((s,r)=>s+(r.overtimeMinutes||0),0):null};
      return {...today,workdayStatus:status,absent:status==='absent',leaveStatus:myLeaves.find(r=>r.status==='approved')?.type||null,month:p.month,period:p.period,history,calendarDays,summary,source:{kind:'real',asOf:new Date().toISOString()}};
    }
    if (module==='package03' && action==='attendance.read') {
      return {attendance:await rows('attendance')};
    }
    if (module==='package03' && action==='attendance.dashboard') {
      const role=claims?.app_metadata?.role;
      if(!['executive','admin'].includes(role)) throw fail('ไม่มีสิทธิ์ดูรายงานผู้บริหาร','PERMISSION_DENIED');
      const employeeId=await userId();
      const today=bangkokToday();
      const todayOnly=p.todayOnly===true;
      let range;
      try { range=todayOnly ? {startDate:today,endDate:today,days:1} : validateAttendanceRange(String(p.startDate||today),String(p.endDate||today)); }
      catch(error) { throw fail(error.message,error.code||'RANGE_INVALID'); }
      const selfQuery=new URLSearchParams({select:'id,active',id:`eq.${employeeId}`,limit:'1'});
      const selfRows=await call('/rest/v1/employees?'+selfQuery,{signal});
      if(!Array.isArray(selfRows)||selfRows.length!==1||selfRows[0].active!==true) throw fail('ไม่มีสิทธิ์ดูรายงานผู้บริหาร','PERMISSION_DENIED');

      const employeeQuery=new URLSearchParams({select:'id,employee_name,employee_code,main_group,active',order:'employee_name.asc,id.asc',limit:'1001'});
      const groupQuery=new URLSearchParams({select:'employee_id,group_name',active:'eq.true',order:'employee_id.asc,group_name.asc',limit:'5001'});
      const [employeeRows,membershipRows]=await Promise.all([
        call('/rest/v1/employees?'+employeeQuery,{signal}),
        call('/rest/v1/employee_groups?'+groupQuery,{signal})
      ]);
      if(employeeRows.length>=1000) throw fail('รายชื่อพนักงานในขอบเขตสิทธิ์เกินเพดานที่รองรับ กรุณาติดต่อผู้ดูแลให้จำกัดขอบเขตกลุ่มงาน','TOO_MANY_EMPLOYEES');
      if(membershipRows.length>=1000) throw fail('ข้อมูลกลุ่มงานในขอบเขตสิทธิ์เกินเพดานที่รองรับ กรุณาติดต่อผู้ดูแลระบบ','TOO_MANY_GROUPS');
      const membershipsByEmployee=new Map();
      for(const membership of membershipRows){
        const list=membershipsByEmployee.get(membership.employee_id)||[];
        if(membership.group_name) list.push(canonical(membership.group_name));
        membershipsByEmployee.set(membership.employee_id,list);
      }
      const people=employeeRows.map(person=>({
        id:person.id,
        name:String(person.employee_name||'—'),
        employeeCode:person.employee_code||null,
        active:person.active===true,
        groups:[...new Set([person.main_group,...(membershipsByEmployee.get(person.id)||[])].filter(Boolean).map(canonical))].sort((a,b)=>a.localeCompare(b,'th'))
      }));

      const dashboard=await call('/rest/v1/rpc/factory_attendance_manager_dashboard',{
        method:'POST',
        body:JSON.stringify({p_start_date:range.startDate,p_end_date:range.endDate,p_today_only:todayOnly}),
        signal
      });
      if(!dashboard||typeof dashboard.current_date!=='string'||!Array.isArray(dashboard.rows))
        throw fail('รูปแบบผลรายงานเวลาจาก Supabase ไม่ถูกต้อง','INVALID_ATTENDANCE_DATA');
      const effectiveRange=validateAttendanceRange(String(dashboard.start_date||''),String(dashboard.end_date||''));
      const serverToday=String(dashboard.current_date);
      validateAttendanceRange(serverToday,serverToday);
      if((!todayOnly&&(effectiveRange.startDate!==range.startDate||effectiveRange.endDate!==range.endDate))||
         (todayOnly&&(effectiveRange.startDate!==serverToday||effectiveRange.endDate!==serverToday)))
        throw fail('วันที่หรือช่วงจาก Supabase ไม่ตรงกับคำขอ','INVALID_ATTENDANCE_DATA');
      const [rfidRows]=await Promise.all([
        readRfidAttendance(effectiveRange.startDate,effectiveRange.endDate,{signal})
      ]);
      const rawByEmployeeDate=new Map(dashboard.rows.map(row=>{
        const legacy={
        id:row.record_id,
        employeeId:row.employee_id,
        group:row.group_name,
        date:row.attendance_date,
        checkIn:row.check_in,
        checkOut:row.check_out,
        recordSource:'legacy'
        };
        return [`${legacy.employeeId}|${legacy.date}`,legacy];
      }));
      for(const row of rfidRows) rawByEmployeeDate.set(`${row.employeeId}|${row.date}`,row);
      const rawAttendance=[...rawByEmployeeDate.values()];
      const allNormalized=normalizeExecutiveAttendanceRows(rawAttendance,people,effectiveRange);
      const daily=todayOnly?allNormalized:[];
      const term=String(p.search??p.name??'').trim().toLocaleLowerCase('th');
      const selectedGroup=String(p.group||'').trim();
      const matched=people.filter(person=>{
        const searchMatch=!term||person.name.toLocaleLowerCase('th').includes(term)||String(person.employeeCode||'').toLocaleLowerCase('th').includes(term);
        const groupMatch=!selectedGroup||person.groups.includes(canonical(selectedGroup));
        return searchMatch&&groupMatch;
      });
      const matchedIds=new Set(matched.map(person=>person.id));
      const mappedRows=allNormalized.filter(row=>matchedIds.has(row.employeeId));
      const summaries=summarizeExecutiveAttendance(matched,mappedRows,allNormalized.length>0);
      return {
        employees:people,
        availableGroups:[...new Set(people.flatMap(person=>person.groups))].sort((a,b)=>a.localeCompare(b,'th')),
        summaries,
        daily,
        startDate:effectiveRange.startDate,
        endDate:effectiveRange.endDate,
        currentDate:serverToday,
        attendanceRowCount:allNormalized.length,
        source:{kind:'real',asOf:new Date().toISOString(),timeZone:'Asia/Bangkok',recordSource:'factory_records:attendance + employee_rfid_daily_attendance'}
      };
    }
    if (module==='package06' && action==='reports.read') {
      if(!['today','week','month'].includes(p.period)) throw fail('เลือกรอบรายงานไม่ถูกต้อง','VALIDATION_ERROR');
      return call('/rest/v1/rpc/factory_work_report_summary',{method:'POST',signal,body:JSON.stringify({p_period:p.period})});
    }
    if (module==='package06' && action==='reports.inbox.read') return [];
    if (module==='package06' && action==='reports.notifications.read') return [];
    if (module==='package06' && action==='reports.preview.create') throw fail('การสร้างรายงานยังไม่ได้เชื่อมแหล่งข้อมูลจริง','NOT_CONFIGURED');
    if (module==='package11' && action==='admin.read') {
      const audit=(await readAdminAuditPage({}, {signal})).items;
      const employees=await call('/rest/v1/employees?select=id'); return {moduleCount:10,auditCount:audit.length,employeeCount:employees.length,status:'real',auditLog:audit};
    }
    if (module==='package11' && action==='admin.audit.list') return readAdminAuditPage(p.filters||{}, {signal});
    if (module==='package11' && action==='admin.audit.detail') return readAdminAuditDetail(p.id, {signal});
    if(module==='package11' && action==='records.options')return call('/rest/v1/rpc/factory_admin_record_options',{method:'POST',body:'{}'});
    if(module==='package11' && action==='records.detail')return call('/rest/v1/rpc/factory_admin_record_read',{method:'POST',body:JSON.stringify({p_id:p.id,p_category:p.category})});
    if(module==='package11' && action==='records.correct')return call('/rest/v1/rpc/factory_admin_record_save',{method:'POST',body:JSON.stringify({p_category:p.category,p_id:p.id,p_owner:p.owner,p_group:p.group,p_expected_updated_at:p.expectedUpdatedAt,p_request_id:p.requestId,p_input:p.input,p_reason:p.reason})});
    if (module==='package11' && action==='records.list') {
      if (p.category==='employees') {
        const [employees,memberships]=await Promise.all([
          call('/rest/v1/employees?select=id,employee_name,main_group,active,employee_code&order=employee_name.asc&limit=1000',{signal}),
          call('/rest/v1/employee_groups?select=employee_id,group_name,active&active=eq.true&order=employee_id.asc,group_name.asc&limit=1000',{signal})
        ]);
        if(!Array.isArray(employees)||employees.length>=1000)throw fail('Employee directory is too large to classify safely','TOO_MANY_EMPLOYEES');
        if(!Array.isArray(memberships)||memberships.length>=1000)throw fail('Employee group directory is too large to classify safely','TOO_MANY_GROUPS');
        const groupsByEmployee=new Map(),conflictedEmployees=new Set();
        for(const row of memberships){
          if(row?.active!==true||!row?.employee_id||!row?.group_name)continue;
          const group=row.group_name,groups=groupsByEmployee.get(row.employee_id)||[];
          if(groups.includes(group))conflictedEmployees.add(row.employee_id);
          else groups.push(group);
          groupsByEmployee.set(row.employee_id,groups);
        }
        return employees.map(person=>{
          const groups=groupsByEmployee.get(person.id)||[];
          const mainGroup=canonical(person.main_group);
          const hasMainGroupMembership=groups.some(group=>canonical(group)===mainGroup);
          const role=conflictedEmployees.has(person.id)||!mainGroup||!hasMainGroupMembership?'none':groups.includes('Admin')?'admin':groups.includes('ผู้บริหาร')?'executive':groups.length?'employee':'none';
          return {...person,main_group:mainGroup,name:person.employee_name,group:mainGroup,groups:[...new Set(groups.map(canonical))],role};
        });
      }
      return rows(p.category);
    }
    if (module==='package11' && action==='records.save') {
      if(p.category==='attendance') {
        const values=p.values||{};
        if(claims?.app_metadata?.role!=='admin')throw fail('เฉพาะ Admin เท่านั้นที่ลงเวลาแทนได้','PERMISSION_DENIED');
        if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(values.employeeId||''))
          throw fail('กรุณาเลือกพนักงานเจ้าของรายการ','VALIDATION_ERROR');
        return call('/rest/v1/rpc/factory_admin_attendance_save',{method:'POST',body:JSON.stringify({
          p_id:p.id||null,p_employee_id:values.employeeId,p_date:values.date,
          p_check_in:values.checkIn||null,p_check_out:values.checkOut||null,
          p_expected_updated_at:p.expectedBefore?.updatedAt||null,
          p_request_id:p.requestId,p_reason:p.reason
        })});
      }
      if (p.category==='employees') throw fail('จัดการพนักงานผ่านหน้าจัดการพนักงานโดยตรง','NOT_CONFIGURED');
      if (GENERIC_ADMIN_WRITE_BLOCKED.has(p.category)) throw fail('หมวดงานนี้ต้องใช้ workflow เฉพาะ และไม่รองรับการแก้ประวัติผ่านรายการ Admin ทั่วไป','PERMISSION_DENIED');
      return p.id ? update(p.id,p.category,p.values,p.reason) : insert(p.category,p.values,p.values?.group || GROUP_BY_CATEGORY[p.category]);
    }
    throw fail('ฟังก์ชันนี้ยังไม่ได้เชื่อมฐานข้อมูลจริง','NOT_CONFIGURED');
  }
  async function currentGroup() {
    const id=await userId(); const data=await call('/rest/v1/employees?select=main_group&id=eq.'+encodeURIComponent(id));
    if(!data?.[0]?.main_group) throw fail('ไม่พบกลุ่มงานหลักของบัญชี','PERMISSION_DENIED'); return canonical(data[0].main_group);
  }
  async function currentName() {
    const id=await userId(); const data=await call('/rest/v1/employees?select=employee_name&id=eq.'+encodeURIComponent(id));
    if(!data?.[0]?.employee_name) throw fail('ไม่พบบัญชีพนักงานที่ใช้งาน','PERMISSION_DENIED'); return data[0].employee_name;
  }
  return Object.freeze({ request:dispatch });
}















