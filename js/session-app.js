import { accountConfirmationIdentity, hasAccountConfirmation, rememberAccountConfirmation, clearAccountConfirmation } from './account-confirmation-state.js?v=1.3.443';
import { notificationRouteWithTarget } from './notification-destination.js?v=1.3.443';
import { normalizeRoute, safeReturnRoute } from './route-policy.js?v=1.3.443';
import { requireAccess, getAuthContext as accessContext, resolveDefaultRoute } from './access-context.js?v=1.3.443';
import { authProvider, PWA_LINE_AUTH_POPUP_KEY } from './auth.js?v=1.3.443';
import { verifySession,refreshSession,revokeSession,listenAuthState,getAuthContext } from './session-manager.js?v=1.3.443';
import { startRouter,stopRouter,refreshRoute,invalidateRoute,canNavigateBack,navigateBack } from './router.js?v=1.3.443';
import { renderAppHeader } from '../components/app-header.js?v=1.3.443';
import { renderBottomNav } from '../components/bottom-nav.js?v=1.3.443';
import { renderLoginScreen } from '../components/login-screen.js?v=1.3.443';
import { renderAccountConfirmation } from '../components/account-confirmation.js?v=1.3.443';
import { showStatusModal,isStatusModalOpen } from '../components/status-modal.js?v=1.3.443';
import { showToast } from '../components/toast.js?v=1.3.443';
import { hideActionPopup } from '../components/action-popup.js?v=1.3.443';
import { escapeHtml } from './utils.js?v=1.3.443';
import { startCalendarNotifications } from './notifications.js?v=1.3.443';
import { disableDeviceNotifications, enableDeviceNotifications, readDeviceNotificationState } from './notification-client.js?v=1.3.443';

const page=document.getElementById('page-root'),header=document.getElementById('header-root'),nav=document.getElementById('nav-root'),loading=document.getElementById('page-loading');
let modal,session,stopNotifications,timer,working=false,started=false,applicantMounted=false;
let booting=null,permissionsRefresh;
let loginRecoveryTimer,loginAttempt;
const LOGIN_RECOVERY_KEY='factory-pwa-login-recovery-v1';
const LOGIN_RECOVERY_TTL=10*60*1000;
function loginRecoveryPath(){return location.pathname.replace(/\/index\.html$/,'/');}
function loginRecoveryStorageKey(path=loginRecoveryPath()){return LOGIN_RECOVERY_KEY+':'+path;}
function rememberLoginAttempt({selectAccount=false}={}) {
  loginAttempt={createdAt:Date.now(),path:loginRecoveryPath(),selectAccount:Boolean(selectAccount)};
  try{localStorage.setItem(loginRecoveryStorageKey(loginAttempt.path),JSON.stringify(loginAttempt));}catch{}
}
function clearLoginRecovery() {
  const path=loginRecoveryPath();
  if(loginAttempt?.path===path)loginAttempt=null;
  try{localStorage.removeItem(loginRecoveryStorageKey(path));}catch{}
}
function readLoginAttempt() {
  const path=loginRecoveryPath();
  let attempt=loginAttempt?.path===path?loginAttempt:null;
  try{attempt=JSON.parse(localStorage.getItem(loginRecoveryStorageKey(path)))||attempt;}catch{}
  const age=Date.now()-Number(attempt?.createdAt);
  if(attempt&&attempt.path===path&&Number.isFinite(age)&&age>=0&&age<LOGIN_RECOVERY_TTL)return attempt;
  if(attempt)clearLoginRecovery();
  return null;
}
function canRetryLogin(){return Boolean(readLoginAttempt());}
async function startLoginHandoff({disableAutoLogin=false,selectAccount=false,authWindow=null}={}) {
  // Store intent before leaving SIP so a fresh document can resume the same
  // account-selection flow without retaining any credentials.
  rememberLoginAttempt({selectAccount});
  const handoff=await authProvider.login({disableAutoLogin,...(selectAccount?{selectAccount:true}:{}),...(authWindow?{authWindow}:{})});
  // The OAuth window returns to this app and closes after saving a verified session.
  if(handoff?.popup)return;
  // Android can reject the app handoff without navigating away or invoking
  // an OAuth callback. Restore usable controls after the user can retry.
  loginRecoveryTimer=setTimeout(async()=>{
    if(booting)await booting;
    if(!session&&!document.hidden)loginScreen('ยังยืนยันบัญชี LINE ไม่สำเร็จ ลองอีกครั้ง หรือเลือกยืนยันผ่านเบราว์เซอร์');
  },15000);
}
// Remember confirmation for the same verified Auth session across app restarts.
// Every boot and route guard still verifies Auth and server permissions.
let confirmedAccount=null,confirmingAccount=null;
let headerUserIdentity=null;
let headerNotificationButton=null,headerNotificationState=null,headerNotificationBusy=false,headerNotificationRead=0;
const RETURN_KEY='factory-pwa-return-route-v33';

function clearHeader() {
  headerUserIdentity=null;headerNotificationButton=null;headerNotificationState=null;headerNotificationRead++;
  header.replaceChildren();
}

function paintHeaderNotificationToggle() {
  const button=headerNotificationButton;
  if(!button?.isConnected)return;
  const state=headerNotificationState;
  const label=button.querySelector('[data-device-notification-state]');
  if(label)label.textContent=!state?'กำลังโหลด':!state.supported?'ไม่รองรับ':state.enabled?'เปิด':'ปิด';
  const enabled=Boolean(state?.enabled);
  button.setAttribute('aria-checked',String(enabled));
  button.setAttribute('aria-label',enabled?'ปิดการแจ้งเตือนบนอุปกรณ์นี้':'เปิดการแจ้งเตือนบนอุปกรณ์นี้');
  button.dataset.enabled=String(enabled);
  button.title=state?.permission==='denied'?'การแจ้งเตือนถูกปิดในตั้งค่าเบราว์เซอร์':'เปิดหรือปิดการแจ้งเตือนบนอุปกรณ์นี้';
  button.disabled=headerNotificationBusy||!state?.supported;
}

async function refreshHeaderNotificationState(button=headerNotificationButton) {
  if(!button)return;
  const read=++headerNotificationRead;
  headerNotificationState=null;paintHeaderNotificationToggle();
  try {
    const state=await readDeviceNotificationState();
    if(read!==headerNotificationRead||button!==headerNotificationButton)return;
    headerNotificationState=state;
  } catch {
    if(read!==headerNotificationRead||button!==headerNotificationButton)return;
    headerNotificationState={supported:false,enabled:false,permission:'unknown'};
  }
  paintHeaderNotificationToggle();
}

function bindHeaderNotificationToggle() {
  const button=header.querySelector('[data-device-notification-toggle]');
  headerNotificationButton=button;headerNotificationState=null;
  if(!button)return;
  button.addEventListener('click',async()=>{
    if(button!==headerNotificationButton||headerNotificationBusy||!headerNotificationState?.supported)return;
    const current=headerNotificationState;headerNotificationBusy=true;paintHeaderNotificationToggle();
    try {
      const result=current.enabled?await disableDeviceNotifications():await enableDeviceNotifications();
      const updated={...current,enabled:result.status==='enabled',permission:globalThis.Notification?.permission||current.permission};
      window.dispatchEvent(new CustomEvent('factory-device-notifications-changed',{detail:{...updated,source:'header'}}));
      showToast(result.status==='permission_not_granted'?'ยังไม่ได้อนุญาตการแจ้งเตือนบนอุปกรณ์':updated.enabled?'เปิดการแจ้งเตือนบนอุปกรณ์แล้ว':'ปิดการแจ้งเตือนบนอุปกรณ์แล้ว',result.status==='permission_not_granted'?'info':'success');
    } catch(error) {showToast(error.message||'ตั้งค่าการแจ้งเตือนไม่สำเร็จ','error');}
    finally {
      headerNotificationBusy=false;
      if(button===headerNotificationButton)await refreshHeaderNotificationState(button);
      paintHeaderNotificationToggle();
    }
  });
  void refreshHeaderNotificationState(button);
}

window.addEventListener('factory-device-notifications-changed',event=>{
  if(!event.detail||typeof event.detail.enabled!=='boolean')return;
  headerNotificationState={...(headerNotificationState||{supported:true,permission:globalThis.Notification?.permission||'default'}),...event.detail};
  paintHeaderNotificationToggle();
});
window.addEventListener('focus',()=>void refreshHeaderNotificationState());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshHeaderNotificationState();});
function rememberReturn() {
  const target=safeReturnRoute(location.hash);
  if(target)try{sessionStorage.setItem(RETURN_KEY,target);}catch{}
}
function takeReturn() {
  try {const target=safeReturnRoute(sessionStorage.getItem(RETURN_KEY));sessionStorage.removeItem(RETURN_KEY);return target;}catch{return null;}
}
rememberReturn();
function mask(value) {
  for(const root of [page,header,nav]) {root.hidden=value;root.inert=value;}
  loading.hidden=!value;
}
function closeModal() {modal?.close();modal=null;}
function stopCalendarWatch(){stopNotifications?.();stopNotifications=null;}
function scheduleSessionRefresh(){
  clearTimeout(timer);
  if(document.hidden || !session?.authenticated)return;
  const expires=Date.parse(session.session_expiry);
  if(!Number.isFinite(expires))return;
  // Renew shortly before expiry, rather than verifying every ten seconds.
  const delay=Math.min(2147483647,Math.max(1000,expires-Date.now()-60000));
  timer=setTimeout(()=>void resume(),delay);
}
function refreshAfterPermissionChange(){
  clearTimeout(permissionsRefresh);
  const retry=()=>{
    permissionsRefresh=null;
    if(!session?.authenticated)return;
    // The router refuses navigation during a status operation. Keep the old
    // page invalidated, then re-enter its guard after that operation closes.
    if(document.hidden || isStatusModalOpen()){
      permissionsRefresh=setTimeout(retry,250);return;
    }
    void refreshRoute();
  };
  permissionsRefresh=setTimeout(retry,0);
}
function loginScreen(reason='') {
  clearTimeout(loginRecoveryTimer);
  clearAccountConfirmation();
  confirmedAccount=null;confirmingAccount=null;
  reason=({logout:'ออกจากระบบแล้ว กรุณายืนยัน LINE ใหม่',session_expired:'Session หมดอายุ ต้องยืนยัน LINE ใหม่',inactive:'บัญชีถูกระงับ กรุณาติดต่อ Admin',not_found:'ไม่พบบัญชีพนักงาน กรุณายืนยัน LINE ใหม่',invalid_identity:'ข้อมูลตัวตนไม่ตรงกัน ต้องยืนยัน LINE ใหม่',permissions_changed:'สิทธิ์ถูกเปลี่ยน กรุณายืนยัน LINE ใหม่',data_conflict:'ข้อมูลสิทธิ์ไม่สอดคล้อง กรุณาติดต่อ Admin'})[reason]||reason;
  stopRouter();stopCalendarWatch();session=null;started=false;applicantMounted=false;
  clearHeader();nav.replaceChildren();
  const publicPath=location.hash.replace(/^#/, '');
  if(!['','/','/login','/login/line','/register','/register/status','/unauthorized','/account-blocked','/not-found'].includes(publicPath))history.replaceState(null,'','#/login');
  const publicMessage=publicPath==='/account-blocked'?'บัญชีถูกระงับ':publicPath==='/unauthorized'?'ไม่มีสิทธิ์เข้าหน้านี้':publicPath==='/not-found'?'ไม่พบหน้าที่ต้องการ':'';
  page.innerHTML=(publicMessage?'<section class="notice notice-danger"><h1>'+publicMessage+'</h1></section>':'')+renderLoginScreen(reason,{allowBrowserRetry:canRetryLogin()});mask(false);
  const authenticationButtons=page.querySelectorAll('[data-auth-login],[data-auth-register],[data-auth-browser-retry]');
  const startAuthentication=async event=>{
    if(working)return;working=true;
    const button=event.currentTarget;
    authenticationButtons.forEach(item=>{item.disabled=true;item.setAttribute('data-action-feedback','false');});
    button.textContent=button.hasAttribute('data-auth-register')?'กำลังยืนยัน LINE เพื่อสมัครสมาชิก…':'กำลังเปิดหน้าให้ยืนยันบัญชี LINE…';
    // Keep mobile SSO as the primary action. A separate, explicit retry can
    // avoid a broken Android App Link without changing the normal login flow.
    const disableAutoLogin=button.hasAttribute('data-auth-browser-retry');
    const selectAccount=button.hasAttribute('data-auth-browser-retry')&&readLoginAttempt()?.selectAccount===true;
    try {await startLoginHandoff({disableAutoLogin,selectAccount});}
    catch(error){working=false;loginScreen(error.message);}
    finally {working=false;}
  };
  authenticationButtons.forEach(button=>{button.dataset.actionFeedback='false';button.addEventListener('click',startAuthentication);});
}
function confirmationIdentity(value) {
  return accountConfirmationIdentity(value)||value?.lineAccount?.id;
}
function needsAccountConfirmation(value) {
  if (value?.provider!=='supabase-line') return false;
  if (!value.lineAccount?.id) return true;
  if (hasAccountConfirmation(value)) { confirmedAccount=confirmationIdentity(value); return false; }
  return confirmedAccount!==confirmationIdentity(value);
}
function accountConfirmation(value,message='') {
  clearTimeout(loginRecoveryTimer);clearLoginRecovery();
  stopRouter();stopCalendarWatch();started=false;applicantMounted=false;
  clearTimeout(timer);clearTimeout(permissionsRefresh);clearHeader();nav.replaceChildren();
  const account=value?.lineAccount?.id;
  confirmingAccount=account;
  if(!account){unavailable();return;}
  page.innerHTML=renderAccountConfirmation(value.lineAccount,message);mask(false);
  const portrait=page.querySelector('[data-account-portrait]');
  portrait?.addEventListener('error',()=>{portrait.hidden=true;},{once:true});
  const confirm=page.querySelector('[data-account-confirm]'),switchAccount=page.querySelector('[data-account-switch]');
  const isCurrent=()=>confirmingAccount===account&&session?.lineAccount?.id===account;
  const disable=()=>{for(const button of [confirm,switchAccount]){button.disabled=true;button.dataset.actionFeedback='false';}};
  confirm.addEventListener('click',async()=>{
    if(working||!isCurrent())return;
    working=true;disable();confirm.textContent='กำลังตรวจสอบบัญชี…';
    let verified;
    try {
      const latest=await verifySession();
      verified=latest;
      if(latest?.lineAccount?.id===account&&isCurrent()){confirmedAccount=confirmationIdentity(latest);rememberAccountConfirmation(latest);confirmingAccount=null;}
    } catch {} finally {working=false;}
    if(confirmedAccount===confirmationIdentity(verified)&&session===verified&&session.authenticated&&getAuthContext()===verified) {
      // The confirm click just performed a full verification. Mount that exact
      // result; route guards still obtain fresh server permissions as usual.
      if(session.authenticated){
        if(!document.hidden&&!stopNotifications)stopNotifications=startCalendarNotifications(session.user,showToast);
        scheduleSessionRefresh();
      }
      mask(false);try{await mountVerifiedSession();}catch{unavailable();}
    }
    else if(session&&needsAccountConfirmation(session))accountConfirmation(session,'บัญชีเปลี่ยนแล้ว กรุณาตรวจสอบอีกครั้ง');
    else await boot();
  });
  switchAccount.addEventListener('click',async()=>{
    if(working||!isCurrent())return;
    working=true;disable();switchAccount.textContent='กำลังเปิด LINE เพื่อเปลี่ยนบัญชี…';
    let authWindow=null;
    try {
      authWindow=authProvider.reserveLoginWindow?.()||null;
      clearAccountConfirmation();
      confirmedAccount=null;confirmingAccount=null;session=null;mask(true);
      await revokeSession('logout');
      await startLoginHandoff({selectAccount:true,authWindow});
    } catch(error) {try{authWindow?.close();}catch{}loginScreen(error.message||'เปลี่ยนบัญชีไม่สำเร็จ กรุณาลองใหม่');mask(false);}
    finally {working=false;}
  });
  page.querySelector('#account-confirm-title')?.focus();
}
function chrome() {
  const path=location.hash.replace(/^#/, '');
  const workspaceLabel=path.startsWith('/admin')?'Admin':path.startsWith('/executive')?'ผู้บริหาร':(accessContext().selected_workspace||accessContext().selected_group);
  const homeRoute=accessContext()?.role==='admin'?'admin':'home';
  const currentRoute=normalizeRoute(location.hash).slice(1);
  const identity=String(session.user.id)+'|'+String(session.user.role);
  const reuseHeader=identity===headerUserIdentity&&header.querySelector('[data-device-notification-toggle]');
  if(reuseHeader) {
    const workspace=header.querySelector('[data-workspace-label]');
    if(workspace)workspace.textContent=workspaceLabel||'ยังไม่ได้เลือก';
  } else {
    header.innerHTML=renderAppHeader({...session.user,workspaceLabel},{canGoBack:canNavigateBack()});
    headerUserIdentity=identity;
    bindHeaderNotificationToggle();
    header.querySelector('[data-auth-logout]')?.setAttribute('data-action-feedback','false');
    header.querySelector('[data-auth-logout]')?.addEventListener('click',logout);
  }
  nav.innerHTML=renderBottomNav(currentRoute,homeRoute);

}
async function logout() {
  if(working||isStatusModalOpen())return;working=true;takeReturn();stopRouter();started=false;session=null;clearHeader();nav.replaceChildren();mask(true);
  clearTimeout(loginRecoveryTimer);clearLoginRecovery();
  modal=showStatusModal({message:'กำลังออกจากระบบ',tone:'working'});
  let message='ออกจากระบบสำเร็จ';
  try{await revokeSession('logout');}catch{message='ออกจากระบบในเครื่องแล้ว แต่ยังยืนยันการตัด Session ที่ Server ไม่สำเร็จ';}
  finally{closeModal();working=false;history.replaceState(null,'','#/login');loginScreen(message);}
}
async function routeGuard({signal}={}) {
  if(needsAccountConfirmation(session)){accountConfirmation(session);return false;}
  const requestedHash=location.hash,requestedPath=normalizeRoute(requestedHash);
  let path=requestedPath;
  // Resolve Home only after requireAccess obtains fresh permissions.
  const decision=await requireAccess(path==='/home'?'/':path,{signal});
  if(signal?.aborted)return false;
  session=getAuthContext();
  if(!session?.authenticated)return false;
  if(needsAccountConfirmation(session)){accountConfirmation(session);return false;}
  path=!decision.allowed?decision.redirect:['/','/home','/login','/login/line'].includes(path)?resolveDefaultRoute():decision.path;
  if(['/','/home','/login','/login/line'].includes(decision.path)){
    const next=await requireAccess(path,{signal});
    if(signal?.aborted)return false;
    path=next.allowed?next.path:next.redirect;
  }
  history.replaceState(null,'',decision.allowed&&path===requestedPath?notificationRouteWithTarget(requestedHash,path):'#'+path);
  session={...session,user:{...session.user,selectedGroup:accessContext().selected_group}};
  chrome();return true;
}
function unavailable() {
  stopRouter();started=false;applicantMounted=false;session=null;
  clearHeader();nav.replaceChildren();
  page.innerHTML='<section class="ui-access-state card"><h1>ไม่สามารถตรวจสอบสิทธิ์ได้</h1><p>กรุณาตรวจสอบการเชื่อมต่อ แล้วลองใหม่ ข้อมูลที่ต้องมีสิทธิ์ถูกหยุดไว้ชั่วคราว</p><button class="button button-primary" data-access-retry>ลองใหม่</button><button class="button" data-access-logout>ออกจากระบบ</button></section>';
  mask(false);
  page.querySelector('[data-access-retry]').onclick=()=>void boot();
  page.querySelector('[data-access-logout]').onclick=()=>void logout();
}
listenAuthState(event=>{
  clearTimeout(timer);
  if(event.state==='checking') {
    stopCalendarWatch();
    hideActionPopup();
    loading.textContent=event.phase||'กำลังตรวจสอบบัญชี…';
    mask(true);
    return;
  }
  if(!event.background)closeModal();
  if(event.state==='authenticated') {
    session=event.context;
    if(needsAccountConfirmation(session)) {if(!working)accountConfirmation(session);return;}
    if(!document.hidden)mask(false);
    if(event.changed){
      stopCalendarWatch();
      invalidateRoute();clearHeader();nav.replaceChildren();mask(true);
      showToast('สิทธิ์ของคุณมีการเปลี่ยนแปลง กำลังตรวจหน้าที่เข้าได้');
      refreshAfterPermissionChange();
    }
    if(!document.hidden && !stopNotifications)stopNotifications=startCalendarNotifications(session.user,showToast);
    scheduleSessionRefresh();
  } else if(event.applicant) {
    stopCalendarWatch();
    session=event.applicant;
    if(needsAccountConfirmation(session)){if(!working)accountConfirmation(session);return;}
    mask(false);
  } else {
    if(event.reason==='logout'||event.state==='blocked')clearLoginRecovery();
    if(event.state!=='error')clearAccountConfirmation();
    confirmedAccount=null;confirmingAccount=null;
    session=null;
    stopCalendarWatch();
    clearTimeout(permissionsRefresh);
    if(event.state==='error'){unavailable();return;}
    if(!working&&event.reason!=='logout'&&['unauthenticated','expired'].includes(event.state))rememberReturn();
    stopRouter();started=false;
    history.replaceState(null,'',event.state==='blocked'?'#/account-blocked':'#/login');
    if(working){mask(true);return;}
    loginScreen(event.reason||'');
  }
});
async function resume() {
  if(working || document.hidden)return;
  // LINE may complete in Chrome while the installed app remains open. Re-read
  // the shared encrypted session when that app becomes visible again.
  if(!session && !getAuthContext()){await boot();return;}
  if(needsAccountConfirmation(session)){await boot();return;}
  // Re-render through the same guard so removed rights cannot leave an old page mounted.
  try {
    if(session?.applicant) {await boot();return;}
    await (Date.parse(session.session_expiry)-Date.now()<=60000?refreshSession({background:true}):verifySession({background:true}));
  }catch{}
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){clearTimeout(timer);stopCalendarWatch();return;}
  void resume();
});
window.addEventListener('focus',()=>void resume());
window.addEventListener('pageshow',event=>{if(event.persisted){working=false;mask(true);void boot();}});
window.addEventListener('pagehide',()=>{mask(true);stopRouter();started=false;clearTimeout(timer);clearTimeout(permissionsRefresh);stopCalendarWatch();});
window.addEventListener('hashchange',()=>{if(!session?.authenticated && !applicantMounted){rememberReturn();void boot();}});
async function bootOnce() {
  try {
    session=await verifySession();
    if(session?.authenticated && sessionStorage.getItem(PWA_LINE_AUTH_POPUP_KEY)==='1') {
      sessionStorage.removeItem(PWA_LINE_AUTH_POPUP_KEY);
      try {window.close();} catch {}
      if(window.closed)return;
    }
    await mountVerifiedSession();
  }catch{}
}
async function mountVerifiedSession() {
    if(!session)return;
    if(needsAccountConfirmation(session)){accountConfirmation(session);return;}
    if(session.applicant) {
      stopRouter();started=false;
      applicantMounted=true;const {mountRegistration}=await import('../pages/registration/index.js?v=1.3.443');
      if(!session?.applicant||!applicantMounted)return;
      const registrationRoot=document.createElement('div');page.replaceChildren(registrationRoot);
      await mountRegistration(registrationRoot,{logout});
      if(registrationRoot.isConnected&&applicantMounted)timer=setTimeout(()=>void boot(),10000);return;
    }
    if(!started){started=true;
      const path=location.hash;
      if(!path||['#/login','#/'].includes(path)){
        history.replaceState(null,'','#'+(takeReturn()||resolveDefaultRoute()));
      }
      await startRouter({root:page,loading,userProvider:()=>session?.user,routeChanged:()=>{chrome();},toast:showToast,beforeRoute:routeGuard});
      if(getAuthContext()&&!isStatusModalOpen()){
        hideActionPopup();
      }
    } else {await refreshRoute();}
}
function boot(){
  if(booting)return booting;
  booting=bootOnce().finally(()=>{booting=null;});return booting;
}
export function startSessionApp(){void boot();}



