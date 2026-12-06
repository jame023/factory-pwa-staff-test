import { installAppUpdateTracking, readAppUpdateState } from './app-update-guard.js?v=1.3.439';
import { confirmAction } from '../components/modal.js?v=1.3.439';
let offlineNotice = () => {};
let updateReady = false;
let updateRegistration=null,checkingForUpdate=null;
export function checkForAppUpdate() {
  if(checkingForUpdate)return checkingForUpdate;
  checkingForUpdate=(async()=>{
    if(!('serviceWorker' in navigator))throw new Error('เบราว์เซอร์นี้ไม่รองรับการอัปเดตแอป');
    const registration=updateRegistration||await navigator.serviceWorker.getRegistration();
    if(!registration)throw new Error('แอปยังเตรียมการอัปเดตไม่เสร็จ กรุณาลองอีกครั้ง');
    await registration.update();
    return registration.waiting?'available':registration.installing?'installing':'current';
  })().finally(()=>{checkingForUpdate=null;});
  return checkingForUpdate;
}
function bindUpdateCheck() {
  const button=document.querySelector('[data-check-app-update]'),status=document.querySelector('[data-app-update-status]');
  if(!button||button.dataset.bound)return;
  button.dataset.bound='true';
  button.addEventListener('click',async()=>{
    if(button.disabled)return;button.disabled=true;
    if(status)status.textContent='กำลังตรวจเวอร์ชันใหม่…';
    try {
      const result=await checkForAppUpdate();
      if(status)status.textContent=({available:'มีรุ่นใหม่พร้อมแล้ว กด “อัปเดต” ในแถบแจ้งเตือน',installing:'พบรุ่นใหม่ กำลังเตรียมไฟล์อัปเดต…',current:'ตรวจแล้ว ยังไม่พบรุ่นใหม่'})[result];
    } catch(error){if(status)status.textContent=error.message||'ตรวจอัปเดตไม่สำเร็จ กรุณาลองใหม่';}
    finally{button.disabled=false;}
  });
}
export function setOfflineNotice(handler) { offlineNotice = handler; }
export function isOnline() { return typeof navigator === "undefined" || navigator.onLine !== false; }
export function requireOnlineAction(label = "รายการ") {
  if (isOnline()) return true;
  offlineNotice("ออฟไลน์: " + label + " ยังไม่ถูกส่งและไม่มีการบันทึกคิว");
  return false;
}
export function watchConnection() {
  const banner = document.getElementById("connection-banner");
  const render = () => {
    const online = isOnline();
    banner.hidden = online;
    banner.textContent = online
      ? ""
      : "กำลังออฟไลน์ • เปิดหน้าแอปที่แคชไว้ได้ แต่รายการใหม่ยังไม่ถูกส่ง";
  };
  window.addEventListener("online", render);
  window.addEventListener("offline", render);
  render();
}
export async function registerServiceWorker() {
  bindUpdateCheck();
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return null;
  installAppUpdateTracking();
  try {
    const registration = await navigator.serviceWorker.register("./sw.js?v=1.3.439", { scope: "./" });
    updateRegistration=registration;
    let activeUpdatePending = false, applying = false, approval = null, reloaded = false;
    let knownController = navigator.serviceWorker.controller;
    const banner = document.getElementById("update-banner");
    const reload = () => {if (!reloaded) {reloaded = true; location.reload();}};
    const showUpdate = (message = 'มีเวอร์ชันใหม่พร้อมใช้งาน') => {
      if (!registration.waiting && !activeUpdatePending) return;
      updateReady = true;
      banner.innerHTML = '<span data-update-message></span><button class="button button-small" data-update-app>อัปเดต</button>';
      banner.querySelector('[data-update-message]').textContent = message;
      banner.hidden = false;
      banner.querySelector('[data-update-app]').addEventListener('click', async () => {
        if (applying) return;
        applying = true;
        try {
          const before = readAppUpdateState();
          if (before.busy) {showUpdate('กำลังดำเนินการอยู่ กรุณารอผลและปิดหน้าต่างก่อนอัปเดต'); return;}
          if (before.dirty && !await confirmAction({title:'มีข้อมูลที่ยังไม่ได้บันทึก',message:'การอัปเดตจะโหลดหน้าใหม่ ข้อมูลที่กรอกหรือรายการรอบันทึกจะหาย ต้องการทิ้งข้อมูลและอัปเดตหรือไม่?',confirmLabel:'ทิ้งข้อมูลและอัปเดต',danger:true})) return;
          const current = readAppUpdateState();
          if (current.busy || current.revision !== before.revision) {showUpdate('ข้อมูลหรือสถานะเปลี่ยนแล้ว กรุณาตรวจสอบก่อนกดอัปเดตอีกครั้ง'); return;}
          approval = {revision:current.revision};
          if (registration.waiting) registration.waiting.postMessage({type:'SKIP_WAITING'});
          else if (activeUpdatePending) reload();
        } catch (error) {console.warn('App update postponed', error); showUpdate('ยังอัปเดตไม่สำเร็จ ข้อมูลในหน้านี้ยังอยู่ กรุณาลองใหม่');}
        finally {applying = false;}
      });
    };
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdate();
          const status=document.querySelector('[data-app-update-status]');
          if(status)status.textContent='มีรุ่นใหม่พร้อมแล้ว กด “อัปเดต” ในแถบแจ้งเตือน';
        }
        if(worker.state==='redundant'){
          const status=document.querySelector('[data-app-update-status]');
          if(status)status.textContent='เตรียมอัปเดตไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ตแล้วกดตรวจอัปเดตอีกครั้ง';
        }
      });
    });
    showUpdate();
    void registration.update().catch(error => console.warn('Service worker update check failed', error));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      const previousController = knownController;
      knownController = navigator.serviceWorker.controller;
      // A first installation has no previous controller and no page to refresh.
      if (!previousController && !updateReady) return;
      activeUpdatePending = true;
      updateReady = true;
      const current = readAppUpdateState();
      // Another tab can activate the waiting worker. Never reload over new work.
      if (current.busy || (current.dirty && approval?.revision !== current.revision)) {
        approval = null;
        showUpdate('เวอร์ชันใหม่พร้อมแล้ว ข้อมูลในหน้านี้ยังอยู่ บันทึกงานหรือกดอัปเดตเมื่อต้องการ');
        return;
      }
      reload();
    });
    return registration;
  } catch (error) {
    console.warn('Service worker registration failed', error);
    return null;
  }
}
