import {readDraftRecord,writeDraftRecord} from './session-vault.js?v=1.3.455';
const id='dashboard-viewer-v1';
async function load(pending){
 try{const r=await readDraftRecord(id);if(!r?.key||!r.iv||!r.cipher||Boolean(r.pending)!==pending)return null;
 const token=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:r.iv},r.key,r.cipher));
 return /^[a-f0-9]{64}$/.test(token)?token:null;}catch{return null;}
}
async function store(token,pending){
 try{const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(token));
 await writeDraftRecord(id,{key,iv,cipher,pending});return true;}catch{return false;}
}
export async function forgetViewer(){try{await writeDraftRecord(id,undefined);return true;}catch{return false;}}

export const loadViewer=()=>load(false);
export const loadPendingViewer=()=>load(true);
export const rememberViewer=token=>store(token,false);
export const queueViewerLogout=token=>store(token,true);

// Recover an active vault token when a crash interrupts the pending-record write.
export async function pendingViewerToken({memory,tombstone,readPending=loadPendingViewer,readActive=loadViewer}={}){
 return memory||await readPending()||(tombstone?await readActive():null);
}
