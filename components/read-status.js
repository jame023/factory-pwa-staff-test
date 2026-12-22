// Read requests report status in their page without opening a blocking dialog.
export function createReadStatus(root, initial = {}, signal) {
  let closed = false;
  const element = document.createElement('section');
  element.className = 'notice';
  element.dataset.readStatus = '';
  element.setAttribute('aria-live', 'polite');
  function close() {
    closed = true;
    element.remove();
    signal?.removeEventListener('abort', close);
  }
  function update(value = {}) {
    if (closed || signal?.aborted) return;
    const options = typeof value === 'string' ? { message: value } : value;
    if (options.tone === 'success') { close(); return; }
    element.className = options.tone === 'error' ? 'notice notice-danger' : 'notice';
    element.setAttribute('role', options.tone === 'error' ? 'alert' : 'status');
    const text = document.createElement('p');
    text.textContent = options.message || options.title || '';
    element.replaceChildren(text);
    if (typeof options.retry === 'function') {
      const retry = document.createElement('button');
      retry.type = 'button'; retry.className = 'button button-small'; retry.textContent = 'ลองใหม่';
      retry.addEventListener('click', () => { if (!closed && !signal?.aborted) { close(); options.retry(); } });
      element.append(retry);
    }
    root.prepend(element);
  }
  signal?.addEventListener('abort', close, { once: true });
  if (signal?.aborted) close(); else update(initial);
  return { update, close, isOpen: () => !closed && element.isConnected };
}
