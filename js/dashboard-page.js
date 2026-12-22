import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './config.js?v=1.3.455';
import {DashboardState,DASHBOARD_SECTIONS,bangkokDate} from './dashboard-state.js?v=1.3.455';
import {createDashboardApi} from './dashboard-api.js?v=1.3.455';
import {LABELS,esc,renderDashboardData} from './dashboard-view.js?v=1.3.455';
import {loadViewer,pendingViewerToken,rememberViewer,queueViewerLogout,forgetViewer} from './dashboard-device.js?v=1.3.455';
import {liveUpdates} from './dashboard-live.js?v=1.3.455';
let signalClient;
const live=liveUpdates(async()=>{
 const {createClient}=await import('../vendor/supabase-js-2.118.0.js?v=1.3.455');
 return signalClient??=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{storageKey:'sip-dashboard-signal',persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
},()=>{if(active&&state.connection==='online')refresh();});
const root=document.getElementById('sip-dashboard-root');
const params=new URLSearchParams(location.search),manage=params.get('manage')==='1',account=manage||params.get('account')==='1';
const api=createDashboardApi({url:SUPABASE_URL,key:SUPABASE_PUBLISHABLE_KEY});
function pref(key,value){try{if(value!==undefined)localStorage.setItem('sip-dashboard-'+key,value);return localStorage.getItem('sip-dashboard-'+key);}catch{return null;}}
const state=new DashboardState({section:pref('section')});
const dateFormat=new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'medium',timeStyle:'medium'});
const clockDateFormat=new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',calendar:'buddhist',numberingSystem:'latn',dateStyle:'medium'});
const clockTimeFormat=new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',numberingSystem:'latn',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
let revoking=false,pendingRevocation=null,nextPollAt=0,failures=0;let manualScrollUntil=0;let queued=false;let token=null,auth=null,lineToken=null,busy=false,active=false,auto=pref('scroll')==='auto',size=pref('size')||'',leaveDate=null,search='',group='',rangeStart='',rangeEnd='',epoch=0,hadOffline=false;
const get=id=>document.getElementById(id);
const message=code=>({INVALID_PIN:'PIN ไม่ถูกต้อง',RATE_LIMITED:'ลองหลายครั้งเกินไป กรุณารอสักครู่',DISABLED:'ยังไม่ได้เปิดใช้งาน PIN',FORBIDDEN:'ไม่มีสิทธิ์เข้าถึง',UNAUTHENTICATED:'สิทธิ์หมดอายุหรือถูกยกเลิก',NETWORK_ERROR:'ไม่สามารถเชื่อมต่อได้',INVALID_INPUT:'ตรวจสอบข้อมูลอีกครั้ง',PIN_NOT_CONFIGURED:'กรุณาตั้ง PIN ก่อนเปิดใช้งาน'})[code]||'ไม่สามารถดำเนินการได้ กรุณาลองใหม่';
const result=r=>{if(!r.ok)throw Object.assign(new Error(r.code),{code:r.code});return r;};
async function flushPendingLogout(){
 if(revoking)return false;
 revoking=true;
 try{
  const pending=await pendingViewerToken({memory:pendingRevocation,tombstone:pref('logout-pending')==='1'});
  if(!pending)return true;
  result(await api.logout(pending));
  pendingRevocation=null;
  await forgetViewer();
  pref('logout-pending','0');
  return true;
 }catch{return false;}finally{revoking=false;}
}

function showEntry(msg=''){
 active=false;live.stop();state.revoke();root.className='sip-entry';
 root.innerHTML='<section class="sip-card sip-pin-card" aria-labelledby="pin-title"><header class="sip-pin-brand"><img width="64" height="64" src="./assets/icons/sip-logo.png" alt="SIP"><div><span>ระบบโรงงาน SIP</span><h1 id="pin-title">ดูข้อมูลโรงงาน</h1></div></header><p class="sip-pin-hint">กรอก PIN 6 หลักเพื่อเปิด Dashboard แบบอ่านอย่างเดียว</p><form id="pin-form"><label class="sip-pin-label" for="pin">รหัส PIN</label><input id="pin" class="sip-pin" aria-label="PIN" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required placeholder="••••••"><div class="sip-keypad" aria-label="แป้นตัวเลข">'+[1,2,3,4,5,6,7,8,9,'ล้าง',0,'⌫'].map(n=>'<button type="button" data-key="'+n+'" aria-label="'+(n==='⌫'?'ลบหนึ่งหลัก':n==='ล้าง'?'ล้าง PIN':n)+'">'+n+'</button>').join('')+'</div><label class="sip-device-label" for="device">ชื่ออุปกรณ์</label><input id="device" maxlength="80" required value="'+esc(pref('device')||'จอแสดงข้อมูล')+'"><p class="sip-message" id="entry-message" role="alert">'+esc(msg)+'</p><div class="sip-actions"><button id="pin-submit" class="sip-primary" type="submit">ยืนยัน PIN</button><a href="./index.html">กลับสู่หน้าเข้าสู่ระบบ SIP</a></div></form></section>';
 get('pin-form').addEventListener('click',e=>{const k=e.target.dataset.key;if(k===undefined)return;const p=get('pin');p.value=k==='ล้าง'?'':k==='⌫'?p.value.slice(0,-1):(p.value+k).slice(0,6);});
 get('pin-form').onsubmit=async e=>{e.preventDefault();if(busy||revoking)return;busy=true;const p=get('pin'),name=get('device').value.trim(),submit=get('pin-submit');submit.disabled=true;submit.textContent='กำลังตรวจสอบ…';get('entry-message').textContent='';try{const pin=p.value;p.value='';if(!await flushPendingLogout())throw Object.assign(new Error(),{code:'NETWORK_ERROR'});const r=result(await api.login(pin,name));token=r.token;pref('device',name);const saved=await rememberViewer(token);pref('logout-pending','0');state.authorize();showBoard();if(!saved)get('notice').textContent='เครื่องนี้ไม่สามารถจำสิทธิ์ไว้หลังปิดหน้าได้';}catch(err){get('entry-message').textContent=message(err.code);}finally{busy=false;submit.disabled=false;submit.textContent='ยืนยัน PIN';}if(active)refresh();};
}
function blocked(msg){active=false;live.stop();state.revoke();root.className='sip-entry';root.innerHTML='<section class="sip-card"><h1>ไม่สามารถเปิดข้อมูลโรงงานได้</h1><p>'+esc(msg)+'</p><div class="sip-actions"><button id="retry">ลองใหม่</button><a href="./index.html">กลับสู่ SIP</a></div></section>';get('retry').onclick=start;}
function range(){
 const d=state.date;
 if(['leave','calendar'].includes(state.section)){
 const m=d.slice(0,7),last=new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).getUTCDate();return [m+'-01',m+'-'+last];
 }
 return ['screen','production','delivery'].includes(state.section)&&rangeStart&&rangeEnd?[rangeStart,rangeEnd]:[d,d];
}
function showBoard(){
 active=true;root.className='sip-layout '+(['large','xl'].includes(size)?'sip-size-'+size:'');
 root.innerHTML='<aside class="sip-sidebar"><div class="sip-brand"><img src="./assets/icons/sip-logo.png" alt="">ระบบโรงงาน SIP</div><nav class="sip-menu" aria-label="หมวดข้อมูล">'+DASHBOARD_SECTIONS.map(s=>'<button type="button" data-section="'+s+'" aria-current="'+(state.section===s)+'">'+LABELS[s]+'</button>').join('')+'</nav><button type="button" id="mobile-settings-toggle" class="sip-mobile-settings-toggle" aria-expanded="false" aria-controls="dashboard-settings">การแสดงผลและอุปกรณ์</button><div class="sip-sidebar-footer" id="dashboard-settings"><section class="sip-display-settings" aria-label="ตั้งค่าการแสดงผล"><h2>การแสดงผล</h2><label class="sip-size-control" for="size">ขนาดตัวอักษร<select id="size"><option value="">ปกติ</option><option value="large">ใหญ่</option><option value="xl">ใหญ่มาก</option></select></label><label class="sip-auto-control"><input type="checkbox" id="auto" role="switch"><span class="sip-switch-track" aria-hidden="true"></span><span>เลื่อนตารางอัตโนมัติ</span></label></section><a class="sip-sidebar-back" href="./index.html"><span aria-hidden="true">←</span> กลับสู่ SIP</a>'+(!account?'<button id="rename-device">เปลี่ยนชื่ออุปกรณ์</button><button id="logout" class="sip-sidebar-logout">ออกจากหน้าจอนี้</button>':'')+'</div></aside><section class="sip-main"><header class="sip-header"><h1 id="heading"></h1><div class="sip-header-meta"><time id="clock" class="sip-clock" aria-live="off"><span id="clock-date"></span><strong id="clock-time"></strong></time><span class="sip-status" id="connection"></span></div></header><div class="sip-toolbar"><label>วันที่ <input id="date" type="date"></label><button id="today">วันนี้</button><button id="refresh">รีเฟรช</button><span id="filters"></span></div><div id="notice" role="status"></div><div id="data"></div></section>';
 get('size').value=size;get('auto').checked=auto;
 get('mobile-settings-toggle').onclick=()=>{const toggle=get('mobile-settings-toggle');toggle.setAttribute('aria-expanded',String(toggle.getAttribute('aria-expanded')!=='true'));};
 root.querySelectorAll('[data-section]').forEach(btn=>btn.onclick=()=>{state.select(btn.dataset.section);pref('section',state.section);rangeStart=rangeEnd='';leaveDate=null;search='';group='';setupFilters();paint();refresh();});
 get('date').onchange=()=>{if(!get('date').value)return;state.chooseDate(get('date').value);rangeStart=rangeEnd='';leaveDate=null;setupFilters();paint();refresh();};
 get('today').onclick=()=>{state.chooseToday();rangeStart=rangeEnd='';leaveDate=null;setupFilters();paint();refresh();};
 get('refresh').onclick=()=>refresh(true);
 get('size').onchange=()=>{size=get('size').value;pref('size',size);root.className='sip-layout '+(size?'sip-size-'+size:'');};
 get('auto').onchange=()=>{auto=get('auto').checked;pref('scroll',auto?'auto':'manual');};
 if(!account)get('rename-device').onclick=async()=>{const name=prompt('ชื่ออุปกรณ์ใหม่',pref('device')||'จอแสดงข้อมูล');if(!name?.trim()||!token)return;try{result(await api.rename(token,name.trim()));pref('device',name.trim());get('notice').textContent='เปลี่ยนชื่ออุปกรณ์แล้ว';}catch(e){get('notice').textContent=message(e.code);}};
 if(!account)get('logout').onclick=async()=>{if(!confirm('ออกจากหน้าจอนี้และยกเลิกสิทธิ์อุปกรณ์?'))return;const t=token;epoch++;token=null;active=false;live.stop();state.revoke();pref('logout-pending','1');pendingRevocation=t;showEntry();revoking=true;
 try{if(!await queueViewerLogout(t))await forgetViewer();}finally{revoking=false;}
 const revoked=await flushPendingLogout();
 if(!revoked&&get('entry-message'))get('entry-message').textContent='ออกจากจอนี้แล้ว รอเชื่อมต่อเพื่อยกเลิกสิทธิ์ฝั่งเซิร์ฟเวอร์ หรือแจ้ง Admin';};
 const dataArea=get('data');
 const pause=event=>{if(event.target.closest?.('.sip-table-scroll'))manualScrollUntil=Date.now()+10000;};
 for(const type of ['pointerdown','touchstart','wheel','keydown'])dataArea.addEventListener(type,pause,{passive:true});
 dataArea.onclick=e=>{
  const date=e.target.closest?.('[data-calendar-date]')?.dataset.calendarDate;
  if(!date)return;
  if(state.section==='leave'){leaveDate=date;paint();}
  if(state.section==='calendar'){state.chooseDate(date);paint();refresh();}
 };
 setupFilters();paint();
}
function setupFilters(){
 get('heading').textContent=LABELS[state.section];root.querySelectorAll('[data-section]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.section===state.section)));
 const f=get('filters');f.innerHTML='';
 if(state.section==='calendar'){f.innerHTML='<label>กลุ่มงาน <select id="group"><option value="">ทั้งหมด</option>'+['สกรีน','ผลิต','ขนส่ง','ออฟฟิศ'].map(g=>'<option>'+g+'</option>').join('')+'</select></label>';get('group').value=group;get('group').onchange=()=>{group=get('group').value;paint();};}
 if(state.section==='leave') {f.innerHTML='<button id="all-leave">ดูทุกวันในเดือน</button>';get('all-leave').onclick=()=>{leaveDate=null;paint();};}
 if(['screen','production','delivery'].includes(state.section)){f.innerHTML='<label>จาก <input type="date" id="from"></label> <label>ถึง <input type="date" id="to"></label> <button id="apply-range">ดูช่วงวันที่</button>';get('from').value=rangeStart||state.date;get('to').value=rangeEnd||state.date;get('apply-range').onclick=()=>{const a=get('from').value,b=get('to').value;if(!a||!b||a>b||(Date.parse(b)-Date.parse(a))/86400000>365){get('notice').textContent='เลือกช่วงวันที่ไม่เกิน 366 วัน';return;}rangeStart=a;rangeEnd=b;state.invalidate();paint();refresh();};}
 if(state.section==='delivery'){const input=document.createElement('input');input.placeholder='ค้นหารหัสใบเสร็จ';input.setAttribute('aria-label','ค้นหารหัสใบเสร็จ');input.value=search;input.oninput=()=>{search=input.value;paint();};f.append(input);}
}
function metadata(){if(!active)return;const now=new Date(Date.now());get('clock').dateTime=now.toISOString();get('clock-date').textContent=clockDateFormat.format(now);get('clock-time').textContent=clockTimeFormat.format(now);get('date').value=state.date;get('connection').textContent=({online:'เชื่อมต่อ',offline:'ออฟไลน์',checking:'กำลังตรวจสอบ',revoked:'ไม่มีสิทธิ์'})[state.connection];get('connection').className='sip-status '+(state.connection==='online'?'green':state.connection==='offline'?'amber':'neutral');}
function paint(){if(!active)return;metadata();const data=state.visible(),el=get('data');const scrolls=Array.from(el.querySelectorAll('[data-scroll-key]'),x=>[x.dataset.scrollKey,x.scrollTop,x.scrollLeft]);try{el.innerHTML=data?renderDashboardData(data,{calendarGroup:group||null,leaveDate,search}):'<section class="sip-card sip-empty">'+(state.connection==='offline'?'ไม่มีข้อมูลออฟไลน์ที่ยังใช้ได้':'กำลังโหลดข้อมูล')+'</section>';}catch{state.invalidate();el.innerHTML='<section class="sip-card sip-empty">ไม่สามารถแสดงข้อมูลชุดนี้ได้ กรุณารีเฟรช</section>';}for(const x of el.querySelectorAll('[data-scroll-key]')){const old=scrolls.find(s=>s[0]===x.dataset.scrollKey);if(old){x.scrollTop=old[1];x.scrollLeft=old[2];}}get('notice').className=state.connection==='offline'?'sip-offline-warning':'';get('notice').textContent=state.connection==='offline'?'แสดงข้อมูลล่าสุดได้ไม่เกิน 15 นาทีเมื่อขาดการเชื่อมต่อ':'';}
async function lineSession(){auth??=await import('./auth.js?v=1.3.455');const s=await auth.authProvider.getSession();if(!s||!['admin','executive'].includes(s.user?.role)||(manage&&s.user.role!=='admin'))throw Object.assign(new Error(),{code:'FORBIDDEN'});lineToken=auth.getSupabaseLineAccessToken();if(!lineToken)throw Object.assign(new Error(),{code:'UNAUTHENTICATED'});}
async function refresh(force=false){
 if(!active||document.hidden)return;if(busy){queued=true;return;}busy=true;const ticket=epoch;
 try{
 if(state.connection!=='online'||force){if(state.connection!=='offline'||force){state.reconnect();paint();}if(account)await lineSession();else result(await api.status(token));if(ticket!==epoch)return;state.authorize();}
 if(account){lineToken=auth.getSupabaseLineAccessToken();if(!lineToken)await lineSession();}
 const [from,to]=range(),key=state.request();const r=result(await api.read({viewerToken:account?null:token,lineToken:account?lineToken:null,section:key.section,from,to}));if(ticket!==epoch)return;
 if(state.accept(key,r)){failures=0;nextPollAt=Date.now()+30000;paint();void live.listen(r.signalTopic);}
 }catch(e){if(ticket!==epoch)return;if(['FORBIDDEN','UNAUTHENTICATED','DISABLED'].includes(e.code)){token=null;live.stop();state.revoke();if(account)blocked(message(e.code));else{await forgetViewer();showEntry(message(e.code));}}else{failures++;nextPollAt=Date.now()+Math.min(300000,30000*2**Math.min(failures,4));state.offline();paint();if(state.connection!=='offline')get('notice').textContent=message(e.code);}}
 finally{busy=false;if(queued){queued=false;queueMicrotask(()=>refresh());}}
}
async function adminView(){
 root.className='sip-manage sip-admin';
 root.innerHTML=`<header class="sip-admin-header">
   <div class="sip-admin-nav"><a class="sip-admin-back" href="./index.html#/admin/manage"><span aria-hidden="true">←</span> กลับเมนู Admin</a><button class="sip-admin-refresh" type="button" data-action="list"><span aria-hidden="true">↻</span> รีเฟรช</button></div>
   <div class="sip-admin-title"><img src="./assets/icons/sip-logo.png" alt="" width="56" height="56"><div><h1>จัดการ PIN และอุปกรณ์</h1><p>ควบคุมการเข้าถึง Dashboard โรงงานจากอุปกรณ์ที่ได้รับอนุญาต</p></div></div>
 </header>
 <div class="sip-admin-stats" id="admin-status" aria-live="polite">
   <article class="sip-admin-stat"><span>สถานะ Dashboard</span><strong id="admin-enabled-value" class="sip-admin-status-value neutral">กำลังตรวจสอบ</strong><small id="admin-enabled-hint">กำลังโหลดสถานะ</small></article>
   <article class="sip-admin-stat"><span>การตั้งรหัส PIN</span><strong id="admin-pin-value" class="sip-admin-status-value neutral">—</strong><small>รหัสสำหรับเปิดจอแสดงข้อมูล</small></article>
   <article class="sip-admin-stat"><span>อุปกรณ์ที่มีสิทธิ์</span><strong id="admin-device-count" class="sip-admin-count">—</strong><small id="admin-device-summary">กำลังโหลดรายการ</small></article>
 </div>
 <p id="admin-message" class="sip-admin-notice" role="status" aria-live="polite" hidden></p>
 <div class="sip-admin-settings">
   <section class="sip-admin-panel" aria-labelledby="pin-settings-title"><h2 id="pin-settings-title">ตั้งรหัส PIN</h2><p>กำหนดรหัสตัวเลข 6 หลักสำหรับผู้เปิด Dashboard</p>
     <form id="setup" class="sip-admin-pin-form"><label for="new-pin">PIN ใหม่</label><div class="sip-admin-pin-field"><input id="new-pin" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" placeholder="••••••" required disabled><button id="admin-pin-save" class="sip-primary" type="submit" disabled>ตั้ง PIN</button></div></form>
     <p class="sip-admin-warning"><strong>ข้อควรทราบ:</strong> เปลี่ยน PIN แล้วอุปกรณ์เดิมทั้งหมดจะต้องยืนยัน PIN ใหม่</p>
   </section>
   <section class="sip-admin-panel" aria-labelledby="access-settings-title"><h2 id="access-settings-title">การเปิดใช้งาน Dashboard</h2><p id="admin-access-help">กำลังตรวจสอบการตั้งค่า</p>
     <div class="sip-admin-access-actions"><button class="sip-primary" type="button" data-action="enable" disabled>เปิดใช้งาน</button><button class="sip-admin-danger-outline" type="button" data-action="disable" disabled>ปิดใช้งาน</button></div>
     <p class="sip-admin-note">เมื่อปิดใช้งาน สิทธิ์ของอุปกรณ์ทั้งหมดจะถูกยกเลิก</p>
   </section>
 </div>
 <section class="sip-admin-panel sip-admin-devices" aria-labelledby="device-list-title"><header class="sip-admin-panel-header"><div><h2 id="device-list-title">อุปกรณ์ที่ได้รับอนุญาต</h2><p>ดูสถานะล่าสุด เปลี่ยนชื่อ หรือยกเลิกสิทธิ์อุปกรณ์</p></div><button class="sip-admin-danger-outline" type="button" data-action="revoke_all" disabled>ยกเลิกสิทธิ์ทุกอุปกรณ์</button></header><div id="devices"><div class="sip-admin-empty" role="status">กำลังโหลดรายการอุปกรณ์…</div></div></section>`;
 let current=null;
 const successText={set_pin:'บันทึก PIN แล้ว อุปกรณ์เดิมต้องยืนยันใหม่',enable:'เปิดใช้งาน Dashboard แล้ว',disable:'ปิดใช้งาน Dashboard และยกเลิกสิทธิ์อุปกรณ์แล้ว',revoke_all:'ยกเลิกสิทธิ์ทุกอุปกรณ์แล้ว',revoke:'ยกเลิกสิทธิ์อุปกรณ์แล้ว',rename:'เปลี่ยนชื่ออุปกรณ์แล้ว'};
 function notice(text='',tone='info'){const el=get('admin-message');el.textContent=text;el.hidden=!text;el.dataset.tone=tone;}
 function statusValue(id,text,tone){const el=get(id);el.textContent=text;el.className='sip-admin-status-value '+tone;}
 function syncControls(){
   root.setAttribute('aria-busy',String(busy));
   for(const el of root.querySelectorAll('button,input'))el.disabled=busy||!current;
   root.querySelector('[data-action="list"]').disabled=busy;
   if(!current||busy)return;
   root.querySelector('[data-action="enable"]').disabled=current.enabled||!current.configured;
   // Emergency controls must remain actionable after a status load: another Admin
   // may enable access or a device may join while this snapshot is displayed.
   // Busy/unknown-status gating, confirmation and server authorization remain in force.
 }
 function renderStatus(r){
   current=r;
   if(!r){statusValue('admin-enabled-value','ตรวจสอบไม่ได้','neutral');statusValue('admin-pin-value','—','neutral');get('admin-enabled-hint').textContent='รีเฟรชเพื่อตรวจสอบสถานะ';get('admin-device-count').textContent='—';get('admin-device-summary').textContent='ไม่ทราบสถานะล่าสุด';get('admin-access-help').textContent='รีเฟรชก่อนเปลี่ยนการตั้งค่า';get('devices').innerHTML='<div class="sip-admin-empty" role="status">ยังไม่สามารถโหลดรายการอุปกรณ์ได้</div>';return;}
   statusValue('admin-enabled-value',r.enabled?'เปิดใช้งาน':'ปิดใช้งาน',r.enabled?'green':'neutral');
   get('admin-enabled-hint').textContent=r.enabled?'อุปกรณ์ที่ได้รับสิทธิ์สามารถเปิดจอได้':'ไม่อนุญาตให้เปิดจอด้วย PIN';
   statusValue('admin-pin-value',r.configured?'ตั้ง PIN แล้ว':'ยังไม่ตั้ง PIN',r.configured?'green':'amber');
   get('admin-pin-save').textContent=r.configured?'เปลี่ยน PIN':'ตั้ง PIN';
   get('admin-device-count').textContent=String(r.devices.length);
   const online=r.devices.filter(d=>d.online===true).length;
   get('admin-device-summary').textContent=online+' ออนไลน์ · '+(r.devices.length-online)+' ออฟไลน์';
   get('admin-access-help').textContent=!r.configured?'ตั้ง PIN ให้เรียบร้อยก่อนเปิดใช้งาน':r.enabled?'เปิดรับการเข้าใช้งานด้วย PIN อยู่':'เปิดใช้งานเพื่อให้จอที่มี PIN เข้าถึง Dashboard ได้';
   if(!r.devices.length){get('devices').innerHTML='<div class="sip-admin-empty"><div class="sip-admin-empty-symbol" aria-hidden="true">▣</div><strong>ยังไม่มีอุปกรณ์ที่ได้รับอนุญาต</strong><p>เมื่อตั้ง PIN และเปิดใช้งานแล้ว อุปกรณ์ที่ยืนยัน PIN สำเร็จจะแสดงในรายการนี้</p></div>';return;}
   get('devices').innerHTML='<div class="sip-admin-table-wrap"><table class="sip-admin-table"><thead><tr><th scope="col">ชื่ออุปกรณ์</th><th scope="col">การเชื่อมต่อ</th><th scope="col">ล่าสุด</th><th scope="col">จัดการ</th></tr></thead><tbody>'+r.devices.map(d=>{const date=new Date(d.last_seen),last=Number.isFinite(date.getTime())?dateFormat.format(date):'—';return '<tr><td data-label="ชื่ออุปกรณ์"><strong class="sip-admin-device-name">'+esc(d.name)+'</strong></td><td data-label="การเชื่อมต่อ"><span class="sip-admin-device-status '+(d.online?'online':'offline')+'">'+(d.online?'ออนไลน์':'ออฟไลน์')+'</span></td><td data-label="ล่าสุด">'+esc(last)+'</td><td data-label="จัดการ"><div class="sip-admin-row-actions"><button type="button" data-rename="'+esc(d.id)+'">เปลี่ยนชื่อ</button><button class="sip-admin-danger-outline" type="button" data-revoke="'+esc(d.id)+'">ยกเลิกสิทธิ์</button></div></td></tr>';}).join('')+'</tbody></table></div>';
 }
 async function action(a,fields={}){
   if(busy||(!current&&a!=='list'))return;
   busy=true;syncControls();notice(a==='list'?'กำลังตรวจสอบข้อมูล…':'กำลังบันทึก…');let saved=false;
   try{await lineSession();if(a!=='list'){result(await api.admin({lineToken,action:a,...fields}));saved=true;}
     const r=result(await api.admin({lineToken,action:'list'}));if(!Array.isArray(r.devices)||typeof r.enabled!=='boolean'||typeof r.configured!=='boolean')throw Object.assign(new Error(),{code:'INVALID_INPUT'});
     renderStatus(r);notice(a==='list'?'':successText[a]||'บันทึกแล้ว','success');
   }catch(e){if(['FORBIDDEN','UNAUTHENTICATED'].includes(e.code)){busy=false;root.removeAttribute('aria-busy');root.onclick=null;blocked(message(e.code));return;}
     renderStatus(null);notice((saved?'บันทึกแล้ว แต่โหลดสถานะล่าสุดไม่ได้ · ':'')+message(e.code)+' กรุณารีเฟรชก่อนดำเนินการอีกครั้ง','error');
   }finally{busy=false;if(get('admin-status'))syncControls();}
 }
 get('setup').onsubmit=e=>{e.preventDefault();if(busy||!current)return;const p=get('new-pin'),pin=p.value;if(!/^\d{6}$/.test(pin)){notice('กรุณากรอก PIN เป็นตัวเลข 6 หลัก','error');return;}p.value='';if(confirm('ตั้งหรือเปลี่ยน PIN และยกเลิกสิทธิ์อุปกรณ์เดิมทั้งหมด?'))void action('set_pin',{pin});};
 root.onclick=e=>{const btn=e.target.closest?.('button');if(!btn||!root.contains(btn)||btn.disabled||busy)return;const d=btn.dataset;if(d.action&&(!['disable','revoke_all'].includes(d.action)||confirm('ยืนยันยกเลิกสิทธิ์อุปกรณ์ทั้งหมด?')))void action(d.action);else if(d.revoke&&confirm('ยกเลิกสิทธิ์อุปกรณ์นี้?'))void action('revoke',{deviceId:d.revoke});else if(d.rename){const deviceName=prompt('ชื่ออุปกรณ์ใหม่');if(deviceName?.trim())void action('rename',{deviceId:d.rename,deviceName:deviceName.trim()});}};
 await action('list');
}
async function start(){try{if(account){await lineSession();if(manage){await adminView();return;}}else{const cleared=await flushPendingLogout();token=pref('logout-pending')==='1'?null:await loadViewer();if(!token){showEntry(cleared?'':message('NETWORK_ERROR'));return;}result(await api.status(token));}state.authorize();showBoard();refresh();}catch(e){if(account||e.code==='NETWORK_ERROR')blocked(message(e.code));else{await forgetViewer();showEntry(message(e.code));}}}
setInterval(()=>{if(!active)return;const previous=state.date,snapshot=state.snapshot;state.tick();if(previous!==state.date){rangeStart=rangeEnd='';leaveDate=null;setupFilters();paint();refresh();}else if(snapshot!==state.snapshot)paint();else metadata();if(auto&&Date.now()>=manualScrollUntil){for(const el of get('data').querySelectorAll('.sip-table-scroll')){if(el.scrollHeight>el.clientHeight)el.scrollTop=el.scrollTop>=el.scrollHeight-el.clientHeight-1?0:el.scrollTop+2;}}},1000);
setInterval(()=>{if(active&&!busy&&!document.hidden&&Date.now()>=nextPollAt)refresh();},1000);
window.addEventListener('offline',()=>{if(active){live.stop();state.offline();paint();}});
window.addEventListener('online',()=>{if(active){state.reconnect();paint();refresh(true);}else if(!account){void flushPendingLogout();}});
document.addEventListener('visibilitychange',()=>{if(active&&document.hidden){live.stop();state.reconnect();paint();}if(active&&!document.hidden){state.reconnect();paint();refresh(true);}});
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='SIP_GET_APP_VERSION')e.ports?.[0]?.postMessage({type:'SIP_APP_VERSION',version:'1.3.455'});});
start();
