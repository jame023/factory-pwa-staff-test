import { isStatusModalOpen } from '../components/status-modal.js?v=1.3.441';
import { pageBusy } from './live-updates.js?v=1.3.441';

const changedControls = new Set();
const pageChecks = new Set();
let installed = false, revision = 0;

export function installAppUpdateTracking() {
  if (installed) return;
  installed = true;
  const changed = event => {
    const field = event.target;
    if (!field?.matches?.('input,select,textarea') || field.readOnly || field.disabled ||
        field.closest('[data-machine-filters],[data-item-filters],[data-manager-filters],[data-inbox-filter],[data-history-filters]')) return;
    changedControls.add(field); revision++;
  };
  document.addEventListener('input', changed, true);
  document.addEventListener('change', changed, true);
  document.addEventListener('reset', event => {
    queueMicrotask(() => {
      if (event.defaultPrevented) return;
      for (const field of changedControls) if (event.target.contains(field)) changedControls.delete(field);
      revision++;
    });
  }, true);
  document.addEventListener('click', event => {
    if (event.target?.closest?.('#page-root,dialog')) revision++;
  }, true);
}

// Covers page-owned memory such as staged calendar days, not just form values.
export function registerAppUpdateProtection(root, {hasPendingChanges, isBusy, signal} = {}) {
  if (signal?.aborted) return () => {};
  const check = {root, hasPendingChanges, isBusy};
  pageChecks.add(check); revision++;
  const stop = () => {if (pageChecks.delete(check)) revision++;};
  signal?.addEventListener('abort', stop, {once:true});
  return stop;
}

export function readAppUpdateState() {
  const root = document.getElementById('page-root');
  let busy = isStatusModalOpen() || Boolean(document.querySelector('.modal-backdrop,dialog[open]')) || Boolean(root && pageBusy(root));
  let dirty = false;
  for (const field of changedControls) {
    if (!field.isConnected) {changedControls.delete(field); continue;}
    dirty = true;
  }
  for (const check of pageChecks) {
    if (!check.root.isConnected) {pageChecks.delete(check); continue;}
    try {dirty ||= Boolean(check.hasPendingChanges?.()); busy ||= Boolean(check.isBusy?.());}
    catch {dirty = true; busy = true;}
  }
  return {dirty, busy, revision};
}
