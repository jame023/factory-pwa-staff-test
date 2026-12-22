import {loadLiffSdk} from './liff-login.js?v=1.3.451';
import {LINE_LIFF_ID} from './config.js?v=1.3.451';
import {sendLoginTransfer} from './login-transfer.js?v=1.3.451';
const root=document.getElementById('page-root');
document.getElementById('header-root')?.replaceChildren();
document.getElementById('nav-root')?.replaceChildren();
document.getElementById('page-loading')?.setAttribute('hidden','');
root.replaceChildren();
const panel=document.createElement('section');panel.className='card';
const title=document.createElement('h1');title.textContent='ยืนยันบัญชีเพื่อกลับเข้าแอป SIP';
const message=document.createElement('p');message.textContent='กำลังเชื่อมต่อ LINE…';
message.setAttribute('role','status');message.setAttribute('aria-live','polite');
panel.append(title,message);root.append(panel);
try {
  const sdk=await loadLiffSdk();await sdk.init({liffId:LINE_LIFF_ID});
  // LINE restores additional URL parameters during init; do not read them earlier.
  const params=new URLSearchParams(location.search),id=params.get('sip_transfer'),writer=params.get('sip_writer');
  if(!/^[0-9a-f-]{36}$/.test(id||'')||! /^[0-9a-f]{64}$/.test(writer||''))throw new Error('ให้เปิดไอคอนแอป SIP แล้วกดเข้าสู่ระบบ เพื่อส่งผลกลับแอปที่คุณใช้อยู่');
  if(!sdk.isLoggedIn()){
    if(sdk.isInClient())throw new Error('LINE ยังยืนยันบัญชีไม่สำเร็จ กรุณาเริ่มใหม่จาก SIP');
    const redirect=new URL('https://jame023.github.io/factory-pwa-staff-test/index.html?sip_liff=1');
    redirect.searchParams.set('sip_transfer',id);redirect.searchParams.set('sip_writer',writer);
    sdk.login({redirectUri:redirect.href});
  } else {
    const profile=await sdk.getProfile();
    const account=document.createElement('div');account.className='line-confirmation-profile';account.setAttribute('data-line-profile','');
    const picture=document.createElement('img');picture.width=72;picture.height=72;picture.alt='รูปบัญชี LINE';picture.referrerPolicy='no-referrer';
    const fallback='./assets/icons/sip-logo.png';let pictureUrl=fallback;
    try{
      const url=new URL(profile.pictureUrl);
      if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
        (url.hostname==='line-scdn.net'||url.hostname.endsWith('.line-scdn.net')))pictureUrl=url.href;
    }catch{}
    picture.src=pictureUrl;picture.onerror=()=>{picture.onerror=null;picture.src=fallback;};
    const name=document.createElement('strong');name.textContent=profile.displayName||'บัญชีปัจจุบัน';
    account.append(picture,name);panel.insertBefore(account,message);
    message.textContent='บัญชี LINE: '+(profile.displayName||'บัญชีปัจจุบัน')+' — ยืนยันเฉพาะเมื่อคุณกดเริ่มจากไอคอน SIP ด้วยตัวเองบนเครื่องนี้ ห้ามยืนยันลิงก์ที่ผู้อื่นส่งมา';
    const confirm=document.createElement('button');confirm.className='button button-primary';confirm.textContent='ยืนยันและส่งผลกลับแอป SIP';
    panel.append(confirm);
    confirm.onclick=async()=>{
      confirm.disabled=true;message.textContent='กำลังส่งผลยืนยันกลับ SIP…';
      try{
        let token=sdk.getIDToken();
        try{await sendLoginTransfer(id,writer,token);}finally{token=null;}
        history.replaceState(null,'',location.pathname+'?sip_liff=1');
        confirm.remove();message.textContent='ส่งผลยืนยันแล้ว ให้แตะไอคอนแอป SIP เดิม แอปจะรับผลและตรวจสิทธิ์เพื่อเปิดหน้าทำงาน หากเกิน 5 นาทีหลังเริ่มเข้าสู่ระบบ ให้เริ่มใหม่จาก SIP';
        if(sdk.isInClient()){
          const close=document.createElement('button');close.className='button';close.textContent='ปิดหน้ายืนยัน';close.onclick=()=>sdk.closeWindow();panel.append(close);
        }
      }catch{message.textContent='ส่งผลไม่สำเร็จหรือคำขอหมดเวลา กรุณากลับไปเริ่มใหม่ที่แอป SIP';confirm.remove();}
    };
  }
}catch(error){message.textContent=error.message||'ยืนยันไม่สำเร็จ กรุณาเปิดแอป SIP แล้วลองใหม่';}
