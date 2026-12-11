import { openDetailDialog } from './detail-dialog.js?v=1.3.449';
import { escapeHtml, thaiDate } from '../js/utils.js?v=1.3.449';

// The shared calendar exposes this summary only; private reasons and attachments
// remain in the existing permission-checked leave request pages.
export function showApprovedLeaveDetails(row, returnFocus, signal) {
  if (!row || signal?.aborted) return;
  const period = ({full:'เต็มวัน',morning:'ครึ่งวันเช้า',afternoon:'ครึ่งวันบ่าย'})[row.period] || row.period || 'ไม่ระบุช่วงลา';
  const fields = [['พนักงาน',row.employee],['กลุ่มงาน',row.group || 'ไม่ระบุกลุ่ม'],['วันที่ลา',thaiDate(row.date)],['ช่วงเวลาที่อนุมัติ',period],['สถานะ','อนุมัติแล้ว']];
  const detail = openDetailDialog({title:'รายละเอียดวันลาที่อนุมัติ',returnFocus,
    content:'<dl class="approved-leave-facts">'+fields.map(([label,value])=>'<div><dt>'+escapeHtml(label)+'</dt><dd>'+escapeHtml(value)+'</dd></div>').join('')+'</dl>'});
  const close = () => detail.close();
  signal?.addEventListener('abort',close,{once:true});
  detail.dialog.addEventListener('close',()=>signal?.removeEventListener('abort',close),{once:true});
  return detail;
}
