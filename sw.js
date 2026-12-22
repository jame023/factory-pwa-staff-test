const CACHE_NAME="factory-pwa-shell-v1.3.451";
const CACHE_PREFIX="factory-pwa-shell-v";
const APP_VERSION=CACHE_NAME.slice(CACHE_PREFIX.length);
importScripts('./js/report-push-worker.js?v=1.3.451');
const APP_SHELL=[
  "./js/login-entry.js?v=1.3.451",
  "./js/login-transfer.js?v=1.3.451",
  "./js/login-transfer-crypto.js?v=1.3.451",
  "./js/line-confirmation.js?v=1.3.451",
  "./js/liff-login.js?v=1.3.451",
  "./js/screen-history-service.js?v=1.3.451",
  "./pages/production/history.js?v=1.3.451",
  "./",
  "./index.html",
  "./js/dashboard-live.js?v=1.3.451",
  "./dashboard.html",
  "./css/dashboard.css?v=1.3.451",
  "./js/dashboard-page.js?v=1.3.451",
  "./js/dashboard-state.js?v=1.3.451",
  "./js/dashboard-api.js?v=1.3.451",
  "./js/dashboard-data.js?v=1.3.451",
  "./js/dashboard-view.js?v=1.3.451",
  "./js/dashboard-device.js?v=1.3.451",
  "./adapters/package01.js?v=1.3.451",
  "./adapters/package03.js?v=1.3.451",
  "./adapters/package04.js?v=1.3.451",
  "./adapters/package05.js?v=1.3.451",
  "./adapters/package06.js?v=1.3.451",
  "./adapters/package07-legacy.js?v=1.3.451",
  "./adapters/package07.js?v=1.3.451",
  "./adapters/package08.js?v=1.3.451",
  "./adapters/package09-legacy.js?v=1.3.451",
  "./adapters/package09.js?v=1.3.451",
  "./adapters/package10.js?v=1.3.451",
  "./adapters/package11.js?v=1.3.451",
  "./assets/icons/apple-touch-icon.png",
  "./assets/icons/factory-192.png",
  "./assets/icons/factory-512.png",
  "./assets/icons/factory-maskable-512.png",
  "./assets/icons/sip-logo.png",
  "./assets/previews/leave-notice-approved.svg",
  "./assets/previews/leave-notice-cancelled.svg",
  "./assets/previews/leave-notice-pending.svg",
  "./assets/previews/leave-notice-rejected.svg",
  "./components/action-popup.js?v=1.3.451",
  "./components/app-card.js?v=1.3.451",
  "./components/app-header.js?v=1.3.451",
  "./components/bottom-nav.js?v=1.3.451",
  "./components/approved-leave-details.js?v=1.3.451",
  "./components/read-status.js?v=1.3.451",
  "./components/calendar-day-picker.js?v=1.3.451",
  "./components/detail-dialog.js?v=1.3.451",
  "./components/loading.js?v=1.3.451",
  "./components/local-draft-controls.js?v=1.3.451",
  "./components/login-screen.js?v=1.3.451",
  "./components/modal.js?v=1.3.451",
  "./components/status-modal.js?v=1.3.451",
  "./components/toast.js?v=1.3.451",
  "./css/app.css?v=1.3.451",
  "./css/pwa-install.css?v=1.3.451",
  "./css/registration-admin.css?v=1.3.451",
  "./css/registration.css?v=1.3.451",
  "./css/staff-ui.css?v=1.3.451",
  "./css/ui-system.css?v=1.3.451",
  "./js/account-confirmation-state.js?v=1.3.451",
  "./js/access-context.js?v=1.3.451",
  "./js/active-item-names.js?v=1.3.451",
  "./js/admin-audit-contract.js?v=1.3.451",
  "./js/api.js?v=1.3.451",
  "./js/app.js?v=1.3.451",
  "./js/attendance-contract.js?v=1.3.451",
  "./js/attendance-data.js?v=1.3.451",
  "./js/attendance-fixture.js?v=1.3.451",
  "./js/attendance-notification-contract.js?v=1.3.451",
  "./js/auth.js?v=1.3.451",
  "./js/business-request.js?v=1.3.451",
  "./js/business-rules.js?v=1.3.451",
  "./js/calendar-notification-audience.js?v=1.3.451",
  "./js/config.js?v=1.3.451",
  "./js/delivery-service.js?v=1.3.451",
  "./js/directory-snapshot.js?v=1.3.451",
  "./js/executive-attendance-rules.js?v=1.3.451",
  "./js/executive-ot-report-rules.js?v=1.3.451",
  "./js/item-name-admin-repository.js?v=1.3.451",
  "./js/leave-images.js?v=1.3.451",
  "./js/leave-manager-rules.js?v=1.3.451",
  "./js/leave-media.js?v=1.3.451",
  "./js/leave-notification-audience.js?v=1.3.451",
  "./js/leave-rules-legacy.js?v=1.3.451",
  "./js/leave-rules.js?v=1.3.451",
  "./js/leave-review-policy.js?v=1.3.451",
  "./js/leave-service.js?v=1.3.451",
  "./js/leave-entitlement.js?v=1.3.451",
  "./js/live-admin-context.js?v=1.3.451",
  "./js/local-drafts.js?v=1.3.451",
  "./js/live-updates.js?v=1.3.451",
  "./js/machine-admin-auth.js?v=1.3.451",
  "./js/machine-admin-repository.js?v=1.3.451",
  "./js/manager-attendance-fixture.js?v=1.3.451",
  "./js/mock-api.js?v=1.3.451",
  "./js/notification-badge.js?v=1.3.451",
  "./js/notification-client.js?v=1.3.451",
  "./js/app-update-guard.js?v=1.3.451",
  "./js/notification-display.js?v=1.3.451",
  "./js/notification-report.js?v=1.3.451",
  "./js/notification-destination.js?v=1.3.451",
  "./js/notification-inbox-api.js?v=1.3.451",
  "./js/notification-read-state.js?v=1.3.451",
  "./js/notifications.js?v=1.3.451",
  "./js/offline.js?v=1.3.451",
  "./js/ot-date-rules.js?v=1.3.451",
  "./js/ot-service.js?v=1.3.451",
  "./js/permissions.js?v=1.3.451",
  "./js/production-report-service.js?v=1.3.451",
  "./js/pkce-oauth.js?v=1.3.451",
  "./js/pwa-install.js?v=1.3.451",
  "./js/read-only-api.js?v=1.3.451",
  "./js/record-schema.js?v=1.3.451",
  "./js/registration-admin-api.js?v=1.3.451",
  "./js/registration-api.js?v=1.3.451",
  "./js/registration-notification-audience.js?v=1.3.451",
  "./js/report-inbox.js?v=1.3.451",
  "./js/report-period.js?v=1.3.451",
  "./js/report-push-subscription.js?v=1.3.451",
  "./js/report-push-worker.js?v=1.3.451",
  "./js/report-summary.js?v=1.3.451",
  "./js/route-policy.js?v=1.3.451",
  "./js/router.js?v=1.3.451",
  "./js/session-app.js?v=1.3.451",
  "./js/session-manager.js?v=1.3.451",
  "./js/session-vault.js?v=1.3.451",
  "./js/state.js?v=1.3.451",
  "./js/supabase-app-api.js?v=1.3.451",
  "./js/supabase-auth-client.js?v=1.3.451",
  "./js/supabase-employee-repository.js?v=1.3.451",
  "./js/ui-icons.js?v=1.3.451",
  "./js/ui-polish.js?v=1.3.451",
  "./js/utils.js?v=1.3.451",
  "./manifest.webmanifest",
  "./offline.html",
  "./pages/access/index.js?v=1.3.451",
  "./pages/admin/employees.js?v=1.3.451",
  "./pages/admin/groups.js?v=1.3.451",
  "./pages/admin/index.js?v=1.3.451",
  "./pages/admin/item-names.js?v=1.3.451",
  "./pages/admin/leave-proxy.js?v=1.3.451",
  "./pages/admin/machines.js?v=1.3.451",
  "./pages/admin/operational-editor.js?v=1.3.451",
  "./pages/admin/registrations.js?v=1.3.451",
  "./pages/admin/system-status.js?v=1.3.451",
  "./pages/profile/index.js?v=1.3.451",
  "./pages/attendance/index.js?v=1.3.451",
  "./pages/attendance/legacy.js?v=1.3.451",
  "./pages/attendance/manager.js?v=1.3.451",
  "./pages/calendar/index.js?v=1.3.451",
  "./pages/delivery/combined.js?v=1.3.451",
  "./pages/delivery/index.js?v=1.3.451",
  "./pages/devices/index.js?v=1.3.451",
  "./pages/home/index.js?v=1.3.451",
  "./pages/leave/approved-calendar-legacy.js?v=1.3.451",
  "./pages/leave/approved-calendar.js?v=1.3.451",
  "./pages/leave/employee.js?v=1.3.451",
  "./pages/leave/index.js?v=1.3.451",
  "./pages/leave/legacy.js?v=1.3.451",
  "./pages/leave/manager.js?v=1.3.451",
  "./pages/notifications/index.js?v=1.3.451",
  "./pages/ot/index.js?v=1.3.451",
  "./pages/ot/legacy.js?v=1.3.451",
  "./pages/ot/report.js?v=1.3.451",
  "./pages/production/index.js?v=1.3.451",
  "./pages/production-record/index.js?v=1.3.451",
  "./pages/production-report/index.js?v=1.3.451",
  "./pages/registration/index.js?v=1.3.451",
  "./pages/reports/index.js?v=1.3.451",
  "./pages/reports/local-summary.js?v=1.3.451",
  "./pages/reports/menu.js?v=1.3.451",
  "./pages/work-session/independent-output.js?v=1.3.451",
  "./pages/work-session/index.js?v=1.3.451",
  "./pages/work-session/legacy.js?v=1.3.451",
  "./pages/work-session/manager.js?v=1.3.451",
  "./pages/work-session/production-combined.js?v=1.3.451",
  "./pages/work-session/production-data.js?v=1.3.451",
  "./pages/work-session/production-work.js?v=1.3.451",
  "./pages/work-session/screen-combined.js?v=1.3.451",
  "./pages/work-session/screen-data.js?v=1.3.451",
  "./pages/work-session/screen-work.js?v=1.3.451",
  "./README.md",
  "./vendor/licenses/auth-js.txt",
  "./vendor/licenses/functions-js.txt",
  "./vendor/licenses/postgrest-js.txt",
  "./vendor/licenses/realtime-js.txt",
  "./vendor/licenses/storage-js.txt",
  "./vendor/licenses/supabase-js.txt",
  "./vendor/package-lock.json",
  "./vendor/package.json",
  "./vendor/README.md",
  "./vendor/sdk-entry.js?v=1.3.451",
  "./vendor/supabase-js-2.118.0.js?v=1.3.451"
];
const shellUrls=new Set(APP_SHELL.map(asset=>new URL(asset,self.location.href).href));
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE_NAME);
 // A bounded batch avoids opening hundreds of requests at once.
 const urls=[...shellUrls];
 for(let i=0;i<urls.length;i+=8)await cache.addAll(urls.slice(i,i+8).map(url=>new Request(url,{cache:'reload'})));
})()));
function readClientAppVersion(client){
 return new Promise(resolve=>{
  const channel=new MessageChannel();let settled=false;
  const finish=version=>{if(settled)return;settled=true;clearTimeout(timeout);channel.port1.close();resolve(version);};
  const timeout=setTimeout(()=>finish(null),600);
  channel.port1.onmessage=event=>finish(event.data?.type==='SIP_APP_VERSION'&&typeof event.data.version==='string'?event.data.version:null);
  try{client.postMessage({type:'SIP_GET_APP_VERSION'},[channel.port2]);}
  catch{channel.port2.close();finish(null);}
 });
}
async function cleanupOldReleaseCaches(){
 const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
 const versions=await Promise.all(clients.map(readClientAppVersion));
 // Keep old release files while any open page may still request them.
 if(versions.every(version=>version===APP_VERSION)){
  const names=await caches.keys();
  await Promise.all(names.filter(name=>name.startsWith(CACHE_PREFIX)&&name!==CACHE_NAME).map(name=>caches.delete(name)));
 }
}
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 await self.clients.claim();
 await cleanupOldReleaseCaches();
})()));
self.addEventListener('message',event=>{
 if(event.data?.type==='SKIP_WAITING'){self.skipWaiting();return;}
 if(event.data?.type==='SIP_CLEANUP_OLD_CACHES')event.waitUntil(cleanupOldReleaseCaches());
});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);url.hash='';
 if(request.method!=='GET'||url.origin!==self.location.origin)return;
 const scope=new URL(self.registration.scope);
 const navigation=request.mode==='navigate'&&(url.pathname===scope.pathname||url.pathname===scope.pathname+'index.html'||url.pathname===scope.pathname+'dashboard.html');
 const requestedVersion=url.searchParams.get('v');
 const versionedAppAsset=!navigation&&url.pathname.startsWith(scope.pathname)&&/\.(?:m?js|css)$/.test(url.pathname)&&/^\d+\.\d+\.\d+$/.test(requestedVersion||'');
 if(!navigation&&!shellUrls.has(url.href)&&!versionedAppAsset)return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE_NAME);
  if(navigation){
   // Keep HTML and its versioned modules in one release until the new worker
   // activates. A network-first index can strand an old worker with new imports.
   const index=new URL(url.pathname===scope.pathname+'dashboard.html'?'./dashboard.html':'./index.html',scope).href;
   const cached=await cache.match(index);if(cached)return cached;
   try{
    const response=await fetch(request);
    const html=response.ok&&response.headers.get('content-type')?.includes('text/html')?await response.clone().text():'';
    const version=html.match(/<meta\s+name="sip-app-version"\s+content="([\d.]+)"\s*\/?\s*>/i)?.[1];
    if(version===CACHE_NAME.replace('factory-pwa-shell-v','')){await cache.put(index,response.clone());return response;}
    void self.registration.update().catch(()=>{});
   } catch {}
   return await cache.match(new URL('./offline.html',scope).href)||new Response('แอปยังไม่พร้อม กรุณาเชื่อมต่ออินเทอร์เน็ต แล้วปิดแอปและเปิดใหม่',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  }
  if(versionedAppAsset&&requestedVersion!==APP_VERSION){
   const previousCacheName=CACHE_PREFIX+requestedVersion;
   if((await caches.keys()).includes(previousCacheName)){
    const previousAsset=await (await caches.open(previousCacheName)).match(url.href);
    if(previousAsset)return previousAsset;
   }
   try{return await fetch(request);}
   catch{return new Response('ไฟล์ของแท็บเก่าหาไม่พบ กรุณาเชื่อมต่ออินเทอร์เน็ตและเปิดแอปใหม่',{status:503,statusText:'Offline',headers:{'Content-Type':'text/plain; charset=utf-8'}});}
  }
  const cached=await cache.match(url.href);if(cached)return cached;
  try{const response=await fetch(request);if(response.ok&&response.type==='basic')await cache.put(url.href,response.clone());return response;}
  catch{return new Response('Offline',{status:503,statusText:'Offline'});}
 })());
});
