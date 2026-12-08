import { APP_MODE } from "../js/config.js?v=1.3.444";
import { escapeHtml } from "../js/utils.js?v=1.3.444";

export function renderLoginScreen(message = "", {allowBrowserRetry=false} = {}) {
  const mock = APP_MODE === "mock";
  const heading = mock ? "เข้าสู่ระบบตัวอย่าง" : "เข้าสู่ระบบด้วย LINE";
  const signedOut = message === "ออกจากระบบสำเร็จ";
  const lineHint = APP_MODE === 'supabase-line'
    ? '<p class="login-description">กด “ยืนยันบัญชี LINE” เพื่อใช้บัญชี LINE บนมือถือ เมื่อยืนยันตัวตนแล้วจะกลับมาที่หน้ายืนยันของ SIP ให้ตรวจสอบบัญชีก่อนเข้าสู่หน้าทำงาน หาก LINE ไม่พร้อม อาจให้กรอกอีเมลและรหัสผ่านบนหน้า LINE</p>' : '';
  return '<section class="login-screen card card-pad" aria-labelledby="login-title">' +
    '<div class="login-brand"><img src="./assets/icons/sip-logo.png" alt="" width="64" height="64"><div><p class="eyebrow">ระบบโรงงาน SIP</p><h1 id="login-title">' + heading + '</h1></div></div>' +
    (mock ? '<p class="login-description">พื้นที่สาธิตสำหรับทดลองใช้งาน</p>' : '') +
    (message ? '<p class="notice ' + (signedOut ? 'notice-success" role="status' : 'notice-warning" role="alert') + '">' + escapeHtml(message) + '</p>' : '') +
    '<div class="login-actions">' +
      '<button class="button button-primary login-submit" type="button" data-auth-login>' + (mock ? "เข้าสู่ระบบตัวอย่าง" : "ยืนยันบัญชี LINE") + '</button>' +
      (mock ? '' : '<button class="button login-register" type="button" data-auth-register>สมัครสมาชิก</button>') +
    (!mock && allowBrowserRetry ? '<button class="button" type="button" data-auth-browser-retry>ยืนยันผ่านเบราว์เซอร์</button><p class="login-description">ใช้เมื่อล็อกอินผ่านแอป LINE ไม่สำเร็จ โดย LINE อาจให้กรอกอีเมลและรหัสผ่านบนเว็บไซต์ของ LINE</p>' : '') +
    '</div>' + lineHint + (!mock ? '<p class="login-description">หาก LINE ขึ้นข้อผิดพลาด ให้ย้อนกลับหรือเปิด SIP อีกครั้ง แล้วเลือก “ยืนยันผ่านเบราว์เซอร์”</p>' : '') +
    '</section>';
}
