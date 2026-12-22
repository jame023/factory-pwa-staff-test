import { DASHBOARD_SECTIONS } from './dashboard-state.js?v=1.3.452';
const fail=(code)=>Object.assign(new Error(code),{code});
function date(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw fail('INVALID_DATE');
 const d=new Date(value+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)throw fail('INVALID_DATE');return d.getTime();
}
const allowedAdminActions=new Set(['list','set_pin','enable','disable','rename','revoke','revoke_all']);
const text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max;
export function createDashboardApi({url,key,fetchImpl=globalThis.fetch,requestTimeoutMs=15000}={}){
 const base=new URL(url);if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||!text(key,256))throw fail('INVALID_CONFIG');
 async function call(endpoint,body,{lineToken,signal}={}){
  const headers={apikey:key,Accept:'application/json','Content-Type':'application/json'};
  if(lineToken)headers.Authorization='Bearer '+lineToken;
  if(signal?.aborted)throw signal.reason||fail('NETWORK_ERROR');
  const controller=new AbortController();
  let timer,abort;
  const deadline=new Promise((_,reject)=>{
   abort=()=>{controller.abort();reject(signal?.aborted?(signal.reason||fail('NETWORK_ERROR')):fail('NETWORK_ERROR'));};
   signal?.addEventListener('abort',abort,{once:true});
   timer=setTimeout(abort,requestTimeoutMs);
  });
  const operation=async()=>{
   let response;
   try{response=await fetchImpl(new URL('/rest/v1/rpc/'+endpoint,base).href,{method:'POST',cache:'no-store',redirect:'error',credentials:'omit',headers,body:JSON.stringify(body),signal:controller.signal});}
   catch(error){if(signal?.aborted)throw error;throw fail('NETWORK_ERROR');}
   if(!response.ok)throw fail(({401:'UNAUTHENTICATED',403:'FORBIDDEN',429:'RATE_LIMITED'})[response.status]||'API_ERROR');
   let result;try{result=await response.json();}catch{throw fail(controller.signal.aborted?'NETWORK_ERROR':'INVALID_RESPONSE');}
   if(!result||typeof result!=='object'||Array.isArray(result)||typeof result.ok!=='boolean')throw fail('INVALID_RESPONSE');
   return result;
  };
  try{return await Promise.race([operation(),deadline]);}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
 }
 function viewer(token){if(!text(token,256))throw fail('UNAUTHENTICATED');return token;}
 return Object.freeze({
  async login(pin,deviceName,options={}){
   if(!/^\d{6}$/.test(typeof pin==='string'?pin:'')||!text(deviceName,80))throw fail('INVALID_INPUT');
   return call('factory_dashboard_pin_login',{p_pin:pin,p_device_name:deviceName},{signal:options.signal});
  },
  async status(token,options={}){return call('factory_dashboard_pin_status',{p_viewer_token:viewer(token)},{signal:options.signal});},
  async logout(token,options={}){return call('factory_dashboard_pin_logout',{p_viewer_token:viewer(token)},{signal:options.signal});},
  async rename(token,name,options={}){
   if(!text(name,80))throw fail('INVALID_INPUT');
   return call('factory_dashboard_pin_rename',{p_viewer_token:viewer(token),p_device_name:name},{signal:options.signal});
  },
  async read({viewerToken,lineToken,section,from,to,signal}={}){
   if(Boolean(viewerToken)===Boolean(lineToken))throw fail('INVALID_AUTH_CONTEXT');
   if(!DASHBOARD_SECTIONS.includes(section))throw fail('INVALID_SECTION');
   const start=date(from),end=date(to);if(end<start||(end-start)/86400000>365)throw fail('INVALID_RANGE');
   return call('factory_dashboard_data',{p_viewer_token:viewerToken?viewer(viewerToken):null,p_section:section,p_from:from,p_to:to},{lineToken,signal});
  },
  async admin({lineToken,action,pin,deviceId,deviceName,signal}={}){
   if(!text(lineToken,16384))throw fail('UNAUTHENTICATED');
   if(!allowedAdminActions.has(action))throw fail('INVALID_ACTION');
   if(action==='set_pin'&&!/^\d{6}$/.test(typeof pin==='string'?pin:''))throw fail('INVALID_INPUT');
   if(['rename','revoke'].includes(action)&&!text(deviceId,80))throw fail('INVALID_INPUT');
   if(action==='rename'&&!text(deviceName,80))throw fail('INVALID_INPUT');
   return call('factory_dashboard_admin',{p_action:action,p_pin:action==='set_pin'?pin:null,p_device_id:['rename','revoke'].includes(action)?deviceId:null,p_device_name:action==='rename'?deviceName:null},{lineToken,signal});
  }
 });
}
