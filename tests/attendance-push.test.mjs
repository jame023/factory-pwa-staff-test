import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {webcrypto as crypto} from 'node:crypto';

const root = path.resolve(import.meta.dirname, '..');
const source = fs.readFileSync(process.env.FACTORY_NOTIFICATIONS_SOURCE || path.join(root, 'supabase/functions/factory-notifications/index.ts'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'js/report-push-worker.js'), 'utf8');
const eventId = '00000000-0000-4000-8000-000000000001';
const title = 'มีพนักงานบันทึกออกงาน';
const body = 'สมชาย • 01/12/2026 12:50';

function backend(extra = {}) {
  const context = vm.createContext({TextEncoder, TextDecoder, Uint8Array, DataView, URL, Response, Request,
    AbortSignal, crypto, btoa, atob, Deno: {env: {get: name => ({SUPABASE_URL:'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY:'test-service-token'}[name])}, serve() {}}, ...extra});
  vm.runInContext(stripTypeScriptTypes(source), context);
  return context;
}
function payload(context, kind, details) {
  return JSON.parse(new TextDecoder().decode(context.safeWorkerPayload(kind, eventId, details)));
}
async function show(input) {
  const handlers = new Map(), shown = [];
  const self = {addEventListener: (name, fn) => handlers.set(name, fn),
    registration: {scope:'https://jame023.github.io/factory-pwa-staff-test/', showNotification: async (title, options) => shown.push({title, ...options})},
    clients:{openWindow:async()=>{}}};
  vm.runInNewContext(worker, {self, URL});
  let completion;
  handlers.get('push')({data:{json:()=>input}, waitUntil(value){completion=value;}});
  await completion;
  return shown[0];
}

test('attendance push displays trusted cardholder name and scan time', async () => {
  const sent = payload(backend(), 'attendance_scan', {title, body, card_uid:'NEVER_FORWARD', recipient_id:'NEVER_FORWARD'});
  const notification = await show(sent);
  assert.equal(notification.title, title);
  assert.equal(notification.body, body);
  assert.equal(notification.tag, 'factory-notification-' + eventId);
  assert.equal(notification.data.route, '#/notifications');
  assert.deepEqual(Object.keys(sent).sort(), ['body','eventId','kind','route','title']);
});

test('entry, late entry and delayed scans retain the inbox scan time', async () => {
  for (const [title,body] of [
    ['มีพนักงานบันทึกเข้างาน','สมหญิง • 02/12/2026 07:55'],
    ['มีพนักงานเข้างานสาย','สมชาย • 02/12/2026 08:05 • มาสาย'],
    ['มีพนักงานบันทึกออกงาน','สมหญิง • 30/11/2026 23:59']
  ]) {
    const notification = await show(payload(backend(),'attendance_scan',{title,body}));
    assert.equal(notification.title,title);
    assert.equal(notification.body,body);
  }
});

test('non-object JSON falls back to a generic notification', async () => {
  for(const input of [null,42,'text',[]]) {
    const notification = await show(input);
    assert.equal(notification.title,'มีแจ้งเตือนใหม่');
  }
});

test('reports and leave push payloads retain generic text and exclude details', async () => {
  for (const kind of ['daily_report','weekly_report','leave_submitted','leave_approved','leave_rejected','calendar','registration','unknown']) {
    const sent = payload(backend(), kind, {title, body});
    assert.equal(sent.title, undefined);
    assert.equal(sent.body, undefined);
    const notification = await show({...sent, title, body});
    assert.notEqual(notification.body, body);
    assert.notEqual(notification.title, title);
  }
});

test('old and malformed attendance payloads still show the generic notification', async () => {
  for (const details of [undefined, null, {}, {title,body:''}, {title:123,body}, {title:' ',body}, {title,body:{name:'wrong'}}]) {
    const sent = payload(backend(), 'attendance_scan', details);
    const notification = await show(sent);
    assert.equal(notification.title, 'มีการบันทึกเวลาเข้า–ออก');
    assert.equal(notification.body, 'เปิดแอปเพื่อตรวจสอบเวลา สถานะมาสาย และ OT');
    const direct = await show({kind:'attendance_scan',eventId,...details});
    assert.equal(direct.title, 'มีการบันทึกเวลาเข้า–ออก');
  }
});

test('attendance text is bounded and control characters cannot inject lines', async () => {
  const details = {title:'\u202e'+title+'\n', body:'\u0000'+body+'\n'+ 'ก'.repeat(500)};
  const sent = payload(backend(), 'attendance_scan', details);
  const notification = await show(sent);
  assert.ok(sent.body.length <= 300);
  assert.doesNotMatch(notification.title + notification.body, /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/);
  const direct = await show({kind:'attendance_scan',title:'ก'.repeat(500),body:'ข'.repeat(500)});
  assert.equal(direct.title.length,120);
  assert.equal(direct.body.length,300);
});

test('dispatch encrypts the claimed inbox text and preserves queue completion', async () => {
  const vapid = await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const receiver = await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', receiver.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const b64 = bytes => Buffer.from(bytes).toString('base64url');
  const keys = {public_key:b64(await crypto.subtle.exportKey('raw',vapid.publicKey)), private_jwk:await crypto.subtle.exportKey('jwk',vapid.privateKey)};
  const calls = [], pushes = [];
  const context = backend({fetch:async (url, init) => {
    if (url === 'https://fcm.googleapis.com/test-endpoint') {
      pushes.push(init);
      return new Response('', {status:201});
    }
    const method = new URL(url).pathname.split('/').pop();
    const args = JSON.parse(init.body);
    calls.push({method,args});
    if(method === 'factory_notification_get_vapid_private') return Response.json(keys);
    if(method === 'factory_notification_claim_push_batch') return Response.json([{queue_id:'queue-1',inbox_id:eventId,kind:'attendance_scan',title,body,
      subscriptions:[{id:'sub-1',endpoint:'https://fcm.googleapis.com/test-endpoint',p256dh:b64(pub),auth_key:b64(auth)}]}]);
    if(method === 'factory_notification_finish_push') return Response.json(null);
    throw new Error('Unexpected backend call: '+method);
  }});
  assert.equal((await context.dispatch()).processed,1);
  assert.equal(pushes.length,1);
  const encrypted = Buffer.from(pushes[0].body);
  const senderPublic = encrypted.subarray(21,21+encrypted[20]);
  const sender = await crypto.subtle.importKey('raw',senderPublic,{name:'ECDH',namedCurve:'P-256'},false,[]);
  const secret = await crypto.subtle.deriveBits({name:'ECDH',public:sender},receiver.privateKey,256);
  const hkdf = async (ikm,salt,info,length) => {
    const key = await crypto.subtle.importKey('raw',ikm,'HKDF',false,['deriveBits']);
    return crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},key,length*8);
  };
  const ikm = await hkdf(secret,auth,Buffer.concat([Buffer.from('WebPush: info\0'),pub,senderPublic]),32);
  const cek = await hkdf(ikm,encrypted.subarray(0,16),Buffer.from('Content-Encoding: aes128gcm\0'),16);
  const iv = await hkdf(ikm,encrypted.subarray(0,16),Buffer.from('Content-Encoding: nonce\0'),12);
  const aes = await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['decrypt']);
  const clear = new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,tagLength:128},aes,encrypted.subarray(21+encrypted[20])));
  assert.equal(clear.at(-1),2);
  const received = JSON.parse(new TextDecoder().decode(clear.subarray(0,-1)));
  const notification = await show(received);
  assert.equal(notification.body,body);
  assert.equal(notification.title,title);
  assert.equal(pushes[0].headers['Content-Encoding'],'aes128gcm');
  assert.ok(pushes[0].headers.Authorization.startsWith('vapid t='));
  const finished = calls.find(x=>x.method==='factory_notification_finish_push').args;
  assert.equal(finished.p_result,'sent');
  assert.deepEqual(finished.p_success_endpoints,['https://fcm.googleapis.com/test-endpoint']);
});
