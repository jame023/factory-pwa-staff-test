// LIFF is opt-in. Supabase Auth verifies the token and issues its own session;
// this module never decodes a token or grants application permissions.
export function requireLiffConfiguration(config) {
  if (config.enabled !== true || !/^2012093356-[A-Za-z0-9]+$/.test(config.liffId || '') ||
      config.provider !== 'custom:factory-pwa-line-liff') {
    const error = new Error('ยังไม่เปิดใช้ LIFF สำหรับ SIP กรุณาใช้ปุ่มเข้าสู่ระบบด้วย LINE');
    error.code = 'oauth_liff_not_configured'; throw error;
  }
}

export function liffEntryUrl(config,flowId='') {
  requireLiffConfiguration(config);
  if(flowId && !/^liff:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(flowId))throw new Error('รายการเข้าสู่ระบบ LIFF ไม่ถูกต้อง');
  const url=new URL('https://liff.line.me/' + config.liffId + '/?sip_liff=1');
  if(flowId)url.searchParams.set('sip_liff_flow',flowId);
  return url.href;
}

let sdkPromise;
let initializedSdk;
export function liffBrowserState() {
  return initializedSdk ? (initializedSdk.isInClient() ? 'in-client' : 'external') : 'unknown';
}
export function openLiffBrowserFallback({selectAccount=false}={}) {
  if (!initializedSdk?.isInClient()) return false;
  const url='https://jame023.github.io/factory-pwa-staff-test/index.html'+(selectAccount?'?sip_line_switch=1':'');
  initializedSdk.openWindow({url,external:true});
  return true;
}
export async function loadLiffSdk() {
  if (globalThis.liff) return globalThis.liff;
  sdkPromise ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timer = setTimeout(() => { script.remove(); reject(new Error('LIFF SDK timeout')); }, 15000);
    script.src = 'https://static.line-scdn.net/liff/edge/versions/2.31.1/sdk.js';
    script.onload = () => { clearTimeout(timer); globalThis.liff ? resolve(globalThis.liff) : reject(new Error('LIFF SDK unavailable')); };
    script.onerror = () => { clearTimeout(timer); script.remove(); reject(new Error('LIFF SDK unavailable')); };
    document.head.append(script);
  }).catch(error => { sdkPromise = null; throw error; });
  return sdkPromise;
}

export async function completeLiffSignIn({config, client, redirectUri, loadSdk = loadLiffSdk, isSignedOut = () => false, claimFlow = async()=>''}) {
  requireLiffConfiguration(config);
  const redirect = new URL(redirectUri);
  if (redirect.origin !== 'https://jame023.github.io' ||
      !['/factory-pwa-staff-test/', '/factory-pwa-staff-test/index.html'].includes(redirect.pathname) ||
      redirect.search || redirect.hash || redirect.username || redirect.password) {
    throw new Error('ที่อยู่กลับเข้า SIP ไม่ถูกต้อง');
  }
  const checkSignOut = () => {
    if (isSignedOut()) { const error = new Error('ออกจากระบบแล้ว กรุณาเข้าสู่ระบบใหม่'); error.code = 'oauth_liff_signed_out'; throw error; }
  };
  checkSignOut();
  let sdk;
  try { sdk = await loadSdk(); await sdk.init({liffId: config.liffId}); }
  catch { const error = new Error('เปิดบริการ LINE ไม่สำเร็จ กรุณาลองเข้าสู่ระบบด้วย LINE แบบปกติ'); error.code = 'oauth_liff_init_failed'; throw error; }
  checkSignOut();
  initializedSdk=sdk;
  const flowId=await claimFlow();
  if (!sdk.isLoggedIn()) {
    if (sdk.isInClient()) { const error = new Error('LINE ยังยืนยันบัญชีไม่สำเร็จ กรุณาปิดแล้วเปิดลิงก์ใหม่'); error.code = 'oauth_liff_not_authenticated'; throw error; }
    // The fixed SIP URL carries intent only. No credentials or return URL supplied by the browser query.
    redirect.searchParams.set('sip_liff', '1');
    if(flowId)redirect.searchParams.set('sip_liff_flow',flowId);
    sdk.login({redirectUri: redirect.href});
    return {redirecting: true};
  }
  let token = sdk.getIDToken();
  if (typeof token !== 'string' || token.length > 10000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
    const error = new Error('ไม่พบ LINE ID token ที่ใช้ได้ กรุณาเข้าสู่ระบบใหม่'); error.code = 'oauth_liff_invalid_token'; throw error;
  }
  checkSignOut();
  let result;
  try {
    // Only the configured native Supabase OIDC endpoint may verify/mint a session.
    result = await client.auth.signInWithIdToken({provider: config.provider, token});
  } catch {
    const error = new Error('เชื่อมต่อระบบยืนยันบัญชีไม่สำเร็จ กรุณาลองใหม่'); error.code = 'oauth_liff_exchange_failed'; throw error;
  } finally { token = null; }
  checkSignOut();
  if (result?.error || !result?.data?.session?.access_token || !result?.data?.session?.refresh_token) {
    const error = new Error('ระบบยังไม่อนุญาตการยืนยันผ่าน LIFF กรุณาใช้ LINE แบบปกติหรือติดต่อ Admin');
    error.code = 'oauth_liff_exchange_failed'; throw error;
  }
  return {authenticated: true}; // The caller MUST run the existing server permission checks.
}
