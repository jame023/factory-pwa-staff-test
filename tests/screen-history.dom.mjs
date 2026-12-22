import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {JSDOM} = require(process.env.SIP_TEST_DOM || 'jsdom');
const plain = source => source.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm, '').replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g, '');
const source = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const service = vm.runInNewContext('(function(){' + plain(source('js/screen-history-service.js')) + ';return {validateScreenHistoryRange,summarizeScreenHistory};})()', {Date, Set, Number});
const settle = () => new Promise(setImmediate);
const makeRows = count => Array.from({length:count}, (_, i) => ({id:String(i), date:'2026-12-07', enteredPack:2, missingBottles:1, productionDamagedBottles:3, operatorName:'Employee ' + i, sheetName:'Screen', createdAt:new Date(Date.UTC(2026,11,7,0,0,i)).toISOString()}));
function setup(readScreenHistory) {
  const dom = new JSDOM('<main></main>'), root = dom.window.document.querySelector('main');
  const controller = new dom.window.AbortController();
  const scope = vm.createContext({document:dom.window.document, Date, Set, Number, readScreenHistory, ...service,
    bangkokToday:()=>'2026-12-07', thaiDate:value=>value, thaiDateTime:value=>value,
    e:value=>String(value).replace(/[&<>"']/g, char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))});
  vm.runInContext(plain(source('pages/production/history.js')), scope);
  return {dom, root, controller, render:()=>scope.renderScreenHistory(root,{signal:controller.signal}), close(){controller.abort();dom.window.close();}};
}
test('screen history sums all 1001 matching records and rejects invalid ranges and out-of-range responses', () => {
  const result = service.summarizeScreenHistory(makeRows(1001), {from:'2026-12-01',to:'2026-12-07'});
  assert.equal(result.rows.length,1001); assert.equal(result.totals.packs,2002);
  assert.equal(result.totals.screenDefects,1001); assert.equal(result.totals.productionDefects,3003);
  for (const range of [{from:'2026-02-30',to:'2026-03-01'}, {from:'2026-12-08',to:'2026-12-07'}, {from:'2025-01-01',to:'2026-12-07'}]) assert.throws(()=>service.validateScreenHistoryRange(range));
  assert.doesNotThrow(()=>service.validateScreenHistoryRange({from:'2024-01-01',to:'2024-12-31'}));
  assert.throws(()=>service.summarizeScreenHistory([{date:'2025-12-07'}],{from:'2026-12-01',to:'2026-12-07'}));
  assert.throws(()=>service.summarizeScreenHistory([{date:'2026-12-07',enteredPack:'invalid'}],{from:'2026-12-01',to:'2026-12-07'}));
});
test('manager can page beyond the first eight records while totals cover the complete range', async () => {
  const calls=[], h=setup(async range=>{calls.push(range);return makeRows(61);});
  await h.render();
  assert.equal(calls[0].from,'2026-12-01'); assert.equal(calls[0].to,'2026-12-07');
  assert.equal(h.root.querySelectorAll('.screen-record').length,25);
  assert.match(h.root.querySelector('[data-screen-summary]').textContent,/122/);
  assert.match(h.root.querySelector('[data-screen-page]').textContent,/1–25.*61/);
  h.root.querySelector('[data-screen-next]').click();
  assert.match(h.root.querySelector('[data-screen-page]').textContent,/26–50.*61/);
  h.root.querySelector('[data-screen-next]').click();
  assert.equal(h.root.querySelectorAll('.screen-record').length,11);
  assert.equal(h.root.querySelector('[data-screen-next]').disabled,true);
  assert.match(h.root.querySelector('[data-screen-summary]').textContent,/122/);
  h.root.querySelector('[data-screen-previous]').click();
  assert.match(h.root.querySelector('[data-screen-page]').textContent,/26–50.*61/);
  h.close();
});
test('date filter reloads the selected range and invalid filters never dispatch a read', async () => {
  const calls=[], h=setup(async range=>{calls.push(range);return [];});await h.render();
  const form=h.root.querySelector('form');form.elements.from.value='2026-11-01';form.elements.to.value='2026-11-30';
  form.dispatchEvent(new h.dom.window.Event('submit',{bubbles:true,cancelable:true}));await settle();
  assert.equal(calls.length,2);assert.equal(calls[1].from,'2026-11-01');assert.equal(calls[1].to,'2026-11-30');
  form.elements.from.value='2026-12-01';form.dispatchEvent(new h.dom.window.Event('submit',{bubbles:true,cancelable:true}));await settle();
  assert.equal(calls.length,2);assert.match(h.root.querySelector('[data-screen-status]').textContent,/ถูกต้อง/);h.close();
});
test('failed read does not claim a zero total and retry recovers without changing business records', async () => {
  let fail=true;const h=setup(async()=>{if(fail)throw new Error('network unavailable');return makeRows(2);});await h.render();
  assert.equal(h.root.querySelector('[data-screen-summary]').textContent,'');
  assert.match(h.root.querySelector('[data-screen-status]').textContent,/network unavailable/);
  assert.equal(h.root.querySelector('button[type=submit]').disabled,false);
  fail=false;h.root.querySelector('form').dispatchEvent(new h.dom.window.Event('submit',{bubbles:true,cancelable:true}));await settle();
  assert.equal(h.root.querySelectorAll('.screen-record').length,2);assert.match(h.root.querySelector('[data-screen-summary]').textContent,/4/);h.close();
});
test('late history response cannot paint after route abort and row content is escaped', async () => {
  let resolve;const h=setup(()=>new Promise(done=>{resolve=done;}));const rendering=h.render();h.controller.abort();resolve(makeRows(1));await rendering;
  assert.equal(h.root.querySelector('[data-screen-summary]').textContent,'');h.close();
  const escaped=setup(async()=>[{...makeRows(1)[0],operatorName:'<img src=x onerror=bad()>',note:'<script>bad()</script>'}]);await escaped.render();
  assert.equal(escaped.root.querySelector('img'),null);assert.equal(escaped.root.querySelector('script'),null);
  assert.match(escaped.root.textContent,/<img src=x/);escaped.close();
});
test('mock history uses the same date range and retains account visibility', async () => {
  const state={screenEntries:[{id:'mine',employeeId:'self',date:'2026-12-07'}, {id:'other',employeeId:'other',date:'2026-12-07'}, {id:'old',employeeId:'self',date:'2026-11-30'}]};
  const provider={getSession:async()=>({user:{id:'self',role:'employee',active:true}})};
  const scope=vm.createContext({Date,JSON,Set,sleep:async()=>{},getStore:()=>state,authProvider:provider,
    assertActive(){},assertMockPermission(){},isScreenEmployee:()=>true,...service});
  vm.runInContext(plain(source('js/mock-api.js')),scope);
  const api=vm.runInContext('createMockApi(authProvider)',scope);
  const result=await api('package01','screenManual.history',{from:'2026-12-01',to:'2026-12-07'});
  assert.equal(result.length,1);assert.equal(result[0].id,'mine');
  await assert.rejects(()=>api('package01','screenManual.history',{from:'2026-02-30',to:'2026-03-01'}));
});
