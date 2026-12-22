// Only the initiating SIP context has the nonextractable decryption key.
// Neither URL parameters nor the relay are a source of authenticated identity.
const encode = value => btoa(String.fromCharCode(...new Uint8Array(value)));
const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
export const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2,'0')).join('');
export async function digest(value) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function recipient() {
  const pair=await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},false,['encrypt','decrypt']);
  return {key:pair.privateKey,publicKey:await crypto.subtle.exportKey('jwk',pair.publicKey)};
}
export async function seal(token, publicKey, id) {
  if(typeof token!=='string'||token.length>10000||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))throw new Error('ไม่พบผลยืนยัน LINE');
  const rsa=await crypto.subtle.importKey('jwk',publicKey,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(id)},key,new TextEncoder().encode(token));
  const wrapped=await crypto.subtle.encrypt({name:'RSA-OAEP'},rsa,await crypto.subtle.exportKey('raw',key));
  return {v:1,iv:encode(iv),body:encode(body),wrapped:encode(wrapped)};
}
export async function unseal(payload,key,id) {
  if(payload?.v!==1||JSON.stringify(payload).length>18000)throw new Error('ผลยืนยันไม่ถูกต้อง');
  const raw=await crypto.subtle.decrypt({name:'RSA-OAEP'},key,decode(payload.wrapped));
  const aes=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  const text=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(payload.iv),additionalData:new TextEncoder().encode(id)},aes,decode(payload.body)));
  if(text.length>10000||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(text))throw new Error('ผลยืนยันไม่ถูกต้อง');
  return text;
}
