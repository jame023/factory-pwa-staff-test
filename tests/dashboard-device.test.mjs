import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingViewerToken} from '../js/dashboard-device.js';
test('logout tombstone recovers the active encrypted token after interrupted persistence',async()=>{
 const active='a'.repeat(64),pending='b'.repeat(64);
 const options={readPending:async()=>null,readActive:async()=>active};
 assert.equal(await pendingViewerToken(options),null);
 assert.equal(await pendingViewerToken({...options,tombstone:true}),active);
 assert.equal(await pendingViewerToken({...options,tombstone:true,readPending:async()=>pending}),pending);
 assert.equal(await pendingViewerToken({...options,memory:pending}),pending);
});
