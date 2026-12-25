// The desktop app's backend answers only the app's own window. Without this, any website open in the
// user's browser could reach 127.0.0.1 and start an action on this computer.
// Tauri serves the window from tauri://localhost (macOS, Linux) or http(s)://tauri.localhost (Windows).
const APP_ORIGINS = new Set(['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost']);

export function isDesktopOrigin(origin) { return APP_ORIGINS.has(String(origin || '')); }

export function desktopRequestAllowed(req, port) {
  // A foreign Host means a website pointed its own domain name at this computer.
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(String(req.headers.host || ''))) return false;
  if (req.headers.origin) return isDesktopOrigin(req.headers.origin);
  // No Origin: local programs. The agent API checks its own token; anything else may only read.
  return req.method === 'GET' || String(req.url).startsWith('/agent-api/v1/');
}
