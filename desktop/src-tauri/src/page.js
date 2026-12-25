// Runs before every page: fills in what a browser gives the web version and a bare web view does not.
(() => {
  const invoke = (...args) => window.__TAURI_INTERNALS__.invoke(...args);
  // The files ship inside the program, so an offline cache would only serve stale ones after an update.
  try { delete Navigator.prototype.serviceWorker; } catch {}

  // Links open in the user's browser.
  const nativeOpen = window.open.bind(window);
  window.open = (url, ...rest) => {
    if (/^(https?|mailto):/i.test(String(url || ''))) { void invoke('open_external', { url: String(url) }); return null; }
    return nativeOpen(url, ...rest);
  };

  // Downloads go through a save dialog. Pages often revoke a blob address right after the click,
  // so remember what each address stood for.
  const blobs = new Map();
  const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (object) => { const url = create(object); if (object instanceof Blob) blobs.set(url, object); return url; };
  URL.revokeObjectURL = (url) => { revoke(url); setTimeout(() => blobs.delete(url), 0); };
  const save = async (anchor) => {
    const { href, download } = anchor;
    try {
      const blob = blobs.get(href) || await (await fetch(href)).blob();
      await invoke('save_file', new Uint8Array(await blob.arrayBuffer()), { headers: { 'x-name': encodeURIComponent(download || 'wendaflow') } });
    } catch (error) { alert(String(error?.message || error)); }
  };
  const take = (anchor) => {
    if (!anchor?.href) return false;
    if (anchor.hasAttribute('download')) { void save(anchor); return true; }
    if (/^(https?|mailto):/i.test(anchor.href) && new URL(anchor.href).origin !== location.origin) { void invoke('open_external', { url: anchor.href }); return true; }
    return false;
  };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.isConnected || !take(this)) click.call(this); };
  window.addEventListener('click', (event) => { if (!event.defaultPrevented && take(event.target?.closest?.('a[href]'))) event.preventDefault(); });

  // The window asks before closing, as a browser tab does when work is unsaved.
  window.__WENDAFLOW_CLOSING__ = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    if (!event.defaultPrevented) window.dispatchEvent(new Event('pagehide'));
    void invoke('close_answer', { unsaved: event.defaultPrevented });
  };
})();
