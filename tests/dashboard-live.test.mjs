import test from 'node:test';
import assert from 'node:assert/strict';
import {liveUpdates} from '../js/dashboard-live.js';
test('private signals coalesce and are ignored after logout',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let notify,count=0,closed=0;
 const client={channel(topic,options){assert.equal(options.config.private,true);return {on(kind,filter,fn){notify=fn;return this;},subscribe(){},unsubscribe(){closed++;}};}};
 const live=liveUpdates(async()=>client,()=>count++);
 await live.listen('sip-'+'a'.repeat(64));notify();notify();t.mock.timers.tick(1600);assert.equal(count,1);
 notify();live.stop();notify();t.mock.timers.tick(1600);assert.equal(count,1);assert.equal(closed,1);
});
test('a failed subscription can retry the same server-provided topic',async()=>{
 let connections=0,status;
 const client={channel(){connections++;return {on(){return this;},subscribe(fn){status=fn;},unsubscribe(){}};}};
 const live=liveUpdates(async()=>client,()=>{});
 const topic='sip-'+'b'.repeat(64);
 await live.listen(topic);status('CHANNEL_ERROR');await live.listen(topic);
 assert.equal(connections,2);live.stop();
});
