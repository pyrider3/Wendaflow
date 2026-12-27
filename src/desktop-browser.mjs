// The Linux desktop app shows its window with the Chrome-family browser already installed, when there is one:
// it is far smoother than the system web view. This serves the page, starts the browser as a separate app window
// with its own profile, and controls that window over a private pipe.
import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BROWSER_HOST } from './desktop-guard.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
// Tells the desktop program that the browser did not work out, so that it uses the system web view.
export const BROWSER_FAILED = 77;

// Tiling window managers draw no title bar, so the page shows the window buttons. Elsewhere the browser's own slim
// title bar stays, because a page cannot move its window.
export const drawsNoTitleBar = (env) => /niri|sway|hyprland|river|i3|dwl|qtile/i.test(env.XDG_CURRENT_DESKTOP || '') || !!(env.NIRI_SOCKET || env.SWAYSOCK || env.HYPRLAND_INSTANCE_SIGNATURE);

export function browserArguments({ profile, url, scale = '' }) {
  return [`--app=${url}`, `--user-data-dir=${profile}`, '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check',
    '--ozone-platform-hint=auto', '--enable-wayland-ime', '--wayland-text-input-version=3', '--window-size=1440,920',
    '--disable-sync', '--disable-extensions', '--disable-background-mode', '--password-store=basic', '--disable-features=Translate,MediaRouter',
    ...(scale ? [`--force-device-scale-factor=${scale}`] : [])];
}

// Runs once in the new window, before the app: brings over what the system web view had stored.
const IMPORT_PAGE = `<!doctype html><meta charset="utf-8"><title>Wendaflow</title><script>(async () => {
  const data = await (await fetch('/desktop/import')).json();
  if (!localStorage.length) for (const [key, value] of Object.entries(data.settings || {})) localStorage.setItem(key, value);
  for (const base of data.databases || []) await new Promise((resolve, reject) => {
    const open = indexedDB.open(base.name, base.version);
    open.onupgradeneeded = () => { for (const store of base.stores) if (!open.result.objectStoreNames.contains(store.name)) open.result.createObjectStore(store.name, store.keyPath === null ? {} : { keyPath: store.keyPath }); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const names = base.stores.map((store) => store.name);
      if (!names.length) { open.result.close(); resolve(); return; }
      const change = open.result.transaction(names, 'readwrite');
      for (const store of base.stores) for (const [key, value] of store.rows) { const target = change.objectStore(store.name); store.keyPath === null ? target.put(value, key) : target.put(value); }
      change.oncomplete = () => { open.result.close(); resolve(); }; change.onerror = () => reject(change.error);
    };
  });
  await fetch('/desktop/imported', { method: 'POST', body: '{}' });
  location.replace('/');
})().catch(async (error) => { await fetch('/desktop/import_failed', { method: 'POST', body: JSON.stringify({ error: String(error) }) }); location.replace('/'); });</script>`;

export function desktopBrowser({ command, dir, ui, script, port, openExternal, onClosed, env = process.env }) {
  const url = `http://${BROWSER_HOST}:${port}/`, pending = path.join(dir, 'import.json'), frameless = drawsNoTitleBar(env);
  let child = null, pageReady = false, buffer = '', sequence = 0, session = '', target = '';
  const waiting = new Map();

  const send = (method, params = {}, sessionId = '') => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => { waiting.delete(id); reject(new Error(`${method}: no answer`)); }, 5000);
    waiting.set(id, { resolve, reject, timer });
    child.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });
  const receive = (chunk) => {
    buffer += chunk;
    for (let end = buffer.indexOf('\0'); end >= 0; end = buffer.indexOf('\0')) {
      const message = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
      const entry = waiting.get(message.id);
      if (!entry) continue;
      waiting.delete(message.id); clearTimeout(entry.timer);
      if (message.error) entry.reject(new Error(message.error.message)); else entry.resolve(message.result);
    }
  };
  async function attach() {
    if (session) return;
    const { targetInfos } = await send('Target.getTargets');
    target = targetInfos.find((item) => item.type === 'page' && item.url.startsWith(url))?.targetId || '';
    if (!target) throw new Error('The window is not open');
    session = (await send('Target.attachToTarget', { targetId: target, flatten: true })).sessionId;
  }
  const bounds = async () => { await attach(); return send('Browser.getWindowForTarget', { targetId: target }); };
  const setState = async (windowState) => {
    const { windowId, bounds: now } = await bounds();
    // The browser only changes between special states by way of the normal one.
    if (windowState !== 'normal' && now.windowState !== 'normal') await send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
    await send('Browser.setWindowBounds', { windowId, bounds: { windowState } });
  };

  const actions = {
    async window_action({ action }) {
      if (action === 'minimize') await setState('minimized');
      if (action === 'zoom') await setState((await bounds()).bounds.windowState === 'normal' ? 'maximized' : 'normal');
      // As the window's own close button does: the page may still ask about unsaved canvases.
      if (action === 'close') { await attach(); await send('Page.close', {}, session); }
      return null;
    },
    async window_state() { pageReady = true; return (await bounds()).bounds.windowState || 'normal'; },
    async open_external({ url: address }) {
      if (!/^(https?|mailto):/i.test(String(address))) throw new Error('Only web and mail links can be opened');
      openExternal(String(address)); return null;
    },
    async imported() { await rm(pending, { force: true }); return null; },
    // Kept under another name: nothing is lost, and the next start does not fail again.
    async import_failed({ error }) { console.error('Import from the system web view failed:', error); await rename(pending, `${pending}.failed`).catch(() => {}); return null; },
  };

  async function handle(req, res, readJson, reply) {
    const { pathname } = new URL(req.url, url);
    if (pathname.startsWith('/desktop/')) {
      const name = pathname.slice('/desktop/'.length);
      if (req.method === 'GET' && name === 'status') { reply(res, 200, { page: pageReady }); return true; }
      if (req.method === 'GET' && name === 'import') { reply(res, 200, JSON.parse(await readFile(pending, 'utf8'))); return true; }
      if (req.method !== 'POST' || !Object.hasOwn(actions, name)) { reply(res, 404, { error: 'Not found' }); return true; }
      try { reply(res, 200, { value: await actions[name](await readJson(req)) }); } catch (error) { reply(res, 400, { error: error.message }); }
      return true;
    }
    if (req.method !== 'GET' || req.headers.host !== `${BROWSER_HOST}:${port}`) return false;
    let file;
    try { file = path.join(ui, path.normalize(decodeURIComponent(pathname === '/' ? '/index.html' : pathname))); } catch { return false; }
    if (!file.startsWith(ui + path.sep) || !TYPES[path.extname(file)]) return false;
    let body;
    try { body = await readFile(file); } catch { return false; }
    const page = pathname === '/' || pathname === '/index.html';
    if (page) {
      if (await readFile(pending).then(() => true, () => false)) body = IMPORT_PAGE;
      else body = String(body).replace('<head>', () => `<head><script>window.__WENDAFLOW_PROXY__ = ${JSON.stringify(url.slice(0, -1))}; window.__WENDAFLOW_BROWSER__ = ${JSON.stringify({ frameless })};\n${script}</script>`);
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': pathname.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "frame-ancestors 'none'" });
    res.end(body);
    return true;
  }

  async function open() {
    const profile = path.join(dir, 'profile'), preferences = path.join(profile, 'Default', 'Preferences');
    await mkdir(path.dirname(preferences), { recursive: true, mode: 0o700 });
    // The browser fills in the rest of this file by itself. It is only touched while the browser is closed.
    let settings = {};
    try { settings = JSON.parse(await readFile(preferences, 'utf8')); } catch {}
    settings.browser = { ...settings.browser, custom_chrome_frame: !frameless };
    settings.translate = { ...settings.translate, enabled: false };
    settings.credentials_enable_service = false;
    await writeFile(preferences, JSON.stringify(settings), { mode: 0o600 });
    const started = Date.now();
    child = spawn(command, browserArguments({ profile, url, scale: env.WENDAFLOW_BROWSER_SCALE }), { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], env });
    child.stdio[3].on('error', () => {});
    child.stdio[4].setEncoding('utf8').on('data', receive).on('error', () => {});
    let ended = false;
    const end = (failed) => { if (ended) return; ended = true; onClosed(failed && !pageReady ? BROWSER_FAILED : 0); };
    child.on('error', () => end(true));
    child.on('close', () => end(Date.now() - started < 60_000));
  }

  return { handle, open, focus: () => setState('normal').then(() => send('Target.activateTarget', { targetId: target })).catch(() => {}), close: () => { try { child?.kill('SIGTERM'); } catch {} } };
}
