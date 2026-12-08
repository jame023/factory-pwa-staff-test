const CACHE_NAME="factory-pwa-shell-v1.3.442";
importScripts('./js/report-push-worker.js?v=1.3.442');
const APP_SHELL=[
  "./js/screen-history-service.js?v=1.3.442",
  "./pages/production/history.js?v=1.3.442",
  "./",
  "./index.html",
  "./adapters/package01.js?v=1.3.442",
  "./adapters/package03.js?v=1.3.442",
  "./adapters/package04.js?v=1.3.442",
  "./adapters/package05.js?v=1.3.442",
  "./adapters/package06.js?v=1.3.442",
  "./adapters/package07-legacy.js?v=1.3.442",
  "./adapters/package07.js?v=1.3.442",
  "./adapters/package08.js?v=1.3.442",
  "./adapters/package09-legacy.js?v=1.3.442",
  "./adapters/package09.js?v=1.3.442",
  "./adapters/package10.js?v=1.3.442",
  "./adapters/package11.js?v=1.3.442",
  "./assets/icons/apple-touch-icon.png",
  "./assets/icons/factory-192.png",
  "./assets/icons/factory-512.png",
  "./assets/icons/factory-maskable-512.png",
  "./assets/icons/sip-logo.png",
  "./assets/previews/leave-notice-approved.svg",
  "./assets/previews/leave-notice-cancelled.svg",
  "./assets/previews/leave-notice-pending.svg",
  "./assets/previews/leave-notice-rejected.svg",
  "./components/action-popup.js?v=1.3.442",
  "./components/app-card.js?v=1.3.442",
  "./components/app-header.js?v=1.3.442",
  "./components/bottom-nav.js?v=1.3.442",
  "./components/approved-leave-details.js?v=1.3.442",
  "./components/read-status.js?v=1.3.442",
  "./components/calendar-day-picker.js?v=1.3.442",
  "./components/detail-dialog.js?v=1.3.442",
  "./components/loading.js?v=1.3.442",
  "./components/account-confirmation.js?v=1.3.442",
  "./components/local-draft-controls.js?v=1.3.442",
  "./components/login-screen.js?v=1.3.442",
  "./components/modal.js?v=1.3.442",
  "./components/status-modal.js?v=1.3.442",
  "./components/toast.js?v=1.3.442",
  "./css/app.css?v=1.3.442",
  "./css/pwa-install.css?v=1.3.442",
  "./css/registration-admin.css?v=1.3.442",
  "./css/registration.css?v=1.3.442",
  "./css/staff-ui.css?v=1.3.442",
  "./css/ui-system.css?v=1.3.442",
  "./js/account-confirmation-state.js?v=1.3.442",
  "./js/access-context.js?v=1.3.442",
  "./js/active-item-names.js?v=1.3.442",
  "./js/admin-audit-contract.js?v=1.3.442",
  "./js/api.js?v=1.3.442",
  "./js/app.js?v=1.3.442",
  "./js/attendance-contract.js?v=1.3.442",
  "./js/attendance-data.js?v=1.3.442",
  "./js/attendance-fixture.js?v=1.3.442",
  "./js/attendance-notification-contract.js?v=1.3.442",
  "./js/auth.js?v=1.3.442",
  "./js/business-request.js?v=1.3.442",
  "./js/business-rules.js?v=1.3.442",
  "./js/calendar-notification-audience.js?v=1.3.442",
  "./js/config.js?v=1.3.442",
  "./js/delivery-service.js?v=1.3.442",
  "./js/directory-snapshot.js?v=1.3.442",
  "./js/executive-attendance-rules.js?v=1.3.442",
  "./js/executive-ot-report-rules.js?v=1.3.442",
  "./js/item-name-admin-repository.js?v=1.3.442",
  "./js/leave-images.js?v=1.3.442",
  "./js/leave-manager-rules.js?v=1.3.442",
  "./js/leave-media.js?v=1.3.442",
  "./js/leave-notification-audience.js?v=1.3.442",
  "./js/leave-rules-legacy.js?v=1.3.442",
  "./js/leave-rules.js?v=1.3.442",
  "./js/leave-review-policy.js?v=1.3.442",
  "./js/leave-service.js?v=1.3.442",
  "./js/leave-entitlement.js?v=1.3.442",
  "./js/live-admin-context.js?v=1.3.442",
  "./js/local-drafts.js?v=1.3.442",
  "./js/live-updates.js?v=1.3.442",
  "./js/machine-admin-auth.js?v=1.3.442",
  "./js/machine-admin-repository.js?v=1.3.442",
  "./js/manager-attendance-fixture.js?v=1.3.442",
  "./js/mock-api.js?v=1.3.442",
  "./js/notification-badge.js?v=1.3.442",
  "./js/notification-client.js?v=1.3.442",
  "./js/app-update-guard.js?v=1.3.442",
  "./js/notification-display.js?v=1.3.442",
  "./js/notification-report.js?v=1.3.442",
  "./js/notification-destination.js?v=1.3.442",
  "./js/notification-inbox-api.js?v=1.3.442",
  "./js/notification-read-state.js?v=1.3.442",
  "./js/notifications.js?v=1.3.442",
  "./js/offline.js?v=1.3.442",
  "./js/ot-date-rules.js?v=1.3.442",
  "./js/ot-service.js?v=1.3.442",
  "./js/permissions.js?v=1.3.442",
  "./js/production-report-service.js?v=1.3.442",
  "./js/pkce-oauth.js?v=1.3.442",
  "./js/pwa-install.js?v=1.3.442",
  "./js/read-only-api.js?v=1.3.442",
  "./js/record-schema.js?v=1.3.442",
  "./js/registration-admin-api.js?v=1.3.442",
  "./js/registration-api.js?v=1.3.442",
  "./js/registration-notification-audience.js?v=1.3.442",
  "./js/report-inbox.js?v=1.3.442",
  "./js/report-period.js?v=1.3.442",
  "./js/report-push-subscription.js?v=1.3.442",
  "./js/report-push-worker.js?v=1.3.442",
  "./js/report-summary.js?v=1.3.442",
  "./js/route-policy.js?v=1.3.442",
  "./js/router.js?v=1.3.442",
  "./js/session-app.js?v=1.3.442",
  "./js/session-manager.js?v=1.3.442",
  "./js/session-vault.js?v=1.3.442",
  "./js/state.js?v=1.3.442",
  "./js/supabase-app-api.js?v=1.3.442",
  "./js/supabase-auth-client.js?v=1.3.442",
  "./js/supabase-employee-repository.js?v=1.3.442",
  "./js/ui-icons.js?v=1.3.442",
  "./js/ui-polish.js?v=1.3.442",
  "./js/utils.js?v=1.3.442",
  "./manifest.webmanifest",
  "./offline.html",
  "./pages/access/index.js?v=1.3.442",
  "./pages/admin/employees.js?v=1.3.442",
  "./pages/admin/groups.js?v=1.3.442",
  "./pages/admin/index.js?v=1.3.442",
  "./pages/admin/item-names.js?v=1.3.442",
  "./pages/admin/leave-proxy.js?v=1.3.442",
  "./pages/admin/machines.js?v=1.3.442",
  "./pages/admin/operational-editor.js?v=1.3.442",
  "./pages/admin/registrations.js?v=1.3.442",
  "./pages/admin/system-status.js?v=1.3.442",
  "./pages/profile/index.js?v=1.3.442",
  "./pages/attendance/index.js?v=1.3.442",
  "./pages/attendance/legacy.js?v=1.3.442",
  "./pages/attendance/manager.js?v=1.3.442",
  "./pages/calendar/index.js?v=1.3.442",
  "./pages/delivery/combined.js?v=1.3.442",
  "./pages/delivery/index.js?v=1.3.442",
  "./pages/devices/index.js?v=1.3.442",
  "./pages/home/index.js?v=1.3.442",
  "./pages/leave/approved-calendar-legacy.js?v=1.3.442",
  "./pages/leave/approved-calendar.js?v=1.3.442",
  "./pages/leave/employee.js?v=1.3.442",
  "./pages/leave/index.js?v=1.3.442",
  "./pages/leave/legacy.js?v=1.3.442",
  "./pages/leave/manager.js?v=1.3.442",
  "./pages/notifications/index.js?v=1.3.442",
  "./pages/ot/index.js?v=1.3.442",
  "./pages/ot/legacy.js?v=1.3.442",
  "./pages/ot/report.js?v=1.3.442",
  "./pages/production/index.js?v=1.3.442",
  "./pages/production-record/index.js?v=1.3.442",
  "./pages/production-report/index.js?v=1.3.442",
  "./pages/registration/index.js?v=1.3.442",
  "./pages/reports/index.js?v=1.3.442",
  "./pages/reports/local-summary.js?v=1.3.442",
  "./pages/reports/menu.js?v=1.3.442",
  "./pages/work-session/independent-output.js?v=1.3.442",
  "./pages/work-session/index.js?v=1.3.442",
  "./pages/work-session/legacy.js?v=1.3.442",
  "./pages/work-session/manager.js?v=1.3.442",
  "./pages/work-session/production-combined.js?v=1.3.442",
  "./pages/work-session/production-data.js?v=1.3.442",
  "./pages/work-session/production-work.js?v=1.3.442",
  "./pages/work-session/screen-combined.js?v=1.3.442",
  "./pages/work-session/screen-data.js?v=1.3.442",
  "./pages/work-session/screen-work.js?v=1.3.442",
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
  "./vendor/sdk-entry.js?v=1.3.442",
  "./vendor/supabase-js-2.118.0.js?v=1.3.442"
];
const shellUrls=new Set(APP_SHELL.map(asset=>new URL(asset,self.location.href).href));
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE_NAME);
 // A bounded batch avoids opening hundreds of requests at once.
 const urls=[...shellUrls];
 for(let i=0;i<urls.length;i+=8)await cache.addAll(urls.slice(i,i+8).map(url=>new Request(url,{cache:'reload'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const names=await caches.keys();
 await Promise.all(names.filter(name=>name.startsWith('factory-pwa-shell-')&&name!==CACHE_NAME).map(name=>caches.delete(name)));
 await self.clients.claim();
})()));
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);url.hash='';
 if(request.method!=='GET'||url.origin!==self.location.origin)return;
 const scope=new URL(self.registration.scope);
 const navigation=request.mode==='navigate'&&(url.pathname===scope.pathname||url.pathname===scope.pathname+'index.html');
 if(!navigation&&!shellUrls.has(url.href))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE_NAME);
  if(navigation){
   // Keep HTML and its versioned modules in one release until the new worker
   // activates. A network-first index can strand an old worker with new imports.
   const index=new URL('./index.html',scope).href;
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
  const cached=await cache.match(url.href);if(cached)return cached;
  try{const response=await fetch(request);if(response.ok&&response.type==='basic')await cache.put(url.href,response.clone());return response;}
  catch{return new Response('Offline',{status:503,statusText:'Offline'});}
 })());
});
