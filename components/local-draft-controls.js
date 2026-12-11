import {createLocalDraftStore} from '../js/local-drafts.js?v=1.3.449';
import {thaiDateTime} from '../js/utils.js?v=1.3.449';
import {registerAppUpdateProtection} from '../js/app-update-guard.js?v=1.3.449';

// Explicit saves keep photos, credentials and in-flight server requests out of
// local drafts. Callers provide a strict allowlist of business fields.
export async function createDraftControls({owner,kind,isCurrent,isBusy=()=>false,read,restore,signal}) {
  const store=createLocalDraftStore(owner,kind,isCurrent);
  const box=document.createElement('section');box.className='notice notice-info local-draft-controls';
  box.innerHTML='<p data-draft-status role="status">กำลังตรวจร่างในเครื่อง…</p><div class="form-actions"><button type="button" class="button button-small" data-draft-save>เก็บร่างในเครื่อง</button><button type="button" class="button button-small" data-draft-restore>กู้คืนร่าง</button><button type="button" class="button button-small" data-draft-clear>ล้างร่าง</button></div><p class="help-text">ร่างเฉพาะบัญชีนี้บนอุปกรณ์นี้ · เก็บได้ 7 วัน · ไม่รวมรูปหลักฐาน · ยังไม่ได้ส่งบันทึกและไม่ส่งอัตโนมัติ</p>';
  const status=box.querySelector('[data-draft-status]'),buttons=[...box.querySelectorAll('button')];
  let saved=null,busy=false,releaseProtection;
  const alive=()=>!signal?.aborted&&isCurrent();
  const paint=()=>{buttons.forEach(button=>{button.disabled=busy||isBusy()||!alive()||(!saved&&!button.hasAttribute('data-draft-save'));});};
  try {saved=await store.load();status.textContent=saved?'มีร่างในเครื่องจาก '+thaiDateTime(saved.savedAt):'ยังไม่มีร่างในเครื่อง กด “เก็บร่างในเครื่อง” เมื่อต้องการเก็บไว้ทำต่อ';}
  catch {status.textContent='อ่านร่างในเครื่องไม่สำเร็จ ข้อมูลที่กรอกยังไม่ได้เก็บร่าง';}
  const action=async task=>{
    if(busy||isBusy()||!alive())return;busy=true;paint();
    try {await task();}catch(error){if(alive())status.textContent=error.message||'จัดการร่างไม่สำเร็จ กรุณาลองใหม่';}
    finally {busy=false;paint();}
  };
  const clear=async()=>{
    try {await store.clear();saved=null;status.textContent='ล้างร่างในเครื่องแล้ว';paint();return true;}
    catch {status.textContent='ล้างร่างในเครื่องไม่สำเร็จ กรุณาลองอีกครั้งก่อนใช้ร่างเดิม';return false;}
  };
  box.querySelector('[data-draft-save]').addEventListener('click',()=>void action(async()=>{
    const data=read();if(!data)throw new Error('ยังไม่มีข้อมูลสำหรับเก็บร่าง');
    saved=await store.save(data);if(alive())status.textContent='เก็บร่างในเครื่องแล้ว · '+thaiDateTime(saved.savedAt);
  }));
  box.querySelector('[data-draft-restore]').addEventListener('click',()=>void action(async()=>{
    // Re-read under the lock so a cleared/updated draft in another tab is honored.
    saved=await store.load();if(!saved)throw new Error('ไม่พบร่าง หรือร่างหมดอายุแล้ว');
    if(!alive()||isBusy())throw new Error('มีรายการกำลังดำเนินการ กรุณารอผลก่อนกู้คืนร่าง');
    await restore(saved.data);if(alive())status.textContent='กู้คืนร่างแล้ว กรุณาตรวจข้อมูลก่อนกดบันทึกจริง';
  }));
  box.querySelector('[data-draft-clear]').addEventListener('click',()=>void action(clear));
  const reconcile=async()=>{
    if(!saved)return true;
    const data=read();if(!data)return clear();
    try {saved=await store.save(data);status.textContent='ปรับร่างให้เหลือเฉพาะรายการที่ยังไม่บันทึกแล้ว';paint();return true;}
    catch {status.textContent='ปรับร่างไม่สำเร็จ กรุณาตรวจรายการก่อนใช้ร่างเดิม';return false;}
  };
  paint();return {mount(host){if(alive()){
    host.prepend(box);
    releaseProtection ||= registerAppUpdateProtection(box,{isBusy:()=>busy,signal});
    paint();
  }},clear,reconcile};
}
