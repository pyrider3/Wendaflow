import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, existsSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { cloudApi } from './http.mjs';
import { cloudRelay, isLocalOrigin, sessionFromSetCookie } from './relay.mjs';

const listen = (handler) => new Promise((resolve) => { const server = http.createServer(handler); server.listen(0, '127.0.0.1', () => resolve(server)); });
const urlOf = (server) => `http://127.0.0.1:${server.address().port}`;

test('only pages on this machine may use the relay', () => {
  for (const origin of [undefined, 'null', 'http://127.0.0.1:5173', 'http://localhost:4318', 'http://[::1]:5173']) assert.equal(isLocalOrigin(origin), true, origin);
  for (const origin of ['https://evil.test', 'http://127.0.0.1.evil.test', 'http://192.168.1.5:5173', 'file:///x']) assert.equal(isLocalOrigin(origin), false, origin);
});

test('the session cookie is picked out of Set-Cookie and clearing is recognised', () => {
  assert.equal(sessionFromSetCookie(['__Host-wendaflow_session=abc; HttpOnly; Secure; Path=/']), '__Host-wendaflow_session=abc');
  assert.equal(sessionFromSetCookie(['__Host-wendaflow_session=; Max-Age=0; Path=/']), null);
  assert.equal(sessionFromSetCookie(['other=1']), undefined);
});

test('the relay signs in, keeps the session privately, and signs out', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'wf-relay-'));
  let cloud;
  const remote = await listen(async (req, res) => { if (!(await cloud.handle(req, res))) { res.writeHead(404); res.end(); } });
  cloud = cloudApi({ root: path.join(dir, 'cloud'), origin: urlOf(remote), secure: false });
  const sessionFile = path.join(dir, 'local', 'cloud-session.json');
  const relay = cloudRelay({ remote: urlOf(remote), sessionFile });
  const local = await listen(async (req, res) => { if (!(await relay.handle(req, res))) { res.writeHead(404); res.end(); } });
  const page = 'http://127.0.0.1:5173';
  const call = (p, body, extra = {}) => fetch(`${urlOf(local)}/cloud/${p}`, { method: body ? 'POST' : 'GET', headers: { origin: page, ...(body ? { 'content-type': 'application/json' } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
  try {
    const registered = await call('register', { username: 'relay_user', password: 'correct horse battery' });
    assert.equal(registered.status, 200);
    assert.equal(registered.headers.get('access-control-allow-origin'), page);
    const { user } = await registered.json();
    assert.ok(existsSync(sessionFile));
    assert.equal(statSync(sessionFile).mode & 0o777, 0o600);
    assert.match(readFileSync(sessionFile, 'utf8'), /wendaflow_session=/);

    const session = await (await call('session')).json();
    assert.equal(session.user.id, user.id);
    const saved = await call('documents/doc1', { name: 'Phone and desktop', state: { nodes: [{ id: 'a', type: 'thought', title: 'Hello', content: '', x: 0, y: 0 }] }, baseRevision: 0 }, { 'x-cloud-user': user.id });
    assert.equal(saved.status, 200, await saved.clone().text());
    const docs = await (await call('documents', null, { 'x-cloud-user': user.id })).json();
    assert.deepEqual(docs.documents.map((d) => d.id), ['doc1']);

    const preflight = await fetch(`${urlOf(local)}/cloud/documents`, { method: 'OPTIONS', headers: { origin: page, 'access-control-request-headers': 'x-cloud-user' } });
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers.get('access-control-allow-headers'), /x-cloud-user/);

    const foreign = await fetch(`${urlOf(local)}/cloud/documents`, { headers: { origin: 'https://evil.test', 'x-cloud-user': user.id } });
    assert.equal(foreign.status, 403);

    assert.equal((await call('logout', {}, { 'x-cloud-user': user.id })).status, 200);
    assert.equal(existsSync(sessionFile), false);
    assert.equal((await (await call('session')).json()).user, null);
  } finally { remote.close(); local.close(); }
});

test('an unreachable cloud gives a clear error', async () => {
  const relay = cloudRelay({ remote: 'http://127.0.0.1:9', sessionFile: path.join(tmpdir(), `wf-none-${Date.now()}.json`) });
  const local = await listen(async (req, res) => { await relay.handle(req, res); });
  try {
    const response = await fetch(`${urlOf(local)}/cloud/session`, { headers: { origin: 'http://127.0.0.1:5173' } });
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /个人云端/);
  } finally { local.close(); }
});
