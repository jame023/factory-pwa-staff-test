import { readNotificationTarget } from '../../js/notification-destination.js?v=1.3.436';
import { readNotificationReport } from '../../js/notification-client.js?v=1.3.436';
import { notificationReport } from '../../js/notification-report.js?v=1.3.436';
import { notificationMetricTone } from '../../js/notification-display.js?v=1.3.436';
import * as api from '../../adapters/package06.js?v=1.3.436';
import { escapeHtml as e, thaiDate } from '../../js/utils.js?v=1.3.436';

const periods=[['today','วันนี้'],['week','สัปดาห์นี้'],['month','เดือนนี้']];
const numeric=value=>typeof value==='number'?value:typeof value==='string'&&value.trim()?Number(value):NaN;
const number=value=>Number.isFinite(numeric(value))&&numeric(value)>=0?numeric(value).toLocaleString('th-TH'):'—';
const duration=minutes=>Number.isFinite(numeric(minutes))&&numeric(minutes)>=0?`${String(Math.floor(numeric(minutes)/60)).padStart(2,'0')}:${String(numeric(minutes)%60).padStart(2,'0')}`:'—';
const metric=(label,value,unit='',key='')=>'<div class="report-category-metric"><span>'+e(label)+'</span><strong data-metric-tone="'+notificationMetricTone(key,value)+'">'+e(number(value))+(unit?' '+e(unit):'')+'</strong></div>';
const textMetric=(label,value)=>'<div class="report-category-metric"><span>'+e(label)+'</span><strong>'+e(value)+'</strong></div>';
function categoryCard(category,title,value,unit,metrics,note='') {
  const primaryCount=Number.isFinite(numeric(value))&&numeric(value)>0?'positive':'neutral';
  return '<section class="card card-pad report-category-card" data-work-category="'+category+'"><header><h2>'+e(title)+'</h2></header><div class="report-category-primary"><strong data-primary-count="'+primaryCount+'">'+e(number(value))+'</strong><span>'+e(unit)+'</span></div><div class="report-category-metrics">'+metrics.join('')+'</div>'+(note?'<p class="small-muted">'+e(note)+'</p>':'')+'</section>';
}
function reportCategories(data) {
  const c=data.categories;
  return [
    c.attendance ? categoryCard('attendance','เวลาเข้า–ออก',c.attendance.records,'รายการ',[metric('มาทำงาน',c.attendance.present,'','present'),metric('มาสาย',c.attendance.late,'','late'),metric('ขาดงาน',c.attendance.absent,'','absent')]) : '',
    c.leave ? categoryCard('leave','การลา',c.leave.requests,'คำขอ',[metric('อนุมัติ',c.leave.approved,'','approved'),metric('รอตรวจ',c.leave.pending,'','pending'),metric('ปฏิเสธ',c.leave.rejected,'','rejected')]) : '',
    c.calendar ? categoryCard('calendar','ปฏิทินงาน',c.calendar.entries,'วัน',[metric('กำหนดทำงาน',c.calendar.workdays),metric('วันหยุด',c.calendar.holidays)]) : '',
    c.workSessions ? categoryCard('workSessions','เริ่มงาน–จบงาน',c.workSessions.total,'งาน',[metric('จบงานแล้ว',c.workSessions.completed,'','completed'),metric('กำลังทำ',c.workSessions.inProgress,'','inProgress'),metric('สกรีน',c.workSessions.screen),metric('ผลิต',c.workSessions.production)]) : '',
    c.screen ? categoryCard('screen','งานสกรีน',c.screen.entries,'รายการ',[metric('แพ็คดี',c.screen.goodPacks,'แพ็ค','goodPacks'),metric('เสียจากสกรีน',c.screen.screenDefects,'ขวด','screenDefects'),metric('เสียจากผลิต',c.screen.productionDefects,'ขวด','productionDefects')],'นับรายการจากแบบฟอร์มสกรีนเดิม; งานที่ผูกกับเริ่มงาน–จบงานแสดงในหมวดนั้น') : '',
    c.production ? categoryCard('production','งานผลิต',c.production.entries,'รายการ',[metric('ผลิต',c.production.quantity,'ใบ'),metric('ของเสีย',c.production.defective,'ใบ','defective')]) : '',
    c.delivery ? categoryCard('delivery','การขนส่ง',c.delivery.entries,'รายการ',[metric('จำนวนสินค้าที่ส่ง',c.delivery.quantity)]) : '',
    c.overtime ? categoryCard('overtime','ทำงานล่วงเวลา (OT)',c.overtime.reports,'รายงาน',[metric('พนักงาน',c.overtime.employees),textMetric('เวลารวม',duration(c.overtime.minutes))]) : ''
  ].join('');
}
export async function render(root,context){
  const target=readNotificationTarget(location.hash);
  let selected='today',generation=0;
  const draw=async()=>{
    const version=++generation;
    root.innerHTML='<p class="page-loading">กำลังโหลดสรุปการทำงาน…</p>';
    try{
      if(target.reportRequested&&!target.reportId)throw new Error('หมายเลขรายงานในลิงก์ไม่ถูกต้อง');
      const data=target.reportId?notificationReport(await readNotificationReport(target.reportId,{signal:context.signal})):await api.readReport(selected);
      if(version!==generation||context.signal?.aborted)return;
      if(!data.categories)throw new Error('ข้อมูลสรุปหมวดงานยังไม่ครบ กรุณารีเฟรชหรือติดต่อผู้ดูแล');
      const stored=Boolean(target.reportId);
      const label=stored?(data.notificationKind==='daily_report'?'สรุปรายวัน':'สรุปรายสัปดาห์')+' • '+thaiDate(data.source.from)+(data.source.to!==data.source.from?' – '+thaiDate(data.source.to):''):periods.find(([key])=>key===selected)?.[1]||selected;
      const generated=Number.isFinite(Date.parse(data.source.asOf))?new Intl.DateTimeFormat('th-TH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Bangkok'}).format(new Date(data.source.asOf)):'ไม่ระบุเวลาจัดทำ';
      root.innerHTML='<div class="page-heading"><div><p class="eyebrow">รายงานการทำงาน</p><h1>สรุปผลการทำงาน</h1><p>สรุปข้อมูลจากทุกหมวดงานในช่วงที่เลือก</p></div><button class="button" data-refresh>รีเฟรช</button></div>'+
        (stored?'<p class="notice">กำลังดูฉบับรายงานที่บันทึกไว้ตามแจ้งเตือน ยอดเป็นข้อมูล ณ เวลาจัดทำ</p><a class="button" href="#/'+(context.workspace==='executive'?'executive':'employee')+'/reports">ดูสรุปปัจจุบัน</a>':'<div class="chip-row">'+periods.map(([key,title])=>'<button type="button" class="chip" data-period="'+key+'" aria-pressed="'+(key===selected)+'">'+title+'</button>').join('')+'</div>')+
        '<section class="card card-pad attendance-section"><p class="eyebrow">ช่วงสรุป</p><h2>'+e(label)+'</h2><p class="small-muted">อัปเดต '+e(generated)+' · เวลาไทย</p></section>'+
        '<section class="report-categories attendance-section" aria-label="สรุปทุกหมวดการทำงาน">'+reportCategories(data)+'</section>'+
        '<section class="card card-pad attendance-section"><p class="eyebrow">ผู้บันทึกยอดผลิตสูงสุดในช่วงนี้</p><h2>'+e(data.outstanding||'—')+'</h2><p class="small-muted">จัดอันดับจากยอดผลิตที่บันทึก ไม่ใช่การประเมินผลงาน</p></section>';
      root.querySelectorAll('[data-period]').forEach(button=>button.addEventListener('click',()=>{selected=button.dataset.period;void draw();}));
      root.querySelector('[data-refresh]')?.addEventListener('click',()=>void draw());
    }catch(error){
      if(version!==generation||context.signal?.aborted)return;
      root.innerHTML='<div class="notice notice-danger" role="alert">'+e(error.message||'โหลดข้อมูลสรุปไม่สำเร็จ')+'</div><button type="button" class="button" data-retry-summary>ลองใหม่</button>';
      root.querySelector('[data-retry-summary]').addEventListener('click',()=>void draw());
      context.showToast(error.message||'เชื่อมต่อ ระบบ ไม่สำเร็จ','error');
    }
  };
  context.onDataChange?.(()=>void draw());
  await draw();
}
