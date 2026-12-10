import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,LINE_LIFF_ID,LINE_LIFF_SUPABASE_PROVIDER} from './config.js?v=1.3.448';
import {readDraftRecord,writeDraftRecord} from './session-vault.js?v=1.3.448';
import {recipient,secret,digest,seal,unseal} from './login-transfer-crypto.js?v=1.3.448';
const RECORD='line-login-transfer-v1';
const OWNER='sip-login-transfer-owner-v1';
export async function relay(action,values={}) {
  const response=await fetch(SUPABASE_URL+'/rest/v1/rpc/factory_login_transfer',{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({p_action:action,...values}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok){
    const error=new Error('เชื่อมต่อการยืนยันกลับ SIP ไม่สำเร็จ กรุณาลองใหม่');
    error.status=response.status;
    throw error;
  }
  return response.json();
}
export async function cancelLoginTransfer(){sessionStorage.removeItem(OWNER);await writeDraftRecord(RECORD,undefined);}
// Caller serializes with the same session lock used for logout and adoption.
export async function beginLoginTransfer() {
  await cancelLoginTransfer();
  const id=crypto.randomUUID(),reader=secret(),writer=secret(),keys=await recipient();
  const created=await relay('create',{p_id:id,p_reader:await digest(reader),p_writer:await digest(writer),p_key:keys.publicKey});
  if(!created?.expires)throw new Error('สร้างคำขอยืนยัน LINE ไม่สำเร็จ');
  await writeDraftRecord(RECORD,{id,reader,key:keys.key,expires:Date.parse(created.expires)});
  sessionStorage.setItem(OWNER,id);
  const url=new URL('https://liff.line.me/'+LINE_LIFF_ID+'/?sip_liff=1');
  url.searchParams.set('sip_transfer',id);url.searchParams.set('sip_writer',writer);
  return url.href;
}
export async function receiveLoginTransfer(client) {
  const attempt=await readDraftRecord(RECORD);
  if(!attempt)return false;
  // Chrome tabs may share the PWA's IndexedDB. Only the initiating document's
  // sessionStorage capability may consume, including after a document reload.
  if(sessionStorage.getItem(OWNER)!==attempt.id)return false;
  if(!Number.isFinite(attempt.expires)||Date.now()>=attempt.expires){await cancelLoginTransfer();throw new Error('คำขอยืนยัน LINE หมดเวลา กรุณาเริ่มใหม่');}
  const result=await relay('receive',{p_id:attempt.id,p_reader:attempt.reader});
  if(result?.pending)return 'pending';
  await cancelLoginTransfer(); // consumed once, including invalid or canceled responses
  if(!result?.payload)throw new Error('คำขอยืนยัน LINE ถูกยกเลิก กรุณาเริ่มใหม่');
  let token=await unseal(result.payload,attempt.key,attempt.id);
  let signed;
  try{signed=await client.auth.signInWithIdToken({provider:LINE_LIFF_SUPABASE_PROVIDER,token});}finally{token=null;}
  if(signed?.error||!signed?.data?.session?.access_token)throw new Error('ระบบตรวจสอบผลยืนยัน LINE ไม่ผ่าน กรุณาเริ่มใหม่');
  return true; // existing getUser + fresh server permission checks still required
}
export async function sendLoginTransfer(id,writer,token) {
  const descriptor=await relay('describe',{p_id:id,p_writer:writer});
  if(!descriptor?.key)throw new Error('คำขอหมดเวลาหรือถูกใช้แล้ว ให้เริ่มจากแอป SIP อีกครั้ง');
  const payload=await seal(token,descriptor.key,id);
  const result=await relay('send',{p_id:id,p_writer:writer,p_payload:payload});
  if(!result?.sent)throw new Error('ส่งผลกลับ SIP ไม่สำเร็จ กรุณาเริ่มใหม่จากแอป');
}
