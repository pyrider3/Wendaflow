// Automated check (WENDAFLOW_SMOKE=<file>): reports whether the real page works in the real web view.
if (location.pathname.endsWith('index.html')) setTimeout(async () => {
  const proxy = window.__WENDAFLOW_PROXY__, report = { agent: navigator.userAgent, origin: location.origin };
  const get = async (path, options) => { try { const r = await fetch(proxy + path, options); return { status: r.status, body: await r.json() }; } catch (error) { return { error: String(error) }; } };
  report.health = await get('/health');
  report.canvases = await get('/canvases');
  report.cloud = await get('/cloud/session', { credentials: 'include' });
  report.agents = await get('/agents/detect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  report.buttons = document.querySelectorAll('#root button').length;
  const buttons = document.getElementById('window-buttons')?.getBoundingClientRect();
  report.window = { kind: document.documentElement.dataset.window, state: document.documentElement.dataset.windowState, buttons: !!buttons && buttons.width > 90 && buttons.right <= innerWidth };
  report.text = document.body.innerText.slice(0, 400);
  await window.__TAURI_INTERNALS__.invoke('smoke_report', { report: JSON.stringify(report, null, 2) });
}, 4000);
