import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { TextEncoder } from 'node:util';

const root = process.env.SIP_SOURCE_ROOT || path.resolve(import.meta.dirname, '..');
const plain = source => source.replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm, '')
  .replace(/\bexport\s+(?=(?:async\s+)?(?:class|function|const|let))/g, '');
function source(file) { return plain(fs.readFileSync(path.join(root, file), 'utf8')); }

function pkceHarness() {
  const events = [], storage = new Map();
  const location = { assigned: '', assign(url) { this.assigned = url; events.push('redirect'); } };
  const context = vm.createContext({crypto:webcrypto, Uint8Array, TextEncoder, btoa, URL, URLSearchParams, Date, location,
    withOAuthLock:action=>action(), saveOAuthAttempt:async attempt=>{events.push('saved');return attempt;},
    sessionStorage:{setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}});
  const {startPkceOAuth} = vm.runInContext(`(function(){${source('js/pkce-oauth.js')};return {startPkceOAuth};})()`, context);
  return {startPkceOAuth,events,storage,location};
}

test('LINE SSO confirmation keeps PKCE and disables auto-login', async () => {
  const h = pkceHarness();
  await h.startPkceOAuth({supabaseUrl:'https://example.supabase.co',provider:'custom:factory-pwa-line',
    redirectTo:'https://example.invalid/factory-pwa/',disableAutoLogin:true});
  const url = new URL(h.location.assigned);
  assert.equal(url.pathname, '/auth/v1/authorize');
  assert.equal(url.searchParams.get('provider'), 'custom:factory-pwa-line');
  assert.equal(url.searchParams.get('redirect_to'), 'https://example.invalid/factory-pwa/');
  assert.equal(url.searchParams.get('disable_auto_login'), 'true');
  assert.equal(url.searchParams.get('code_challenge_method'), 's256');
  assert.match(url.searchParams.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
  assert.match(h.storage.get('factory-pwa-p18-pkce-verifier'), /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(h.events, ['saved','redirect']);
});

test('PKCE helper does not opt out of auto-login unless requested', async () => {
  const h = pkceHarness();
  await h.startPkceOAuth({supabaseUrl:'https://example.supabase.co',provider:'custom:factory-pwa-line',
    redirectTo:'https://example.invalid/factory-pwa/'});
  assert.equal(new URL(h.location.assigned).searchParams.has('disable_auto_login'), false);
});

test('provider defaults to LINE account confirmation without changing the callback', async () => {
  let options;
  const context=vm.createContext({APP_MODE:'supabase-line',SUPABASE_URL:'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY:'public-test',SUPABASE_LINE_PROVIDER:'custom:factory-pwa-line',
    location:{origin:'https://example.invalid',pathname:'/factory-pwa/'},
    startPkceOAuth:async value=>{options=value;}});
  const {authProvider}=vm.runInContext(`(function(){${source('js/auth.js')};return {authProvider};})()`,context);
  await authProvider.login();
  assert.equal(options.disableAutoLogin,true);
  assert.equal(options.redirectTo,'https://example.invalid/factory-pwa/');
});

test('login screen offers one LINE confirmation action and no password form', () => {
  function render(mode) {
    const context=vm.createContext({APP_MODE:mode,escapeHtml:s=>s});
    return vm.runInContext(`(function(){${source('components/login-screen.js')};return renderLoginScreen;})()`,context)('');
  }
  const real=render('supabase-line');
  assert.match(real, /data-auth-login>ยืนยันบัญชี LINE/);
  assert.match(real, /ดำเนินการต่อในชื่อ/);
  assert.match(real, /หากไม่มีบัญชีให้เลือก LINE อาจให้ลงชื่อเข้าใช้ก่อน/);
  assert.doesNotMatch(real, /data-auth-manual|type="password"|type="email"/);
  assert.match(real, /data-auth-login/);
  assert.doesNotMatch(render('mock'), /ยืนยันบัญชี LINE/);
});
