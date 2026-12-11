import { APP_MODE } from '../../js/config.js?v=1.3.449';
import { readMyProfile } from '../../adapters/package10.js?v=1.3.449';
import { renderProfile } from '../attendance/index.js?v=1.3.449';

export async function render(root, { user, signal, onDataChange, showToast = () => {} }) {
  const expectedId = user?.employee_id || user?.id;
  let version = 0;
  let requestController;
  root.innerHTML = '<div class="page-heading"><div><h1>ข้อมูลของฉัน</h1><p>ข้อมูลส่วนตัวและบัญชีของฉัน</p></div><button class="button button-small" type="button" data-refresh-profile>รีเฟรช</button></div><div data-profile-status role="status" aria-live="polite"></div><div data-profile-content></div>';
  const refresh = root.querySelector('[data-refresh-profile]');
  const status = root.querySelector('[data-profile-status]');
  const content = root.querySelector('[data-profile-content]');
  signal?.addEventListener('abort', () => { version++; requestController?.abort(); }, { once: true });
  async function load() {
    if (signal?.aborted) return;
    const current = ++version;
    requestController?.abort();
    const controller = new AbortController();
    requestController = controller;
    refresh.disabled = true;
    content.replaceChildren();
    status.textContent = 'กำลังโหลดข้อมูลของฉัน';
    try {
      const profile = await readMyProfile({ signal: controller.signal });
      if (signal?.aborted || controller.signal.aborted || current !== version) return;
      const real = APP_MODE === 'supabase-line' || APP_MODE === 'production';
      if (!expectedId || profile.id !== expectedId || (real && profile.source?.kind !== 'real') || !Array.isArray(profile.groups))
        throw Object.assign(new Error('ไม่มีสิทธิ์ดูข้อมูลบัญชีนี้'), { code: 'PERMISSION_DENIED' });
      content.innerHTML = renderProfile(profile);
      status.textContent = '';
    } catch (error) {
      if (signal?.aborted || controller.signal.aborted || current !== version || error?.name === 'AbortError') return;
      const message = error?.code === 'SESSION_EXPIRED' ? 'Session หมดอายุ กรุณาเข้าสู่ระบบ LINE อีกครั้ง' :
        error?.code === 'PERMISSION_DENIED' ? 'ไม่มีสิทธิ์ดูข้อมูลบัญชีนี้' : 'ไม่สามารถโหลดข้อมูลได้ กรุณากดรีเฟรชเพื่อลองใหม่';
      status.textContent = message;
      showToast(message, 'error');
    } finally {
      if (!signal?.aborted && current === version) refresh.disabled = false;
    }
  }
  refresh.addEventListener('click', () => void load());
  onDataChange?.(load);
  await load();
}
