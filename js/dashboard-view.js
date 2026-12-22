import {createWorkCalendar,summarizeOutput} from './dashboard-data.js?v=1.3.455';
export const LABELS=Object.freeze({attendance:'เวลาเข้างาน',leave:'การลา',screen:'งานสกรีน',production:'งานผลิต',delivery:'งานขนส่ง',calendar:'ปฏิทินการมาทำงาน'});
export const esc=value=>String(value??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=value=>typeof value==='number'?new Intl.NumberFormat('th-TH',{maximumFractionDigits:3}).format(value):esc(value);
const statusLabels={pending:'รออนุมัติ',approved:'อนุมัติแล้ว',rejected:'ปฏิเสธ',cancelled:'ยกเลิก'};
const leaveStatus=value=>/^(?:ลา(?:งาน|ป่วย|กิจ|ครึ่งวัน|เต็มวัน)?)(?:$|[\s(])/u.test(String(value||''));
function status(value){const s=statusLabels[value]||value||'ยังไม่กำหนด';const tone=/สาย|รอ|ครึ่งวัน/.test(s)?'amber':/หยุด|ขาด|ปฏิเสธ|ยกเลิก/.test(s)?'red':leaveStatus(s)?'purple':/ตรง|ทำงาน|เต็มวัน|อนุมัติ|สำเร็จ/.test(s)?'green':/ออกงาน/.test(s)?'blue':'neutral';return '<span class="sip-status '+tone+'">'+esc(s)+'</span>';}
function card(label,value,unit='',tone=''){return '<article class="sip-metric '+esc(tone)+'"><span>'+esc(label)+'</span><strong>'+fmt(value)+'</strong><small>'+esc(unit)+'</small></article>';}
function metrics(items){return '<div class="sip-metrics">'+items.join('')+'</div>';}
function table(title,headers,rows,{key='table'}={}){
 return '<section class="sip-card"><h2>'+esc(title)+'</h2><div class="sip-table-scroll" data-scroll-key="'+esc(key)+'" tabindex="0"><table role="table"><thead role="rowgroup"><tr role="row">'+headers.map(x=>'<th role="columnheader" scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody role="rowgroup">'+
 (rows.length?rows.map(r=>'<tr role="row">'+r.map((x,i)=>'<td role="cell" data-label="'+esc(headers[i])+'">'+x+'</td>').join('')+'</tr>').join(''):'<tr role="row"><td role="cell" colspan="'+headers.length+'" class="sip-empty">ไม่มีข้อมูลในช่วงที่เลือก</td></tr>')+'</tbody></table></div></section>';
}
function graph(title,rows,key){
 const series=new Map();for(const r of rows){if(r.total===null)continue;const group=series.get(r.unit)||[];group.push(r);series.set(r.unit,group);}
 return '<section class="sip-card"><h2>'+esc(title)+'</h2>'+([...series].map(([unit,values])=>{const max=Math.max(1,...values.map(r=>r.total));return '<div class="sip-graph-unit">'+esc(unit)+'</div><div class="sip-bars">'+values.map(r=>'<div class="sip-bar-row"><span>'+esc(r[key])+'</span><div class="sip-bar-track"><i style="width:'+Math.max(0,Math.min(100,r.total/max*100)).toFixed(2)+'%"></i></div><strong>'+fmt(r.total)+'</strong></div>').join('')+'</div>';}).join('')||'<p class="sip-empty">ไม่มีข้อมูล</p>')+'</section>';
}
const weekdayFormat=new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',weekday:'short'});
function calendarGrid(month,days,renderDay){
 const start=new Date(month+'-01T00:00:00Z').getUTCDay();
 return '<div class="sip-calendar"><div class="sip-week">'+['อา','จ','อ','พ','พฤ','ศ','ส'].map(d=>'<span>'+d+'</span>').join('')+'</div><div class="sip-days">'+Array.from({length:start},()=>'<div class="sip-day blank"></div>').join('')+
 days.map(day=>'<div class="sip-day"><button type="button" data-calendar-date="'+esc(day.date)+'" class="sip-day-number" data-weekday="'+esc(weekdayFormat.format(new Date(day.date+'T00:00:00Z')))+'">'+Number(day.date.slice(-2))+'</button>'+renderDay(day)+'</div>').join('')+'</div></div>';
}
export function renderDashboardData(data,{calendarGroup=null,leaveDate=null,search=''}={}){
 if(!data?.ok||!Array.isArray(data.rows))return '<section class="sip-card sip-empty">ยังไม่มีข้อมูลที่ยืนยันแล้ว</section>';
 const rows=data.rows,extra=data.extra||{},section=data.section;
 if(section==='attendance'){
  const n=predicate=>rows.filter(predicate).length;
  const isLate=r=>Number.isFinite(Number(r.lateMinutes))&&r.lateMinutes!==null&&Number(r.lateMinutes)>0;
  const isLeave=r=>leaveStatus(r.status);const isHoliday=r=>/หยุด/.test(r.status||'');const absent=r=>/ขาด/.test(r.status||'');
  return metrics([card('พนักงานทั้งหมด',rows.length,'คน'),card('เข้าตรงเวลา',n(r=>r.checkIn&&r.lateMinutes!==null&&Number(r.lateMinutes)===0),'คน','green'),card('มาสาย',n(isLate),'คน','amber'),card('ยังไม่พบข้อมูล',n(r=>!r.checkIn&&!r.checkOut&&!isLeave(r)&&!isHoliday(r)&&!absent(r)),'คน'),card('ลางาน',n(isLeave),'คน','purple'),card('ออกงานแล้ว',n(r=>r.checkOut),'คน','blue'),card('ขาดงาน',n(absent),'คน','red'),card('วันหยุด',n(isHoliday),'คน')])+
  '<div class="sip-two">'+table('รายชื่อพนักงาน',['ชื่อพนักงาน','กลุ่มงาน','เวลาเข้า','เวลาออก','มาสาย (นาที)','สถานะ'],rows.map(r=>[esc(r.name),esc(r.group),esc(r.checkIn),esc(r.checkOut),fmt(r.lateMinutes),status(r.status)]))+table('สแกนบัตรล่าสุด',['เวลา','ชื่อ','กลุ่ม','ประเภท'],(extra.recentScans||[]).map(r=>[esc(r.time),esc(r.name),esc(r.group),esc(r.direction)]),{key:'scan'})+'</div>';
 }
 if(section==='calendar'){
  const month=data.from.slice(0,7);const days=createWorkCalendar(month,rows,calendarGroup);
  return '<section class="sip-card"><h2>ปฏิทินการมาทำงาน · '+esc(month)+'</h2><div class="sip-legend">'+status('เต็มวัน')+status('ครึ่งวัน')+status('หยุด')+status(null)+'</div>'+calendarGrid(month,days,day=>day.groups.map(g=>'<div class="sip-calendar-entry">'+esc(g.group)+' '+status(g.status)+'</div>').join(''))+'</section>';
 }
 if(section==='leave'){
  const month=data.from.slice(0,7);const days=createWorkCalendar(month,[]);const selected=leaveDate?rows.filter(r=>r.date===leaveDate):rows;
  return metrics([card('ลาวันนี้',extra.leaveToday??null,'คน','purple'),card('ลากิจ',extra.businessToday??null,'คน'),card('ลาป่วย',extra.sickToday??null,'คน'),card('คำขอรออนุมัติ',new Set(rows.filter(r=>r.status==='pending').map(r=>r.id)).size,'รายการ','amber')])+
  '<div class="sip-two"><section class="sip-card"><h2>ปฏิทินการลา</h2>'+calendarGrid(month,days,d=>rows.filter(r=>r.date===d.date&&['approved','pending'].includes(r.status)).map(r=>'<div class="sip-calendar-entry">'+esc(r.name)+' '+status(r.status)+'</div>').join(''))+'</section>'+table('รายละเอียดการลา'+(leaveDate?' · '+leaveDate:''),['ชื่อ','กลุ่ม','ประเภท','วันที่','วัน','สถานะ'],selected.map(r=>[esc(r.name),esc(r.group),esc(r.type),esc(r.date),fmt(r.amount),status(r.status)]))+'</div>';
 }
 if(section==='screen'||section==='production'){
  const result=summarizeOutput(rows,{from:data.from,to:data.to});
  return metrics([card('จำนวนรายการ',rows.length,'รายการ'),...result.totals.map(r=>card('ยอดในช่วงที่เลือก',r.total,r.unit,'green')),...(result.missing?[card('รายการไม่ระบุจำนวน',result.missing,'รายการ','amber')]:[]),...(section==='screen'?[card('ของเสียจากสกรีน',extra.screenDefects,'ขวด','amber'),card('ของเสียจากผลิต',extra.productionDefects,'ขวด','red')]:[])])+
  '<div class="sip-two">'+graph('ยอดรายวัน',result.byDate,'date')+graph(section==='screen'?'ยอดแยกสินค้า':'ยอดแยกเครื่องจักร',result.byLabel,'label')+'</div>'+
  table('รายละเอียดล่าสุด',['วันที่',section==='screen'?'สินค้า / เครื่อง':'เครื่องจักร','จำนวน','หน่วย'],rows.map(r=>[esc(r.date),esc(r.label),fmt(r.quantity),esc(r.unit)]));
 }
 if(section==='delivery'){
  const selected=rows.filter(r=>!search||String(r.bill||'').toUpperCase().includes(search.toUpperCase()));const delivered=rows.filter(r=>r.status==='ส่งสำเร็จ');
  // Unit and destination are not defined by existing source contract; do not invent them.
  return metrics([card('รายการขนส่ง',rows.length,'รายการ'),card('ส่งสำเร็จ',delivered.length,'รายการ','green')])+
  table('รายการขนส่ง',['วัน/เวลา','รหัสใบเสร็จ','ผู้ขนส่ง','สินค้า','จำนวน','สถานะ'],selected.map(r=>[esc(r.stamp?new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'short'}).format(new Date(r.stamp)):r.date),esc(r.bill),esc(r.sender),esc(r.label),fmt(r.quantity),status(r.status)]));
 }
 return '<p class="sip-empty">ไม่พบหมวดข้อมูล</p>';
}
