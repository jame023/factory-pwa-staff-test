import { APP_MODE, LINE_LIFF_ENABLED, LINE_LIFF_ID, LINE_PWA_RETURN_ENABLED } from "../js/config.js?v=1.3.453";
import { escapeHtml } from "../js/utils.js?v=1.3.453";

export function renderLoginScreen(message = "", {allowBrowserRetry=false,allowAccountSwitch=false} = {}) {
  const mock = APP_MODE === "mock";
  const returnsToApp=typeof LINE_PWA_RETURN_ENABLED !== 'undefined' && LINE_PWA_RETURN_ENABLED===true;
  const heading = mock ? "เข้าสู่ระบบตัวอย่าง" : "เข้าสู่ระบบด้วย LINE";
  const signedOut = message === "ออกจากระบบสำเร็จ";
  const lineHint = APP_MODE === 'supabase-line'
    ? '<p class="login-description">\u0e01\u0e14\u0020\u201c\u0e40\u0e02\u0e49\u0e32\u0e2a\u0e39\u0e48\u0e23\u0e30\u0e1a\u0e1a\u0e14\u0e49\u0e27\u0e22\u0020\u004c\u0049\u004e\u0045\u201d\u0020\u0e41\u0e25\u0e49\u0e27\u0020\u004c\u0049\u004e\u0045\u0020\u0e08\u0e30\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19\u0e1a\u0e31\u0e0d\u0e0a\u0e35\u0e02\u0e2d\u0e07\u0e04\u0e38\u0e13\u0020\u0e08\u0e32\u0e01\u0e19\u0e31\u0e49\u0e19\u0020\u0053\u0049\u0050\u0020\u0e08\u0e30\u0e15\u0e23\u0e27\u0e08\u0e2a\u0e2d\u0e1a\u0e2a\u0e34\u0e17\u0e18\u0e34\u0e4c\u0e41\u0e25\u0e30\u0e40\u0e1b\u0e34\u0e14\u0e2b\u0e19\u0e49\u0e32\u0e17\u0e33\u0e07\u0e32\u0e19\u0e17\u0e31\u0e19\u0e17\u0e35\u0020\u0e44\u0e21\u0e48\u0e15\u0e49\u0e2d\u0e07\u0e01\u0e14\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19\u0e0b\u0e49\u0e33\u0e43\u0e19\u0020\u0053\u0049\u0050</p>' : '';
  return '<section class="login-screen sip-login-refresh card card-pad" aria-labelledby="login-title">' +
    '<div class="login-brand"><img src="./assets/icons/sip-logo.png" alt="" width="64" height="64"><div><p class="eyebrow">ระบบโรงงาน SIP</p><h1 id="login-title">' + heading + '</h1></div></div>' +
    (mock ? '<p class="login-description">พื้นที่สาธิตสำหรับทดลองใช้งาน</p>' : '') +
    (message ? '<p class="notice ' + (signedOut ? 'notice-success" role="status' : 'notice-warning" role="alert') + '">' + escapeHtml(message) + '</p>' : '') +
    '<div class="login-actions">' +
      '<button class="button button-primary login-submit" type="button" data-auth-login>' + (mock ? "\u0e40\u0e02\u0e49\u0e32\u0e2a\u0e39\u0e48\u0e23\u0e30\u0e1a\u0e1a\u0e15\u0e31\u0e27\u0e2d\u0e22\u0e48\u0e32\u0e07" : "\u0e40\u0e02\u0e49\u0e32\u0e2a\u0e39\u0e48\u0e23\u0e30\u0e1a\u0e1a\u0e14\u0e49\u0e27\u0e22\u0020\u004c\u0049\u004e\u0045") + '</button>' +
      (APP_MODE === 'supabase-line' && typeof LINE_LIFF_ENABLED !== 'undefined' && LINE_LIFF_ENABLED === true && /^2012093356-[A-Za-z0-9]+$/.test(LINE_LIFF_ID || '')
        ? '<button class="button login-liff" type="button" data-auth-liff>เปิดผ่าน LINE (LIFF)</button><p class="login-description login-liff-hint">'+(returnsToApp?'ยืนยันบัญชีใน LINE แล้วแตะไอคอน SIP กลับมาใช้งานในแอปเดิม':'อาจเปิด SIP ใน LINE หรือเบราว์เซอร์อื่น หากใช้ไม่ได้ให้เลือกเข้าสู่ระบบด้วย LINE')+'</p>' : '') +
      (!mock && allowAccountSwitch ? '<button class="button login-account-switch" type="button" data-auth-switch-account>\u0e43\u0e0a\u0e49\u0020\u004c\u0049\u004e\u0045\u0020\u0e2d\u0e37\u0e48\u0e19</button>' : '') +
      (mock ? '' : '<button class="button login-register" type="button" data-auth-register>สมัครสมาชิก</button>') +
    (!mock && allowBrowserRetry ? '<button class="button" type="button" data-auth-browser-retry>\u0e25\u0e2d\u0e07\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19\u0020\u004c\u0049\u004e\u0045\u0020\u0e2d\u0e35\u0e01\u0e04\u0e23\u0e31\u0e49\u0e07</button><p class="login-description">\u0e2b\u0e32\u0e01\u0e41\u0e2d\u0e1b\u0020\u004c\u0049\u004e\u0045\u0020\u0e44\u0e21\u0e48\u0e40\u0e1b\u0e34\u0e14\u0020\u0e43\u0e2b\u0e49\u0e25\u0e2d\u0e07\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19\u0e2d\u0e35\u0e01\u0e04\u0e23\u0e31\u0e49\u0e07\u0e43\u0e19\u0e2b\u0e19\u0e49\u0e32\u0e15\u0e48\u0e32\u0e07\u0e02\u0e2d\u0e07\u0e41\u0e2d\u0e1b\u0020\u0053\u0049\u0050</p>' : '') +
    (mock ? '' : '<a class="button login-dashboard" href="./dashboard.html"><span><strong>ดูข้อมูลโรงงาน</strong><small>เข้าสู่ Dashboard ด้วย PIN</small></span><span aria-hidden="true">›</span></a>') +
    '</div>' + (!mock ? '<details class="login-help"><summary>วิธีเข้าสู่ระบบและการแก้ปัญหา</summary>' : '') + (returnsToApp?'<p class="login-description">ทั้ง Android และ iPhone: เปิดจากไอคอน SIP → ยืนยันใน LINE → แตะไอคอน SIP เดิมเพื่อเข้าใช้งาน คำขอมีอายุ 5 นาที หากหมดเวลาให้เริ่มใหม่จาก SIP</p><p class="login-description">ทั้งสองปุ่มใช้วิธีเดียวกัน หากต้องการใช้บัญชีอื่น ให้เปลี่ยนบัญชีใน LINE ก่อนเริ่มใหม่</p>':lineHint) + (!mock ? '<p class="login-description">\u0e2b\u0e32\u0e01\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19\u0e44\u0e21\u0e48\u0e2a\u0e33\u0e40\u0e23\u0e47\u0e08\u0020\u0e43\u0e2b\u0e49\u0e01\u0e25\u0e31\u0e1a\u0e21\u0e32\u0e17\u0e35\u0e48\u0e41\u0e2d\u0e1b\u0020\u0053\u0049\u0050\u0020\u0e41\u0e25\u0e49\u0e27\u0e25\u0e2d\u0e07\u0e2d\u0e35\u0e01\u0e04\u0e23\u0e31\u0e49\u0e07</p>' : '') +
    (!mock ? '</details>' : '') + '</section>';
}
