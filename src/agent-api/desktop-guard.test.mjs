import test from 'node:test';
import assert from 'node:assert/strict';
import { desktopRequestAllowed, isDesktopOrigin } from '../desktop-guard.mjs';

const request = (method, url, headers = {}) => ({ method, url, headers: { host: '127.0.0.1:4318', ...headers } });

test('the desktop backend answers its own window only', () => {
  for (const origin of ['tauri://localhost', 'http://tauri.localhost']) assert.equal(desktopRequestAllowed(request('POST', '/agent/start', { origin }), 4318), true);
  for (const origin of ['https://evil.example', 'null', 'http://localhost:5173', 'https://tauri.localhost.evil.example']) {
    assert.equal(desktopRequestAllowed(request('POST', '/agent/start', { origin }), 4318), false);
    assert.equal(isDesktopOrigin(origin), false);
  }
});

test('requests without an origin may read or use the token-protected agent API', () => {
  assert.equal(desktopRequestAllowed(request('GET', '/health'), 4318), true);
  assert.equal(desktopRequestAllowed(request('POST', '/agent-api/v1/status'), 4318), true);
  assert.equal(desktopRequestAllowed(request('POST', '/agent/start'), 4318), false);
});

test('a foreign host name is refused (DNS rebinding)', () => {
  assert.equal(desktopRequestAllowed(request('GET', '/canvases', { host: 'evil.example:4318' }), 4318), false);
});
