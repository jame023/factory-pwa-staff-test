import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { MessageChannel } from 'node:worker_threads';
const root=path.resolve(import.meta.dirname,'..');
const source=fs.readFileSync(path.join(root,'sw.js'),'utf8');
const appSource=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
const version=/factory-pwa-shell-v([\d.]+)/.exec(source)[1];
const origin='https://example.invalid',scope=origin+'/factory/';
const html=v=>'<meta name="sip-app-version" content="'+v+'"><script src="./js/app.js?v='+v+'"></script>';
function harness({cached=true,networkVersion='99.0.0',oldRelease=null,clients=[]}={}) {
  const handlers=new Map(),stores=new Map();let fetches=0,updates=0,online=true;
  const activeName='factory-pwa-shell-v'+version;
  const activeEntries=new Map();stores.set(activeName,activeEntries);
  if(cached)activeEntries.set(scope+'index.html',new Response(html(version)));
  if(oldRelease)stores.set('factory-pwa-shell-v'+oldRelease.version,new Map(oldRelease.assets||[]));
  const cacheFor=name=>({
    match:async key=>stores.get(name)?.get(String(key))?.clone(),
    put:async(key,value)=>stores.get(name)?.set(String(key),value.clone()),
    addAll:async()=>{}
  });
  let clientVersions=[...clients];
  const workerClients=()=>clientVersions.map(clientVersion=>({postMessage:(message,ports)=>{
    if(clientVersion!==null&&message?.type==='SIP_GET_APP_VERSION'&&ports?.[0])ports[0].postMessage({type:'SIP_APP_VERSION',version:clientVersion});
  }}));
  const cacheApi={
    open:async name=>{if(!stores.has(name))stores.set(name,new Map());return cacheFor(name);},
    keys:async()=>[...stores.keys()],
    delete:async name=>stores.delete(name)
  };
  const self={location:new URL(scope+'sw.js'),registration:{scope,update:async()=>{updates++;}},clients:{claim:async()=>{},matchAll:async()=>workerClients()},addEventListener:(event,fn)=>handlers.set(event,fn)};
  vm.runInNewContext(source,{self,URL,Request,Response,MessageChannel,setTimeout,clearTimeout,importScripts(){},caches:cacheApi,fetch:async()=>{fetches++;if(!online)throw new Error('offline');return new Response(html(networkVersion),{headers:{'content-type':'text/html'}});}});
  const fetchEvent=async(url,mode='navigate')=>{let response;handlers.get('fetch')({request:{url,method:'GET',mode},respondWith:value=>{response=value;}});return response?await response:null;};
  const activate=async()=>{let activation;handlers.get('activate')({waitUntil:value=>{activation=Promise.resolve(value);}});await activation;};
  const sendMessage=async data=>{let completion;handlers.get('message')({data,waitUntil:value=>{completion=Promise.resolve(value);}});await completion;};
  return {entries:activeEntries,fetchEvent,activate,sendMessage,setClients:versions=>{clientVersions=[...versions];},cacheNames:()=>[...stores.keys()],get fetches(){return fetches;},get updates(){return updates;},offline:()=>{online=false;}};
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
test('old tab keeps its release cache and can load a lazy module after the new worker activates offline',async()=>{
  const oldVersion='1.3.444',moduleUrl=scope+'pages/leave/index.js?v='+oldVersion;
  const h=harness({oldRelease:{version:oldVersion,assets:[[moduleUrl,new Response('old leave module')]]},clients:[oldVersion]});
  await h.activate();assert.ok(h.cacheNames().includes('factory-pwa-shell-v'+oldVersion));
  h.offline();const response=await h.fetchEvent(moduleUrl,'cors');
  assert.equal(await response.text(),'old leave module');assert.equal(h.fetches,0);
});
test('old release caches are removed when every open client confirms the active release',async()=>{
  const oldVersion='1.3.444',oldName='factory-pwa-shell-v'+oldVersion;
  const h=harness({oldRelease:{version:oldVersion,assets:[]},clients:[version]});
  await h.activate();assert.ok(!h.cacheNames().includes(oldName));
});
test('old release caches are removed when there are no open app clients',async()=>{
  const oldVersion='1.3.444',oldName='factory-pwa-shell-v'+oldVersion;
  const h=harness({oldRelease:{version:oldVersion,assets:[]}});
  await h.activate();assert.ok(!h.cacheNames().includes(oldName));
});
test('old release caches are removed when a current tab resumes after the old tab closes',async()=>{
  const oldVersion='1.3.444',oldName='factory-pwa-shell-v'+oldVersion;
  const h=harness({oldRelease:{version:oldVersion,assets:[]},clients:[oldVersion]});
  await h.activate();assert.ok(h.cacheNames().includes(oldName));
  h.setClients([version]);await h.sendMessage({type:'SIP_CLEANUP_OLD_CACHES'});
  assert.ok(!h.cacheNames().includes(oldName));
});
test('old release caches are kept for existing clients that cannot answer the version handshake',async()=>{
  const oldVersion='1.3.444',oldName='factory-pwa-shell-v'+oldVersion;
  const h=harness({oldRelease:{version:oldVersion,assets:[]},clients:[null]});
  await h.activate();assert.ok(h.cacheNames().includes(oldName));
});
test('app pages answer the worker release-version handshake',()=>{
  assert.match(appSource,/SIP_GET_APP_VERSION/);
  assert.match(appSource,/SIP_APP_VERSION/);
  assert.match(appSource,/version:\s*APP_VERSION/);
  assert.match(appSource,/SIP_CLEANUP_OLD_CACHES/);
  assert.match(appSource,/visibilitychange/);
  assert.match(appSource,/addEventListener\("focus"/);
});
test('private API and other scopes are not cached by the app worker',async()=>{
  const h=harness();assert.equal(await h.fetchEvent('https://api.example.invalid/rest/v1/employees','cors'),null);
  assert.equal(await h.fetchEvent(origin+'/other-app/index.html'),null);
});
