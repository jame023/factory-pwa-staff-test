import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const source=fs.readFileSync(path.join(root,'sw.js'),'utf8');
const version=/factory-pwa-shell-v([\d.]+)/.exec(source)[1];
const origin='https://example.invalid',scope=origin+'/factory/';
const html=v=>'<meta name="sip-app-version" content="'+v+'"><script src="./js/app.js?v='+v+'"></script>';
function harness({cached=true,networkVersion='99.0.0'}={}) {
  const handlers=new Map(),entries=new Map();let fetches=0,updates=0,online=true;
  if(cached)entries.set(scope+'index.html',new Response(html(version)));
  const cache={match:async key=>entries.get(String(key))?.clone(),put:async(key,value)=>entries.set(String(key),value.clone())};
  const self={location:new URL(scope+'sw.js'),registration:{scope,update:async()=>{updates++;}},clients:{claim(){}},addEventListener:(event,fn)=>handlers.set(event,fn)};
  vm.runInNewContext(source,{self,URL,Request,Response,importScripts(){},caches:{open:async()=>cache},fetch:async()=>{fetches++;if(!online)throw new Error('offline');return new Response(html(networkVersion),{headers:{'content-type':'text/html'}});}});
  const fetchEvent=async(url,mode='navigate')=>{let response;handlers.get('fetch')({request:{url,method:'GET',mode},respondWith:value=>{response=value;}});return response?await response:null;};
  return {entries,fetchEvent,get fetches(){return fetches;},get updates(){return updates;},offline:()=>{online=false;}};
}
test('active worker keeps its complete cached release when the server has a newer HTML',async()=>{
  const h=harness();assert.match(await (await h.fetchEvent(scope+'index.html')).text(),new RegExp('content="'+version.replaceAll('.','\\.')+'"'));
  assert.equal(h.fetches,0);h.offline();assert.equal((await h.fetchEvent(scope+'index.html')).status,200);
  assert.match(await h.entries.get(scope+'index.html').text(),new RegExp('content="'+version.replaceAll('.','\\.')+'"'));
});
test('missing HTML cache never stores a different release in the active worker cache',async()=>{
  const h=harness({cached:false});const response=await h.fetchEvent(scope+'index.html');assert.equal(response.status,503);
  assert.equal(h.entries.has(scope+'index.html'),false);assert.equal(h.updates,1);
});
test('missing HTML cache may recover the same version from the network',async()=>{
  const h=harness({cached:false,networkVersion:version});assert.equal((await h.fetchEvent(scope+'index.html')).status,200);
  assert.ok(h.entries.has(scope+'index.html'));
});
test('OAuth callback parameters reach the app URL while cached HTML stays version consistent',async()=>{
  const h=harness();const response=await h.fetchEvent(scope+'index.html?code=example&state=example');assert.equal(response.status,200);assert.equal(h.fetches,0);
});
test('private API and other scopes are not cached by the app worker',async()=>{
  const h=harness();assert.equal(await h.fetchEvent('https://api.example.invalid/rest/v1/employees','cors'),null);
  assert.equal(await h.fetchEvent(origin+'/other-app/index.html'),null);
});
