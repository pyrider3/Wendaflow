// Runs before every page: fills in what a browser gives the web version and a bare web view does not.
(() => {
  // In a Chrome window (Linux) the backend does what the desktop program does elsewhere.
  const chrome = window.__WENDAFLOW_BROWSER__;
  const invoke = chrome
    ? async (name, body = {}) => (await (await fetch(`/desktop/${name}`, { method: 'POST', body: JSON.stringify(body) })).json()).value
    : (...args) => window.__TAURI_INTERNALS__.invoke(...args);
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
    if (anchor.hasAttribute('download')) { if (chrome) return false; void save(anchor); return true; }
    if (/^(https?|mailto):/i.test(anchor.href) && new URL(anchor.href).origin !== location.origin) { void invoke('open_external', { url: anchor.href }); return true; }
    return false;
  };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.isConnected || !take(this)) click.call(this); };
  window.addEventListener('click', (event) => { if (!event.defaultPrevented && take(event.target?.closest?.('a[href]'))) event.preventDefault(); });

  // Reports that the page is up. Outside tiling window managers the browser keeps its own title bar.
  if (chrome) void invoke('window_state');
  if (chrome && !chrome.frameless) return;

  // No system title bar: the app's top bar moves the window, and Windows and Linux get their own buttons.
  // src/components/desktop-window.css makes room for them. On Windows this script runs before <html> exists,
  // so the page's elements are only looked up when needed.
  const mac = /Mac/.test(navigator.platform);
  const act = (action) => { if (!chrome || action !== 'drag') void invoke('window_action', { action }); };
  const BAND = 60;
  const CLICKABLE = 'a,button,input,select,textarea,label,summary,[contenteditable]:not([contenteditable="false"]),[tabindex]:not([tabindex="-1"]),[draggable="true"],[role="button"],[role="menuitem"],[role="tab"],[role="switch"],[role="option"],.node,.group-frame';
  const inBand = (event) => event.button === 0 && event.isPrimary !== false && event.clientY < BAND && event.target instanceof Element && !event.target.closest(CLICKABLE);
  // The top of the canvas and the top bar always move the window. Elsewhere (a dialog's backdrop, say) a plain
  // click keeps its meaning and only a real drag moves it.
  const isBar = (target) => !chrome && (target === document.documentElement || target === document.body || target.closest('.topbar, .cm-topbar, .cm-sidebar-top') || target.closest('.canvas'));
  // A double click there must not select nearby text.
  window.addEventListener('mousedown', (event) => { if (inBand(event) && isBar(event.target)) event.preventDefault(); }, true);
  let pressed = null;
  window.addEventListener('pointerdown', (event) => {
    pressed = null;
    if (!inBand(event)) return;
    pressed = { x: event.clientX, y: event.clientY };
    if (isBar(event.target)) event.stopImmediatePropagation();
  }, true);
  window.addEventListener('pointermove', (event) => {
    if (!pressed || !(event.buttons & 1)) { pressed = null; return; }
    if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < 4) return;
    pressed = null; act('drag');
  }, true);
  window.addEventListener('pointerup', () => { pressed = null; }, true);
  window.addEventListener('dblclick', (event) => {
    if (!inBand(event) || !isBar(event.target)) return;
    event.stopImmediatePropagation(); act('zoom');
  }, true);

  const refresh = async () => { document.documentElement.dataset.windowState = await invoke('window_state'); };
  let resized = 0;
  window.addEventListener('resize', () => { clearTimeout(resized); resized = setTimeout(refresh, 80); });
  const dress = () => {
    document.documentElement.dataset.window = mac ? 'mac' : 'frameless';
    void refresh();
    if (mac) return;
    const zh = /^zh/i.test(navigator.language), host = document.createElement('div'), shadow = host.attachShadow({ mode: 'closed' });
    host.id = 'window-buttons';
    host.style.cssText = 'position:fixed;top:0;right:0;z-index:2147483000;color:var(--sx-text,var(--ink,#26302b))';
    shadow.innerHTML = `<style>
      div { display: flex; gap: 2px; padding: 17px 14px 0 0; }
      button { all: unset; box-sizing: border-box; display: grid; place-items: center; width: 34px; height: 32px; border-radius: 10px; opacity: .72; transition: background-color .14s, opacity .14s; }
      button:hover { background: color-mix(in srgb, currentColor 11%, transparent); opacity: 1; }
      button:active { background: color-mix(in srgb, currentColor 18%, transparent); }
      button[data-action="close"]:hover { background: #d9473f; color: #fff; }
      button:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
      svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.3; stroke-linecap: round; stroke-linejoin: round; }
    </style><div>
      <button data-action="minimize" title="${zh ? '最小化' : 'Minimize'}" aria-label="${zh ? '最小化' : 'Minimize'}"><svg viewBox="0 0 12 12"><path d="M1.5 6h9"/></svg></button>
      <button data-action="zoom" title="${zh ? '最大化或还原' : 'Maximize or restore'}" aria-label="${zh ? '最大化或还原' : 'Maximize or restore'}"><svg viewBox="0 0 12 12"><rect x="1.8" y="1.8" width="8.4" height="8.4" rx="2"/></svg></button>
      <button data-action="close" title="${zh ? '关闭' : 'Close'}" aria-label="${zh ? '关闭' : 'Close'}"><svg viewBox="0 0 12 12"><path d="m2 2 8 8M10 2l-8 8"/></svg></button>
    </div>`;
    for (const button of shadow.querySelectorAll('button')) button.addEventListener('click', () => act(button.dataset.action));
    // Linux draws no shadow around a bare window, so a hairline marks its edge.
    const edge = document.createElement('div');
    edge.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;border:1px solid color-mix(in srgb,var(--sx-text,#26302b) 20%,transparent)';
    const parts = /Linux/.test(navigator.platform) && !chrome ? [edge, host] : [host];
    // Theme colours exist inside the app's own element, so the buttons live there, and on the bare page until
    // it is drawn or if it ever goes away.
    const place = () => {
      const home = document.querySelector('.app-shell') || document.body;
      if (host.parentNode !== home) home.append(...parts);
    };
    place();
    const app = document.getElementById('root');
    if (app) new MutationObserver(place).observe(app, { childList: true });
  };
  if (document.body) dress(); else document.addEventListener('DOMContentLoaded', dress);

  // The window asks before closing, as a browser tab does when work is unsaved.
  window.__WENDAFLOW_CLOSING__ = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    if (!event.defaultPrevented) window.dispatchEvent(new Event('pagehide'));
    void invoke('close_answer', { unsaved: event.defaultPrevented });
  };
})();
