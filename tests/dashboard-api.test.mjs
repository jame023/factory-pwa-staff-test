import test from 'node:test';
import assert from 'node:assert/strict';
import { createDashboardApi } from '../js/dashboard-api.js';

const config={url:'https://example.supabase.co',key:'publishable'};
function recorder(handler){
 const calls=[];
 return {calls,fetchImpl:async(url,options)=>{calls.push({url,options,body:JSON.parse(options.body)});return handler();}};
}
const ok=value=>new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json'}});
test('PIN exchange sends only PIN and device name in a no-store POST; never in URL or bearer',async()=>{
 const f=recorder(()=>ok({ok:true,device_id:'a',token:'b'}));
 const api=createDashboardApi({...config,fetchImpl:f.fetchImpl});
 assert.deepEqual(await api.login('123456','Monitor'),{ok:true,device_id:'a',token:'b'});
 const [call]=f.calls;
 assert.equal(call.url,'https://example.supabase.co/rest/v1/rpc/factory_dashboard_pin_login');
 assert.equal(call.options.method,'POST');assert.equal(call.options.cache,'no-store');assert.equal(call.options.redirect,'error');
 assert.deepEqual(call.body,{p_pin:'123456',p_device_name:'Monitor'});
 assert.equal(call.options.headers.Authorization,undefined);assert.equal(call.options.headers.apikey,'publishable');
});
test('viewer credential remains separate from LINE access token and no arbitrary endpoint is allowed',async()=>{
 const f=recorder(()=>ok({ok:true,rows:[]}));
 const api=createDashboardApi({...config,fetchImpl:f.fetchImpl});
 await api.read({viewerToken:'viewer',section:'calendar',from:'2026-12-01',to:'2026-12-31'});
 const [call]=f.calls;
 assert.equal(call.body.p_viewer_token,'viewer');assert.equal(call.options.headers.Authorization,undefined);
 await assert.rejects(api.read({viewerToken:'viewer',section:'admin',from:'2026-12-01',to:'2026-12-31'}));
 await assert.rejects(api.read({viewerToken:'viewer',lineToken:'line',section:'calendar',from:'2026-12-01',to:'2026-12-31'}));
 assert.equal(f.calls.length,1);
});
test('LINE read and Admin management use account bearer token, not PIN credential',async()=>{
 const f=recorder(()=>ok({ok:true}));
 const api=createDashboardApi({...config,fetchImpl:f.fetchImpl});
 await api.read({lineToken:'line',section:'attendance',from:'2026-12-21',to:'2026-12-21'});
 await api.admin({lineToken:'line',action:'list'});
 assert.equal(f.calls[0].options.headers.Authorization,'Bearer line');
 assert.equal(f.calls[0].body.p_viewer_token,null);
 assert.equal(f.calls[1].options.headers.Authorization,'Bearer line');
 await assert.rejects(api.admin({lineToken:'',action:'list'}));
});
test('wrong PIN format and excessive date range never reach network',async()=>{
 const f=recorder(()=>ok({ok:true}));const api=createDashboardApi({...config,fetchImpl:f.fetchImpl});
 await assert.rejects(api.login('12345','Monitor'));
 await assert.rejects(api.read({viewerToken:'viewer',section:'calendar',from:'2025-01-01',to:'2026-12-31'}));
 assert.equal(f.calls.length,0);
});
test('HTTP denial is distinct from connection loss and malformed data',async()=>{
 const forbidden=createDashboardApi({...config,fetchImpl:async()=>new Response('{}',{status:403})});
 await assert.rejects(forbidden.status('x'),e=>e.code==='FORBIDDEN');
 const offline=createDashboardApi({...config,fetchImpl:async()=>{throw new TypeError('offline')}});
 await assert.rejects(offline.status('x'),e=>e.code==='NETWORK_ERROR');
 const malformed=createDashboardApi({...config,fetchImpl:async()=>ok([])});
 await assert.rejects(malformed.status('x'),e=>e.code==='INVALID_RESPONSE');
});

test('request deadline includes stalled response body and aborts the transport',async()=>{
 let observed;
 const api=createDashboardApi({...config,requestTimeoutMs:25,fetchImpl:async(_url,{signal})=>{
  observed=signal;return {ok:true,json:()=>new Promise(()=>{})};
 }});
 await assert.rejects(api.status('x'),e=>e.code==='NETWORK_ERROR');
 assert.equal(observed.aborted,true);
});
