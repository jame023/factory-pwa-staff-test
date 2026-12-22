import test from 'node:test';
import assert from 'node:assert/strict';
import { DashboardState, bangkokDate, DASHBOARD_SECTIONS } from '../js/dashboard-state.js';

test('only the six approved sections are accepted; first open is attendance',()=>{
  assert.deepEqual(DASHBOARD_SECTIONS,['attendance','leave','screen','production','delivery','calendar']);
  const state=new DashboardState({clock:()=>0});
  assert.equal(state.section,'attendance');state.select('production');assert.equal(state.section,'production');
  assert.throws(()=>state.select('admin'));assert.equal(state.section,'production');
});
test('date follows Bangkok midnight only when viewing today',()=>{
  let time=Date.parse('2026-12-21T16:59:59Z');
  const state=new DashboardState({clock:()=>time});
  assert.equal(state.date,'2026-12-21');
  time+=2000;state.tick();assert.equal(state.date,'2026-12-22');
  state.chooseDate('2026-12-15');time+=86400000;state.tick();assert.equal(state.date,'2026-12-15');
  state.chooseToday();assert.equal(state.date,'2026-12-23');
  assert.equal(bangkokDate(time),'2026-12-23');
});
test('snapshot survives fifteen minutes maximum from last verified data, then discarded',()=>{
  let time=1000;const s=new DashboardState({clock:()=>time});
  s.authorize();const k=s.request();s.accept(k,{rows:[1]});s.offline();
  time+=899999;assert.deepEqual(s.visible(),{rows:[1]});
  time+=1;assert.equal(s.visible(),null);assert.equal(s.snapshot,null);
});
test('reconnect hides stale data until server validates rights; stale request cannot restore it',()=>{
  let time=1000;const s=new DashboardState({clock:()=>time});
  s.authorize();const first=s.request();s.accept(first,{rows:[1]});const pending=s.request();
  s.offline();s.reconnect();assert.equal(s.visible(),null);assert.equal(s.accept(pending,{rows:[2]}),false);
  s.authorize();const second=s.request();assert.equal(s.accept(second,{rows:[3]}),true);
  s.revoke();assert.equal(s.visible(),null);assert.equal(s.accept(second,{rows:[4]}),false);
});
test('switching sections or dates cannot show stale or late results',()=>{
  const s=new DashboardState({clock:()=>0});s.authorize();
  const a=s.request();s.select('leave');assert.equal(s.accept(a,{rows:[1]}),false);
  assert.equal(s.visible(),null);const b=s.request();s.chooseDate('1970-01-02');
  assert.equal(s.accept(b,{rows:[2]}),false);
});
test('invalid restored section falls back, dates validated strictly',()=>{
  const s=new DashboardState({clock:()=>0,section:'__proto__'});assert.equal(s.section,'attendance');
  for(const d of ['2026-02-30','2026-1-1','invalid'])assert.throws(()=>s.chooseDate(d));
});

test('an online refresh stuck beyond freshness limit cannot keep old private data or restore stale response',()=>{
 let time=1000;const s=new DashboardState({clock:()=>time});s.authorize();s.accept(s.request(),{rows:[1]});const pending=s.request();
 time+=900000;assert.equal(s.visible(),null);assert.equal(s.connection,'offline');assert.equal(s.accept(pending,{rows:[2]}),false);
});
