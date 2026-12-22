import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {JSDOM}=require(process.env.SIP_TEST_DOM||'jsdom');
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8').replace(/^import[^\n]+\n/gm,'').replace(/\bexport\s+(?=function|async function)/g,'');
const escapeHtml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
test('login prioritizes original LINE button, retains LIFF/registration/retry/switch and separates PIN',()=>{
 const ctx=vm.createContext({APP_MODE:'supabase-line',LINE_LIFF_ENABLED:true,LINE_LIFF_ID:'2012093356-demo',LINE_PWA_RETURN_ENABLED:true,escapeHtml});
 const render=vm.runInContext(`(()=>{${read('components/login-screen.js')};return renderLoginScreen;})()`,ctx);
 const dom=new JSDOM(render('Retry',{allowBrowserRetry:true,allowAccountSwitch:true}));const d=dom.window.document;
 assert.ok(d.querySelector('.login-actions button:first-child').hasAttribute('data-auth-login'));
 for(const key of ['liff','register','browser-retry','switch-account'])assert.equal(d.querySelectorAll('[data-auth-'+key+']').length,1);
 assert.equal(d.querySelector('.login-dashboard').getAttribute('href'),'./dashboard.html');assert.ok(d.querySelector('details.login-help'));
 assert.equal(d.querySelector('input'),null);dom.window.close();
});
test('both Dashboard links appear exactly once only in Admin management menu',()=>{
 for(const role of ['admin','executive','employee'])for(const hash of ['#/admin','#/admin/manage','#/executive/manage']){
  const root={innerHTML:''};const context=vm.createContext({location:{hash},normalizeRoute:x=>x.replace(/^#/,'') ,canAccessRoute:()=>role==='admin',iconMarkup:()=>'',routeIcon:()=>'',escapeHtml});
  const render=vm.runInContext(`(()=>{${read('pages/access/index.js')};return renderAdminHome;})()`,context);
  render(root,{role,employee_name:'Test'},[]);
  const dom=new JSDOM(root.innerHTML);const links=dom.window.document.querySelectorAll('a[href="./dashboard.html?manage=1"]');
  const expected=Number(role==='admin'&&hash==='#/admin/manage');assert.equal(links.length,expected,role+' '+hash);assert.equal(dom.window.document.querySelectorAll('a[href="./dashboard.html?account=1"]').length,expected,role+' '+hash);dom.window.close();
 }
});
