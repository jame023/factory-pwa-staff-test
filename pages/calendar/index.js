import { openCalendarDayPicker } from '../../components/calendar-day-picker.js?v=1.3.435';
import { registerAppUpdateProtection } from '../../js/app-update-guard.js?v=1.3.435';
import {createDraftControls} from '../../components/local-draft-controls.js?v=1.3.435';
import { showApprovedLeaveDetails } from '../../components/approved-leave-details.js?v=1.3.435';
import { readNotificationTarget } from '../../js/notification-destination.js?v=1.3.435';
import { watchChanges, mockLiveEnabled } from '../../js/live-updates.js?v=1.3.435';
import * as calendarApi from "../../adapters/package08.js?v=1.3.435";
import { bangkokToday, escapeHtml, thaiDate } from "../../js/utils.js?v=1.3.435";
import { canManage } from "../../js/permissions.js?v=1.3.435";
import { requireOnlineAction } from "../../js/offline.js?v=1.3.435";
import { confirmAction } from "../../components/modal.js?v=1.3.435";
import { APP_MODE } from "../../js/config.js?v=1.3.435";
import { summarizeCalendarChanges } from "../../js/notification-client.js?v=1.3.435";
import { getAuthContext } from '../../js/access-context.js?v=1.3.435';
import { canonicalGroup, normalizeRoute } from '../../js/route-policy.js?v=1.3.435';

const statuses = ["เต็มวัน","ครึ่งวัน","หยุด"];
const dayTone = status => ({"เต็มวัน":"full","ครึ่งวัน":"half","หยุด":"holiday"})[status] || "";
export async function render(root,context) {
  const target = readNotificationTarget(location.hash);
  const route = normalizeRoute(location.hash);
  const workspace = context.workspace || (route.startsWith('/employee/') ? 'employee' : route.startsWith('/executive/') ? 'executive' : route.startsWith('/admin/') ? 'admin' : null);
  const manage = canManage(context.user.role) && ['executive','admin'].includes(workspace);
  const workGroups = ['สกรีน','ผลิต','ขนส่ง','ออฟฟิศ'];
  const access = APP_MODE === 'supabase-line' ? getAuthContext() : null;
  const sameIdentity=()=>{
    if(APP_MODE!=='supabase-line')return true;
    const current=getAuthContext();return current?.authenticated&&current.employee_id===access?.employee_id&&
      current.session_id===access?.session_id&&current.permissions_version===access?.permissions_version;
  };
  const pageCurrent=()=>!context.signal?.aborted&&root.isConnected&&sameIdentity();
  const ownGroups = access?.authenticated ? access.groups : context.user.calendarGroups || context.user.groups || [];
  const allowedGroups = [...new Set((Array.isArray(ownGroups) ? ownGroups : []).map(canonicalGroup))].filter(value=>workGroups.includes(value));
  const pickedGroup = canonicalGroup(access?.selected_group || context.user.selectedGroup || '');
  const selectedEmployeeGroup = workGroups.includes(pickedGroup) && (context.user.role === 'admin' || allowedGroups.includes(pickedGroup)) ? pickedGroup : !pickedGroup && allowedGroups.length === 1 ? allowedGroups[0] : null;
  if (!manage && target.group && context.user.role !== 'admin' && !allowedGroups.includes(target.group)) {
    root.innerHTML = '<section class="card card-pad"><h1>ปฏิทินการทำงาน</h1><p role="alert">คุณไม่มีสิทธิ์ดูปฏิทินกลุ่มงานในแจ้งเตือนนี้</p><a class="button" href="#/notifications">กลับหน้าแจ้งเตือน</a></section>';
    return;
  }
  const employeeGroup = target.group || selectedEmployeeGroup;
  if (!manage && !employeeGroup) {
    root.innerHTML = '<section class="card card-pad"><h1>ปฏิทินการทำงาน</h1><p>กรุณาเลือกพื้นที่ทำงานของคุณก่อนเปิดปฏิทิน</p><a class="button button-primary" href="#/employee/select-group">เลือกพื้นที่ทำงาน</a></section>';
    return;
  }
  let month = target.month || bangkokToday().slice(0,7), group = manage ? target.group : employeeGroup;
  let data, busy = false, loaded = false,localDraft,dayPicker;
  const selected = new Set();
  const drafts = new Map();
  registerAppUpdateProtection(root, {hasPendingChanges:()=>drafts.size>0||selected.size>0,isBusy:()=>busy,signal:context.signal});
  const key = entry => entry.group + "|" + entry.date;
  const dateFor = day => month + "-" + String(day).padStart(2,"0");
  async function read() {
    const result = await calendarApi.readCalendar(month, manage ? undefined : employeeGroup);
    if (!Array.isArray(result?.groups) || !Array.isArray(result?.entries)) throw new Error('ข้อมูลปฏิทินไม่ครบ กรุณาลองอีกครั้ง');
    if (manage) {
      if (!loaded && target.group && !result.groups.includes(target.group)) throw new Error('ไม่มีสิทธิ์ดูกลุ่มงานในแจ้งเตือนนี้');
      data = result;
      if (!data.groups.includes(group)) group = data.groups[0] || '';
    } else {
      if (!result.groups.map(canonicalGroup).includes(employeeGroup)) throw new Error('สิทธิ์พื้นที่ทำงานเปลี่ยนแล้ว กรุณาเลือกพื้นที่ใหม่');
      group = employeeGroup;
      data = {...result,groups:[employeeGroup],entries:result.entries.filter(row=>canonicalGroup(row.group)===employeeGroup).map(row=>({...row,group:employeeGroup}))};
    }
  }
  function draw() {
    if (context.signal?.aborted||!sameIdentity()) return;
    dayPicker?.close(false);dayPicker=null;
    const previousScroll=root.querySelector('.calendar-scroll');
    const scrollLeft=previousScroll?.dataset.calendarMonth===month?previousScroll.scrollLeft:0;
    if (!group) { root.innerHTML = '<section class="card card-pad"><h1>ปฏิทินงาน</h1><p>ยังไม่มีสิทธิ์กลุ่มงานสำหรับบัญชีนี้</p></section>'; return; }
    const groupDrafts = [...drafts.values()].filter(row => row.group === group);
    const first = new Date(month + "-01T00:00:00Z");
    const end = new Date(first); end.setUTCMonth(end.getUTCMonth()+1,0);
    const count = end.getUTCDate();
    const approvedByDate = new Map();
    for (const leave of data.approvedLeaves || []) {
      if (!leave?.date || !leave?.employee) continue;
      const rows = approvedByDate.get(leave.date) || [];
      rows.push(leave);
      approvedByDate.set(leave.date, rows);
    }
    const cells = Array.from({length:first.getUTCDay()},()=>'<div class="calendar-empty-cell" aria-hidden="true"></div>').join("") + Array.from({length:count},(_,i)=>{
      const date = dateFor(i+1);
      const draft = drafts.get(key({group,date}));
      const status = draft?.status || data.entries.find(row=>row.date===date && row.group===group)?.status || "เต็มวัน";
      const leaves = approvedByDate.get(date) || [];
      const chosen = manage && selected.has(date);
      const highlight = date === target.date && (!target.group || target.group === group);
      const attributes = (highlight ? ' data-notification-date="'+date+'" tabindex="-1"' : '') + ' data-calendar-day="'+date+'"';
      const number='<span class="calendar-day-number">'+(i+1)+'</span>';
      const heading='<div class="calendar-day-heading">'+(manage?'<button type="button" class="calendar-date-button" data-date="'+date+'" aria-pressed="'+chosen+'" aria-label="เลือก '+escapeHtml(thaiDate(date))+' เพื่อแก้หลายวัน">'+number+'</button>':'<strong>'+number+'</strong>')+(date===bangkokToday()?'<span class="calendar-today-label">วันนี้</span>':'')+(chosen?'<span class="calendar-day-selected" aria-label="เลือกแล้ว"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10"/></svg></span>':'')+'</div>';
      const editor=manage?'<button type="button" class="calendar-day-type" data-day-type="'+date+'" data-current-type="'+escapeHtml(status)+'" aria-haspopup="dialog" aria-expanded="false" aria-label="เปลี่ยนประเภทวัน '+escapeHtml(thaiDate(date))+' ปัจจุบัน '+escapeHtml(status)+'"><span class="calendar-type-dot" aria-hidden="true"></span><span>'+escapeHtml(status)+'</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button>':'<span class="calendar-status-label"><span class="calendar-type-dot" aria-hidden="true"></span>'+escapeHtml(status)+'</span>';
      const people = leaves.map(row=>'<button type="button" class="calendar-leave-person" data-work-leave="'+data.approvedLeaves.indexOf(row)+'" aria-label="ดูรายละเอียด '+escapeHtml(row.employee+' '+thaiDate(date))+'"><span>'+escapeHtml(row.employee)+'</span><small>'+escapeHtml(row.group||'')+' • '+escapeHtml(({full:'เต็มวัน',morning:'ครึ่งวันเช้า',afternoon:'ครึ่งวันบ่าย'})[row.period]||row.period||'เต็มวัน')+'</small></button>').join('');
      return '<article'+attributes+' class="calendar-cell work-calendar-day'+(!manage?' calendar-day-readonly':'')+' calendar-status-' + dayTone(status) + (chosen ? ' is-selected' : '') + (date === bangkokToday() ? ' is-today' : '') + '" aria-label="' + escapeHtml(thaiDate(date)+" "+status+(draft ? " รอบันทึก" : "")) + '">'+heading+editor+people+(draft ? '<span class="calendar-pending-label">รอบันทึก</span>' : '')+'</article>';
    }).join("");
    const targetNotice = target.date && month === target.month && (!target.group || target.group === group) ? '<p class="notice" role="status">เปิดจากแจ้งเตือน: '+escapeHtml(group)+' • '+escapeHtml(thaiDate(target.date))+' • '+escapeHtml(data.entries.find(row=>row.date===target.date&&row.group===group)?.status||'เต็มวัน (ค่าเริ่มต้น)')+'</p>' : '';
    root.innerHTML = targetNotice + '<div class="page-heading"><div><h1>' + (manage ? 'ตั้งปฏิทินการทำงาน' : 'ปฏิทินการทำงาน') + '</h1><p>' + escapeHtml(group) + (manage ? ' • เลือกหลายวันและบันทึกแยกตามกลุ่มงาน' : ' • ดูวันทำงานเฉพาะพื้นที่นี้') + '</p></div></div><section class="card card-pad"><div class="field"><label for="calendarMonth">เลือกเดือน</label><input id="calendarMonth" type="month" value="' + month + '"></div>'+(manage?'<div class="chip-row attendance-section">' + data.groups.map(value=>'<button type="button" class="chip" data-group="'+escapeHtml(value)+'" aria-pressed="'+(group===value)+'">'+escapeHtml(value)+'</button>').join("") + '</div>':'<p class="help-text">ดูปฏิทินพื้นที่ '+escapeHtml(group)+' • สำหรับดูข้อมูลเท่านั้น</p>')+'<div class="calendar-legend attendance-section" aria-label="คำอธิบายสีปฏิทิน"><span class="calendar-legend-item calendar-status-full">เต็มวัน</span><span class="calendar-legend-item calendar-status-half">ครึ่งวัน</span><span class="calendar-legend-item calendar-status-holiday">หยุด</span></div>'+(manage ? '<div class="calendar-edit-toolbar"><p class="help-text">แตะป้ายสีเพื่อเปลี่ยนประเภทวัน • แตะเลขวันที่เพื่อเลือกหลายวัน • แตะชื่อผู้ลาเพื่อดูรายละเอียด</p><div class="form-actions"><button class="button" data-select-all>เลือกทั้งเดือน</button><button class="button" data-clear-selection'+(!selected.size?' disabled':'')+'>ล้างวันที่เลือก</button><span role="status">เลือก '+selected.size+' วัน</span></div><div class="calendar-legend">'+statuses.map(value=>'<button type="button" class="calendar-legend-item calendar-status-'+dayTone(value)+'" data-apply-type="'+value+'"'+(!selected.size?' disabled':'')+'>ตั้งวันที่เลือก: '+value+'</button>').join('')+'</div><div class="calendar-save-row"><strong role="status">รอบันทึก '+groupDrafts.length+' วัน • '+escapeHtml(group)+'</strong><button class="button button-primary" data-save'+(!groupDrafts.length?' disabled':'')+'>บันทึกกลุ่มนี้ครั้งเดียว</button></div><p class="help-text">เปลี่ยนประเภทแล้วจะอยู่ในรายการรอบันทึก กดบันทึกกลุ่มนี้เพื่อส่งข้อมูล</p></div>' : '')+'<div class="calendar-scroll" tabindex="0" role="region" aria-label="ปฏิทินการทำงานรายเดือน"><div class="calendar-grid attendance-section work-calendar-grid">' + ["อา","จ","อ","พ","พฤ","ศ","ส"].map(day=>'<span class="calendar-weekday">'+day+'</span>').join("") + cells + '</div></div>' +
      (!manage ? '<p class="help-text">วันที่ยังไม่ได้กำหนดใช้ค่าเริ่มต้นเต็มวัน</p>' : '') + '</section>' +
      '<p class="help-text">ชื่อในช่องวันคือผู้ได้รับอนุมัติลา • แตะชื่อเพื่อดูวันที่ กลุ่มงาน และช่วงเวลาที่อนุมัติ • แสดงผู้ลาทุกกลุ่มตามสิทธิ์ที่ได้รับ</p>' +
      (manage ? '<section class="card card-pad attendance-section"><h2>รายการรอบันทึก • '+escapeHtml(group)+' ('+groupDrafts.length+' วัน)</h2>' + (groupDrafts.length ? '<div class="list">' + groupDrafts.sort((a,b)=>a.date.localeCompare(b.date)||a.group.localeCompare(b.group,"th")).map(row=>'<div class="list-row"><div class="list-main"><strong>'+escapeHtml(thaiDate(row.date))+'</strong><div class="list-meta">'+escapeHtml(row.group)+' • <span class="calendar-legend-item calendar-status-'+dayTone(row.status)+'">'+row.status+'</span>'+'</div></div><button class="button button-small" data-remove="'+escapeHtml(key(row))+'" aria-label="นำ '+escapeHtml(thaiDate(row.date)+" "+row.group)+' ออกจากรายการ">นำออก</button></div>').join("")+'</div>' : '<p class="empty-state">เลือกประเภทในช่องวันที่ด้านบนก่อนบันทึก</p>') + '<div class="form-actions"><button class="button" data-clear-drafts'+(!groupDrafts.length ? ' disabled' : '')+'>ล้างรายการกลุ่มนี้</button></div><p class="help-text">รายการรอบันทึกเก็บไว้ในหน้านี้จนกว่าจะกดบันทึก • บันทึกเฉพาะกลุ่มที่เลือก กลุ่มอื่นยังไม่ถูกบันทึก • รายการรอบันทึกยังไม่ถูกส่ง และจะหายเมื่อออกจากหน้านี้หรือรีเฟรช • ออฟไลน์ไม่บันทึกและไม่ส่งอัตโนมัติ</p></section>' : '');
    localDraft?.mount(root);
    const scroll=root.querySelector('.calendar-scroll');
    if(scroll){scroll.dataset.calendarMonth=month;scroll.scrollLeft=scrollLeft;}
    root.querySelectorAll("button,input,select").forEach(el=>{if(busy) el.disabled=true;});
    root.querySelectorAll("[data-date]").forEach(button=>button.addEventListener("click",()=>{
      if (!manage || busy || !pageCurrent()) return;
      const date=button.dataset.date; selected.has(date) ? selected.delete(date) : selected.add(date); draw();
      root.querySelector('[data-date="'+date+'"]')?.focus({preventScroll:true});
    }));
    function stageDays(dates,status) {
      if (!manage || busy || !pageCurrent() || !statuses.includes(status)) return;
      const next=new Map(drafts);
      dates.forEach(date=>next.set(key({group,date}),{group,date,status}));
      if(next.size>366){context.showToast("เพิ่มได้ไม่เกิน 366 รายการต่อครั้ง","error");draw();return;}
      drafts.clear();next.forEach((value,k)=>drafts.set(k,value));selected.clear();draw();
    }
    root.querySelectorAll('[data-day-type]').forEach(button=>button.addEventListener('click',()=>{
      if(!manage||busy||!pageCurrent())return;
      const date=button.dataset.dayType;
      dayPicker=openCalendarDayPicker({anchor:button,date,group,value:button.dataset.currentType,signal:context.signal,isCurrent:()=>pageCurrent()&&!busy,onChoose:status=>{
        stageDays([date],status);root.querySelector('[data-day-type="'+date+'"]')?.focus({preventScroll:true});
      }});
    }));
    root.querySelectorAll('[data-apply-type]').forEach(button=>button.addEventListener('click',()=>stageDays([...selected],button.dataset.applyType)));
    root.querySelectorAll('[data-work-leave]').forEach(button=>button.addEventListener('click',()=>{
      if(pageCurrent())showApprovedLeaveDetails(data.approvedLeaves[Number(button.dataset.workLeave)],button,context.signal);
    }));
    root.querySelector("[data-select-all]")?.addEventListener("click",()=>{if(busy||!pageCurrent())return;for(let i=1;i<=count;i++)selected.add(dateFor(i));draw();});
    root.querySelector("[data-clear-selection]")?.addEventListener("click",()=>{if(busy||!pageCurrent())return;selected.clear();draw();});
    root.querySelectorAll("[data-remove]").forEach(button=>button.addEventListener("click",()=>{drafts.delete(button.dataset.remove);draw();}));
    root.querySelector("[data-clear-drafts]")?.addEventListener("click",()=>{groupDrafts.forEach(row=>drafts.delete(key(row)));draw();});
    root.querySelectorAll("[data-group]").forEach(button=>button.addEventListener("click",()=>{group=button.dataset.group;selected.clear();draw();}));
    root.querySelector("#calendarMonth").addEventListener("change",async event=>{
      if(busy || !/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value))return;
      const previous=month;month=event.target.value;busy=true;draw();
      try { await read();selected.clear(); }
      catch(error){month=previous;context.showToast(error.message||"โหลดไม่สำเร็จ","error");}
      finally{busy=false;draw();}
    });
    root.querySelector("[data-save]")?.addEventListener("click",async()=>{
      if(!manage || busy || !groupDrafts.length || !requireOnlineAction("บันทึกปฏิทิน"))return;
      const entries=[...groupDrafts];busy=true;draw();
      try {
        const confirmed=await confirmAction({title:"ยืนยันบันทึกปฏิทินกลุ่มนี้",message:group+" • "+entries.length+" วัน",confirmLabel:"บันทึกกลุ่มนี้"});
        if(!confirmed || !pageCurrent())return;
        const result=await calendarApi.saveCalendarDays(entries);
        if(!pageCurrent())return;
        const saved=Array.isArray(result)?result.map((record,index)=>({entry:entries[index],record})):result?.saved||[];
        const failed=Array.isArray(result)?[]:(result?.failed||[]);
        saved.forEach(item=>drafts.delete(key(item.entry)));
        const reconciled=!localDraft||await localDraft.reconcile();
        if(!pageCurrent())return;
        if(!reconciled)context.showToast('บันทึกปฏิทินแล้ว แต่ปรับร่างในเครื่องไม่สำเร็จ กรุณาตรวจรายการก่อนกู้คืนร่าง','error');
        selected.clear();
        let summaryFailed=false;
        if(APP_MODE==="supabase-line"&&saved.length){
          try {
            const ids=saved.map(item=>item.record?.id).filter(Boolean);
            if(ids.length!==saved.length)throw new Error("ตรวจรหัสรายการปฏิทินไม่ครบ");
            await summarizeCalendarChanges(ids);
          } catch {summaryFailed=true;context.showToast("บันทึกปฏิทินแล้ว แต่ส่งสรุปให้ผู้บริหาร/Admin ไม่สำเร็จ","error");}
        }
        if(failed.length)context.showToast("บันทึกสำเร็จ "+saved.length+" วัน • ยังไม่สำเร็จ "+failed.length+" วัน รายการที่เหลือยังอยู่ในรอบันทึก","error");
        else if(!summaryFailed)context.showToast("บันทึกปฏิทินของกลุ่ม "+group+" แล้ว และส่งสรุปให้ผู้บริหาร/Admin","success");
        try { await read(); } catch { context.showToast("บันทึกแล้ว แต่โหลดปฏิทินล่าสุดไม่สำเร็จ กรุณาเปิดหน้าใหม่","error"); }
      } catch(error){if(pageCurrent())context.showToast(error.message||"บันทึกไม่สำเร็จ รายการยังอยู่ในรอบันทึก","error");}
      finally{busy=false;draw();}
    });
  }
  if (mockLiveEnabled) watchChanges(async()=>{await read();if(busy)return false;draw();}, {
    signal:context.signal, busy:()=>busy || !loaded, onError:()=>context.showToast('อ่านปฏิทินล่าสุดไม่สำเร็จ','error')
  });
  context.onDataChange?.(()=>{});
  root.innerHTML='<div class="page-loading">กำลังอ่านปฏิทิน…</div>';
  try{
    await read();
    if(manage&&APP_MODE==='supabase-line'&&access?.employee_id){
      localDraft=await createDraftControls({owner:access.employee_id,kind:'calendar',signal:context.signal,
        isCurrent:sameIdentity,
        isBusy:()=>busy,read:()=>drafts.size?{entries:[...drafts.values()]}:null,
        restore:value=>{
          const entries=value?.entries;
          if(!Array.isArray(entries)||!entries.length||entries.length>366)throw new Error('ร่างปฏิทินไม่ถูกต้อง');
          const next=new Map();
          for(const row of entries){
            const date=String(row?.date||''),parsed=new Date(date+'T00:00:00Z');
            if(!data.groups.includes(row?.group)||!statuses.includes(row?.status)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)throw new Error('ร่างมีวันที่หรือกลุ่มงานที่ใช้ไม่ได้ กรุณาตรวจสิทธิ์หรือล้างร่างเดิม');
            next.set(key(row),{group:row.group,date,status:row.status});
          }
          drafts.clear();next.forEach((row,k)=>drafts.set(k,row));selected.clear();group=entries[0].group;draw();
        }});
    }
    loaded=true;draw();root.querySelector('[data-notification-date]')?.focus({preventScroll:true});
  }catch(error){root.innerHTML='<p class="notice notice-danger">อ่านปฏิทินไม่สำเร็จ กรุณาเปิดหน้าใหม่</p>';context.showToast(error.message||"อ่านไม่สำเร็จ","error");loaded=true;}
}

