import test from 'node:test';
import assert from 'node:assert/strict';
import {renderDashboardData,LABELS} from '../js/dashboard-view.js';
const base={ok:true,from:'2026-12-01',to:'2026-12-31',today:'2026-12-21',extra:{},rows:[]};
test('all six empty sections render without fabricating records',()=>{for(const section of Object.keys(LABELS)){assert.ok(renderDashboardData({...base,section}).length>50,section);}});
test('production separates actual units and escapes machine names',()=>{const view=renderDashboardData({...base,section:'production',rows:[{id:'one',date:'2026-12-21',label:'<script>bad</script>',unit:'ใบ',quantity:10},{id:'two',date:'2026-12-21',label:'M2',unit:'แพ็ก',quantity:5}]});assert.ok(!view.includes('<script>'));assert.ok(view.includes('&lt;script&gt;'));assert.ok(view.includes('ใบ'));assert.ok(view.includes('แพ็ก'));});
test('receipt search and leave calendar filters render the matching data',()=>{const view=renderDashboardData({...base,section:'delivery',rows:[{bill:'SD123456789',label:'Demo',quantity:3,status:'ส่งสำเร็จ'},{bill:'SD987654321',label:'Other',quantity:1,status:'ส่งสำเร็จ'}]},{search:'123'});assert.ok(view.includes('SD123456789'));assert.ok(!view.includes('SD987654321'));const leave=renderDashboardData({...base,section:'leave',rows:[{date:'2026-12-21',name:'Worker',group:'ผลิต',type:'ลาป่วย',status:'approved',amount:.5}]});assert.ok(leave.includes('Worker'));assert.ok(leave.includes('0.5'));});

test('on-time attendance is never counted or colored as leave',()=>{
 const html=renderDashboardData({...base,section:'attendance',rows:[{name:'A',checkIn:'08:00',lateMinutes:0,status:'ตรงเวลา'},{name:'B',status:'เข้าตรงเวลา'},{name:'C',status:'ลางาน'}]});
 assert.match(html,/ลางาน<\/span><strong>1<\/strong>/);
 assert.match(html,/sip-status green">ตรงเวลา/);assert.match(html,/sip-status green">เข้าตรงเวลา/);
});
test('delivery quantities of unknown units are not totaled; leave counts use server aggregate',()=>{
 const delivery=renderDashboardData({...base,section:'delivery',rows:[{status:'ส่งสำเร็จ',quantity:17},{status:'ส่งสำเร็จ',quantity:29}]});
 assert.ok(!delivery.includes('>46<'));
 const leave=renderDashboardData({...base,section:'leave',extra:{leaveToday:2,businessToday:1,sickToday:1},rows:[{name:'Same',group:'A',date:base.today,status:'approved'},{name:'Same',group:'A',date:base.today,status:'approved'}]});
 assert.match(leave,/ลาวันนี้<\/span><strong>2<\/strong>/);
});
