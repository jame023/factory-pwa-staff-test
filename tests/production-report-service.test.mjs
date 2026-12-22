import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root=process.env.SIP_SOURCE_ROOT||path.resolve(import.meta.dirname,'..');
const REPORT_OWNER='11111111-1111-4111-8111-111111111111';
const REPORT_MACHINE='22222222-2222-4222-8222-222222222222';
class TestFile {
  constructor(type='image/jpeg'){this.type=type;this.size=4;}
  async arrayBuffer(){return new Uint8Array([1,2,3,4]).buffer;}
}
const plain=source=>source.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'')
  .replace(/\bexport\s+(?=(?:async\s+)?(?:class|function|const|let))/g,'');

function serviceHarness(){
  let token='access-token-1';
  let authContext={authenticated:true,active:true,employee_id:'11111111-1111-4111-8111-111111111111',
    session_id:'session-1',permissions_version:'permissions-1'};
  const requestTokens=[],storageTokens=[],uploadTokens=[];
  const storage={
    async upload(){uploadTokens.push(await clientOptions.accessToken());return {data:{},error:null};},
    async remove(){return {data:[],error:null};},
    async createSignedUrl(){storageTokens.push(await clientOptions.accessToken());return {data:{signedUrl:'https://example.invalid/photo'},error:null};}
  };
  let clientOptions;
  const context=vm.createContext({SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public-test',
    getSupabaseLineAccessToken:()=>token,getAuthContext:()=>authContext,
    createClient:(_url,_key,options)=>{clientOptions=options;return {storage:{from:()=>storage}};},
    URLSearchParams,File:TestFile,crypto:globalThis.crypto,
    sessionStorage:(()=>{const values=new Map();return {getItem:key=>values.get(key)||null,
      setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};})()});
  const factory=vm.runInContext(`(function(){${plain(fs.readFileSync(path.join(root,'js/production-report-service.js'),'utf8'))};return createProductionReportService;})()`,context);
  const requests=[];
  const service=factory({getAuthContext:()=>authContext,ownerId:authContext.employee_id,sessionId:authContext.session_id,
    permissionsVersion:authContext.permissions_version,fetchImpl:async(_url,init)=>{
    const authorization=init.headers.Authorization;requests.push(authorization);requestTokens.push(authorization.slice('Bearer '.length));
    if(init.method==='POST'){
      const body=JSON.parse(init.body);
      return {ok:true,status:201,text:async()=>JSON.stringify([{...body,owner_id:authContext.employee_id}])};
    }
    return {ok:true,status:200,text:async()=> '[]'};
  }});
  return {service,requests,requestTokens,storageTokens,uploadTokens,setToken:value=>{token=value;},setAuthContext:value=>{authContext=value;}};
}

test('access context exposes the current authentication session id',()=>{
  const session={authenticated:true,active:true,employee_id:'11111111-1111-4111-8111-111111111111',
    employee_name:'Test employee',main_group:'ผลิต',groups:['ผลิต'],session_id:'session-1',
    session_expiry:new Date(Date.now()+60_000).toISOString(),user:{role:'employee'}};
  const context=vm.createContext({sessionContext:()=>session,canonicalGroup:value=>value,
    availableWorkspaces:()=>[],workspaceGroups:()=>[],localStorage:{getItem:()=>null}});
  const getAuthContext=vm.runInContext(`(function(){${plain(fs.readFileSync(path.join(root,'js/access-context.js'),'utf8'))};return getAuthContext;})()`,context);
  assert.equal(getAuthContext().session_id,'session-1');
});

test('production report service uses a renewed access token without rebuilding the page',async()=>{
  const h=serviceHarness();
  assert.equal((await h.service.listReports()).length,0);
  h.setToken('access-token-2');
  assert.equal((await h.service.listReports()).length,0);
  await h.service.signedPhoto('productionReports/11111111-1111-4111-8111-111111111111/report/photo.jpg');
  assert.deepEqual(h.requestTokens,['access-token-1','access-token-2']);
  assert.deepEqual(h.storageTokens,['access-token-2']);
});

test('production report upload uses the renewed access token',async()=>{
  const h=serviceHarness();
  h.setToken('access-token-2');
  const report=await h.service.submit({machineId:REPORT_MACHINE,ownerId:REPORT_OWNER,file:new TestFile()});
  assert.equal(report.owner_id,REPORT_OWNER);
  assert.deepEqual(h.uploadTokens,['access-token-2']);
  assert.deepEqual(h.requestTokens,['access-token-2']);
});

test('production report service stops when the same employee starts a new session',async()=>{
  const h=serviceHarness();
  await h.service.listReports();
  h.setToken('access-token-from-new-session');
  h.setAuthContext({authenticated:true,active:true,employee_id:'11111111-1111-4111-8111-111111111111',
    session_id:'session-2',permissions_version:'permissions-1'});
  await assert.rejects(h.service.listReports(),error=>error.code==='SESSION_EXPIRED');
  await assert.rejects(h.service.signedPhoto('productionReports/11111111-1111-4111-8111-111111111111/report/photo.jpg'),
    error=>error.code==='SESSION_EXPIRED');
  assert.equal(h.requests.length,1,'no request is sent after the current account stops matching the page');
});
