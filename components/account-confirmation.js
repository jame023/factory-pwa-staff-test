import { escapeHtml } from '../js/utils.js?v=1.3.444';

function portraitUrl(value) {
  try {
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password&&
      (url.hostname==='line-scdn.net'||url.hostname.endsWith('.line-scdn.net'))?url.href:'';
  } catch {return '';}
}

export function renderAccountConfirmation(profile,message='') {
  const name=typeof profile?.name==='string'&&profile.name.trim()?profile.name.trim():'บัญชี LINE';
  const picture=portraitUrl(profile?.picture);
  return '<section class="login-screen account-confirmation card card-pad" aria-labelledby="account-confirm-title">'+
    '<img class="account-sip-logo" src="./assets/icons/sip-logo.png" width="56" height="56" alt="SIP">'+
    '<h1 id="account-confirm-title" tabindex="-1">ยืนยันบัญชีก่อนเข้า SIP</h1>'+
    '<div class="account-portrait"><span aria-hidden="true">'+escapeHtml(Array.from(name)[0])+'</span>'+
    (picture?'<img data-account-portrait src="'+escapeHtml(picture)+'" alt="รูปโปรไฟล์ LINE" width="96" height="96" referrerpolicy="no-referrer">':'')+'</div>'+
    '<p class="account-caption">เข้าใช้งานด้วยบัญชี LINE</p><p class="account-name">'+escapeHtml(name)+'</p>'+
    '<p class="account-description">ตรวจสอบบัญชี แล้วแตะเข้าสู่ระบบเพื่อเปิดหน้าทำงาน</p>'+
    (message?'<p class="notice notice-warning" role="alert">'+escapeHtml(message)+'</p>':'')+
    '<div class="account-actions"><button class="button button-primary login-submit" type="button" data-account-confirm>เข้าสู่ระบบ</button>'+
    '<button class="button" type="button" data-account-switch>ใช้บัญชี LINE อื่น</button></div>'+
    '<p class="account-footnote">หน้ายืนยันของ SIP · ยืนยันตัวตนผ่าน LINE แล้ว<br>การเปลี่ยนบัญชีอาจต้องกรอกอีเมลและรหัสผ่านบนหน้า LINE</p></section>';
}
