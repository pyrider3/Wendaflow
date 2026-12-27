import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { browserArguments, desktopBrowser, drawsNoTitleBar } from '../desktop-browser.mjs';
import { desktopRequestAllowed, isDesktopOrigin } from '../desktop-guard.mjs';

async function setup(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'wf-browser-'));
  t.after(() => import('node:fs/promises').then((fs) => fs.rm(root, { recursive: true, force: true })));
  await mkdir(path.join(root, 'ui')); await mkdir(path.join(root, 'dir'));
  await writeFile(path.join(root, 'ui', 'index.html'), '<html><head><title>x</title></head></html>'); await writeFile(path.join(root, 'secret.html'), 'secret');
  const opened = [];
  const window = desktopBrowser({ command: 'none', dir: path.join(root, 'dir'), ui: path.join(root, 'ui'), script: "/* $& page */", port: 43180, openExternal: (url) => opened.push(url), onClosed() {}, env: { NIRI_SOCKET: 'x' } });
  const ask = async (method, url, body = {}, host = 'wendaflow.localhost:43180') => {
    const answer = { handled: false };
    const res = { writeHead: (status, headers) => Object.assign(answer, { status, headers }), end: (text) => { answer.body = String(text); } };
    answer.handled = await window.handle({ method, url, headers: { host } }, res, async () => body, (_, status, json) => Object.assign(answer, { status, body: JSON.stringify(json) }));
    return answer;
  };
  return { root, opened, ask };
}

test('serves the page with the window script, and nothing outside its folder', async (t) => {
  const { ask } = await setup(t);
  const page = await ask('GET', '/');
  assert.equal(page.status, 200);
  assert.match(page.body, /__WENDAFLOW_PROXY__ = "http:\/\/wendaflow\.localhost:43180"/);
  assert.match(page.body, /"frameless":true/); assert.match(page.body, /\/\* \$& page \*\//);
  assert.match(page.headers['Content-Security-Policy'], /frame-ancestors 'none'/);
  for (const url of ['/%2e%2e/secret.html', '/..%2fsecret.html', '/missing.js', '/canvases']) assert.equal((await ask('GET', url)).handled, false, url);
  assert.equal((await ask('GET', '/', {}, '127.0.0.1:43180')).handled, false);
});

test('stored data is brought over once, before the app starts', async (t) => {
  const { root, ask } = await setup(t);
  await writeFile(path.join(root, 'dir', 'import.json'), '{"settings":{"a":"1"},"databases":[]}');
  assert.match((await ask('GET', '/')).body, /desktop\/import/);
  assert.match((await ask('GET', '/desktop/import')).body, /"a":"1"/);
  await ask('POST', '/desktop/imported');
  assert.doesNotMatch((await ask('GET', '/')).body, /desktop\/import/);
});

test('only web and mail links leave the window', async (t) => {
  const { ask, opened } = await setup(t);
  assert.equal((await ask('POST', '/desktop/open_external', { url: 'https://example.com' })).status, 200);
  assert.equal((await ask('POST', '/desktop/open_external', { url: 'file:///etc/passwd' })).status, 400);
  assert.equal((await ask('POST', '/desktop/toString')).status, 404);
  assert.deepEqual(opened, ['https://example.com']);
});

test('title bar and browser options', () => {
  assert.equal(drawsNoTitleBar({ XDG_CURRENT_DESKTOP: 'niri' }), true);
  assert.equal(drawsNoTitleBar({ XDG_CURRENT_DESKTOP: 'GNOME' }), false);
  const list = browserArguments({ profile: '/p', url: 'http://wendaflow.localhost:1/' });
  assert.ok(list.includes('--user-data-dir=/p') && list.includes('--remote-debugging-pipe') && !list.some((item) => item.includes('debugging-port')));
});

test('the page the browser shows is the only web page allowed in', () => {
  process.env.WENDAFLOW_BROWSER = '/b'; process.env.WONDERFUL_PORT = '43180';
  try {
    const request = (method, headers) => ({ method, url: '/agent/start', headers: { host: 'wendaflow.localhost:43180', ...headers } });
    assert.equal(isDesktopOrigin('http://wendaflow.localhost:43180'), true);
    assert.equal(desktopRequestAllowed(request('POST', { origin: 'http://wendaflow.localhost:43180' }), 43180), true);
    for (const origin of ['http://wendaflow.localhost:5173', 'http://127.0.0.1:43180', 'http://evil.localhost:43180', 'https://evil.example', 'null']) assert.equal(desktopRequestAllowed(request('POST', { origin }), 43180), false, origin);
    assert.equal(desktopRequestAllowed(request('GET', { 'sec-fetch-site': 'cross-site' }), 43180), false);
    assert.equal(desktopRequestAllowed(request('GET', { 'sec-fetch-site': 'same-origin' }), 43180), true);
  } finally { delete process.env.WENDAFLOW_BROWSER; delete process.env.WONDERFUL_PORT; }
  assert.equal(isDesktopOrigin('http://wendaflow.localhost:43180'), false);
});
