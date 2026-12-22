// A UI preference bound to a verified Auth session, never a credential or permission.
const PREFIX = 'factory-pwa-account-confirmed-v1:';
function storageKey() {
  const path = typeof location === 'undefined' ? '/' : location.pathname;
  return PREFIX + path.replace(/\/index\.html$/, '/');
}
export function accountConfirmationIdentity(value) {
  if (value?.provider !== 'supabase-line' || value.authenticated !== true || value.active !== true ||
      !Number.isFinite(Date.parse(value.session_expiry)) || Date.parse(value.session_expiry) <= Date.now()) return null;
  const values = [value.lineAccount?.id, value.employee_id, value.session_id];
  if (!values.every(item => typeof item === 'string' && item.length > 0)) return null;
  return JSON.stringify(values);
}
export function hasAccountConfirmation(value) {
  const identity = accountConfirmationIdentity(value);
  if (!identity) return false;
  try {
    return localStorage.getItem('factory-pwa-session-signed-out') !== '1' && localStorage.getItem(storageKey()) === identity;
  } catch { return false; }
}
export function rememberAccountConfirmation(value) {
  const identity = accountConfirmationIdentity(value);
  if (!identity) return;
  try {
    if (localStorage.getItem('factory-pwa-session-signed-out') !== '1') localStorage.setItem(storageKey(), identity);
  } catch { /* The current document may still remember it when storage is unavailable. */ }
}
export function clearAccountConfirmation() {
  try { localStorage.removeItem(storageKey()); } catch {}
}
