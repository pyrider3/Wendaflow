// The desktop app's backend answers only the app's own window. Without this, any website open in the
// user's browser could reach 127.0.0.1 and start an action on this computer.
// Tauri serves the window from tauri://localhost (macOS, Linux) or http(s)://tauri.localhost (Windows).
const APP_ORIGINS = new Set(['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost']);

// With a Chrome window (Linux, see desktop-browser.mjs) this backend serves the page itself. The name keeps its
// storage and its window apart from other local pages; browsers resolve *.localhost to this computer only.
export const BROWSER_HOST = 'wendaflow.localhost';
const browserOrigin = () => (process.env.WENDAFLOW_BROWSER ? `http://${BROWSER_HOST}:${process.env.WONDERFUL_PORT}` : null);

export function isDesktopOrigin(origin) { return APP_ORIGINS.has(String(origin || '')) || (!!origin && origin === browserOrigin()); }

export function desktopRequestAllowed(req, port) {
  // A foreign Host means a website pointed its own domain name at this computer.
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`, ...(process.env.WENDAFLOW_BROWSER ? [`${BROWSER_HOST}:${port}`] : [])];
  if (!hosts.includes(String(req.headers.host || ''))) return false;
  if (req.headers.origin) return isDesktopOrigin(req.headers.origin);
  // Another site's page may load ours without naming itself, for example as an image or a script.
  if (process.env.WENDAFLOW_BROWSER && ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) return false;
  // No Origin: local programs. The agent API checks its own token; anything else may only read.
  return req.method === 'GET' || String(req.url).startsWith('/agent-api/v1/');
}
