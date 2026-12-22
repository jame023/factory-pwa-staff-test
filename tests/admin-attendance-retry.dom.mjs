import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {webcrypto} from 'node:crypto';
const require=createRequire(import.meta.url),{JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom');
const plain=s=>s.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
const source=fs.readFileSync(new URL('../pages/admin/index.js',import.meta.url),'utf8');
function setup(){
 const dom=new JSDOM('<form><select name="employeeId"><option value="employee-one">One</option><option value="employee-two">Two</option></select><input name="date" type="date"><input name="checkIn"><textarea name="changeReason"></textarea><button type="submit">Save</button></form>',{url:'https://example.invalid/'}),w=dom.window;
 const scope=vm.createContext({crypto:webcrypto,document:w.document,Option:w.Option});vm.runInContext(plain(source),scope);
 return {dom,w,scope,form:w.document.querySelector('form'),storage:w.sessionStorage,close:()=>w.close()};
}
const values={employeeId:'employee-one',employee:'Employee One',date:'2026-12-01',checkIn:'08:05',checkOut:'17:00'};
test('confirmed write followed by read failure offers only a list reload, never another save',async()=>{
 const h=setup();try{
  const root=h.w.document.createElement('main');h.w.document.body.append(root);let reads=0;
  h.scope.showAttendanceCommittedReload(root,async()=>{reads++;});
  assert.match(root.textContent,/บันทึกและยืนยัน Audit แล้ว/);
  assert.equal(root.querySelector('form'),null);assert.equal(root.querySelectorAll('input,select,textarea').length,0);
  root.querySelector('button').click();await new Promise(setImmediate);assert.equal(reads,1);
 }finally{h.close();}
});
test('an unresolved save cannot replace its request after changing employee, date, reason or version',()=>{
 const h=setup();try{
  const retry=h.scope.createAttendanceRetry(h.storage,'admin-one',null);
  const sent=retry.prepare(values,'Original reason',null);
  const replay=retry.prepare({...values,employeeId:'employee-two',date:'2026-12-02'},'New reason',{updatedAt:'changed'});
  assert.deepEqual(JSON.parse(JSON.stringify(replay)),JSON.parse(JSON.stringify(sent)));
  assert.equal(replay.values.employeeId,'employee-one');assert.equal(replay.values.date,'2026-12-01');
  assert.equal(replay.reason,'Original reason');assert.equal(replay.expectedBefore,null);assert.equal(replay.id,null);
 }finally{h.close();}
});
test('reload restores frozen fields and replays exactly the old edit version and request',()=>{
 const h=setup();try{
  const saved=h.scope.createAttendanceRetry(h.storage,'admin-one','record-one').prepare(values,'Correction',{id:'record-one',updatedAt:'2026-12-01T01:00:00Z'});
  const reopened=h.scope.createAttendanceRetry(h.storage,'admin-one','record-one');
  const pending=reopened.read();h.scope.restoreAttendancePending(h.form,pending);
  assert.equal(h.form.elements.employeeId.value,'employee-one');assert.equal(h.form.elements.date.value,'2026-12-01');
  assert.equal(h.form.elements.changeReason.value,'Correction');
  assert.ok([...h.form.querySelectorAll('input,select,textarea')].every(field=>field.disabled));
  assert.equal(h.form.querySelector('button').disabled,false);
  h.form.elements.employeeId.value='employee-two';
  const replay=reopened.prepare({...values,employeeId:'employee-two'},'Changed',null);
  assert.equal(replay.requestId,saved.requestId);assert.equal(replay.expectedBefore.updatedAt,'2026-12-01T01:00:00Z');
  assert.equal(replay.values.employeeId,'employee-one');
 }finally{h.close();}
});
test('pending packets are isolated by actor and target; clearing one preserves the others',()=>{
 const h=setup();try{
  const one=h.scope.createAttendanceRetry(h.storage,'admin-one',null),two=h.scope.createAttendanceRetry(h.storage,'admin-two',null),edit=h.scope.createAttendanceRetry(h.storage,'admin-one','record-one');
  one.prepare(values,'One',null);assert.equal(two.read(),null);assert.equal(edit.read(),null);
  two.prepare(values,'Two',null);edit.prepare(values,'Edit',{updatedAt:'old'});one.clear();
  assert.equal(one.read(),null);assert.equal(two.read().reason,'Two');assert.equal(edit.read().reason,'Edit');
 }finally{h.close();}
});
test('storage read/write failures and malformed packets fail closed before a fresh request is prepared',()=>{
 const h=setup();try{
  const readFails=h.scope.createAttendanceRetry({getItem(){throw Error('read denied');}},'admin',null);
  assert.throws(()=>readFails.prepare(values,'Reason',null),/read denied/);
  const writeFails=h.scope.createAttendanceRetry({getItem:()=>null,setItem(){throw Error('write denied');}},'admin',null);
  assert.throws(()=>writeFails.prepare(values,'Reason',null),/write denied/);
  h.storage.setItem('factory-admin-attendance:admin:new',JSON.stringify({requestId:'legacy',values}));
  assert.throws(()=>h.scope.createAttendanceRetry(h.storage,'admin',null).prepare(values,'Reason',null));
 }finally{h.close();}
});
test('a failed clear retains the exact pending packet rather than preparing another write',()=>{
 const h=setup();try{
  const map=new Map(),storage={getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value),removeItem(){throw Error('clear denied');}};
  const retry=h.scope.createAttendanceRetry(storage,'admin',null),first=retry.prepare(values,'Original',null);
  assert.throws(()=>retry.clear(),/clear denied/);
  assert.equal(retry.prepare({...values,date:'2026-12-02'},'Changed',null).requestId,first.requestId);
 }finally{h.close();}
});
