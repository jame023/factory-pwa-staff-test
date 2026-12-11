import {readDraftRecord,writeDraftRecord} from './session-vault.js?v=1.3.449';

const TTL=7*24*60*60*1000;
const KINDS=new Set(['calendar','production-entry','production-report']);
export function createLocalDraftStore(owner,kind,isCurrent) {
  if(typeof owner!=='string'||!owner||owner.length>100||!KINDS.has(kind)||typeof isCurrent!=='function')throw new Error('ข้อมูลเจ้าของร่างไม่ถูกต้อง');
  const id=encodeURIComponent(owner)+':'+kind;
  const current=()=>{if(!isCurrent())throw new Error('บัญชีเปลี่ยนแล้ว กรุณาเปิดหน้านี้ใหม่');};
  const locked=action=>navigator.locks.request('factory-pwa-draft:'+id,async()=>{current();return action();});
  const aad=new TextEncoder().encode(id);
  return {
    async load(){return locked(async()=>{
      const saved=await readDraftRecord(id);current();if(!saved)return null;
      let value;
      try {
        const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:saved.iv,additionalData:aad},saved.key,saved.ciphertext);
        value=JSON.parse(new TextDecoder().decode(bytes));
      } catch {await writeDraftRecord(id,undefined);return null;}
      current();
      if(value.owner!==owner||value.kind!==kind||!Number.isFinite(value.savedAt)||Date.now()-value.savedAt<0||Date.now()-value.savedAt>TTL){await writeDraftRecord(id,undefined);return null;}
      return {data:value.data,savedAt:value.savedAt};
    });},
    async save(data){return locked(async()=>{
      const savedAt=Date.now(),text=JSON.stringify({owner,kind,savedAt,data});
      const bytes=new TextEncoder().encode(text);
      if(bytes.byteLength>64000)throw new Error('ร่างมีข้อมูลมากเกินไป กรุณาลดจำนวนรายการ');
      const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,bytes);
      current();await writeDraftRecord(id,{key,iv,ciphertext});current();return {data,savedAt};
    });},
    async clear(){return locked(async()=>{await writeDraftRecord(id,undefined);current();});}
  };
}
