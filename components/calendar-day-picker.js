import { escapeHtml, thaiDate } from '../js/utils.js?v=1.3.449';

let activePicker;
export function openCalendarDayPicker({anchor,date,group,value,onChoose,isCurrent=()=>true,signal}) {
  activePicker?.close(false);
  if(!anchor?.isConnected||signal?.aborted||!isCurrent())return;
  const types=[['เต็มวัน','full','ทำงานเต็มวัน'],['ครึ่งวัน','half','ทำงานครึ่งวัน'],['หยุด','holiday','วันหยุดงาน']];
  const panel=document.createElement('div');
  panel.className='calendar-day-picker';
  panel.setAttribute('role','dialog');panel.setAttribute('aria-label','เลือกประเภทวัน '+thaiDate(date));
  panel.innerHTML='<div class="calendar-picker-heading"><div><strong>'+escapeHtml(thaiDate(date))+'</strong><span>'+escapeHtml(group)+'</span></div><button type="button" class="calendar-picker-close" aria-label="ปิดตัวเลือกประเภทวัน">×</button></div><div class="calendar-picker-options">'+types.map(([label,tone,description])=>'<button type="button" class="calendar-picker-option calendar-status-'+tone+'" data-calendar-type="'+label+'" aria-pressed="'+(label===value)+'"><span class="calendar-type-dot" aria-hidden="true"></span><span><strong>'+label+'</strong><small>'+description+'</small></span><span class="calendar-picker-current">'+(label===value?'ปัจจุบัน':'')+'</span></button>').join('')+'</div><p>เลือกแล้วกดบันทึกกลุ่มนี้เพื่อยืนยัน</p>';
  let closed=false;
  function close(restoreFocus=true){
    if(closed)return;closed=true;
    panel.remove();anchor.setAttribute('aria-expanded','false');
    document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',keys,true);document.removeEventListener('focusin',focusOutside,true);
    window.removeEventListener('resize',reposition);window.removeEventListener('scroll',scroll,true);signal?.removeEventListener('abort',abort);
    if(activePicker?.panel===panel)activePicker=null;
    if(restoreFocus&&anchor.isConnected)anchor.focus({preventScroll:true});
  }
  function reposition(){
    if(!anchor.isConnected||signal?.aborted||!isCurrent()){close(false);return;}
    const box=anchor.getBoundingClientRect(),width=Math.min(300,window.innerWidth-24);
    panel.style.width=width+'px';panel.style.maxHeight=Math.max(100,window.innerHeight-24)+'px';
    const height=panel.getBoundingClientRect().height;
    panel.style.left=Math.max(12,Math.min(box.left,window.innerWidth-width-12))+'px';
    panel.style.top=Math.max(12,box.bottom+8+height<=window.innerHeight-12?box.bottom+8:box.top-height-8)+'px';
  }
  function outside(event){if(!panel.contains(event.target)&&!anchor.contains(event.target))close(false);}
  function keys(event){if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}}
  function focusOutside(event){if(!panel.contains(event.target)&&!anchor.contains(event.target))close(false);}
  function scroll(event){if(!panel.contains(event.target))close(false);}
  const abort=()=>close(false);
  panel.querySelector('.calendar-picker-close').addEventListener('click',()=>close());
  panel.querySelectorAll('[data-calendar-type]').forEach(button=>button.addEventListener('click',()=>{
    if(!anchor.isConnected||signal?.aborted||!isCurrent()){close(false);return;}
    const next=button.dataset.calendarType;close();onChoose(next);
  }));
  document.body.append(panel);anchor.setAttribute('aria-expanded','true');reposition();
  if(closed)return;
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',keys,true);document.addEventListener('focusin',focusOutside,true);
  window.addEventListener('resize',reposition);window.addEventListener('scroll',scroll,true);signal?.addEventListener('abort',abort,{once:true});
  activePicker={panel,close};panel.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  return activePicker;
}
