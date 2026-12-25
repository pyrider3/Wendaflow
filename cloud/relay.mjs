// Lets the local (desktop) app use the hosted personal cloud.
// The cloud only accepts requests from its own origin and keeps the session in a
// SameSite=Strict cookie, which a browser never sends from another site. So the local
// backend relays /cloud/* to the hosted site: it speaks with the site's Origin and holds
// the session cookie in a private file, and only loopback pages may use the relay.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';

const MAX_BODY = 13 * 1024 * 1024;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

import { isDesktopOrigin } from '../src/desktop-guard.mjs';

// Pages on this machine (the dev server, the packaged app's file:// page) may use the relay; websites may not.
export function isLocalOrigin(origin) {
  if (process.env.WENDAFLOW_DESKTOP === '1') return isDesktopOrigin(origin);
  if (!origin || origin === 'null') return true;
  try { const url = new URL(origin); return LOOPBACK.has(url.hostname) && (url.protocol === 'http:' || url.protocol === 'https:'); } catch { return false; }
}

// The session cookie the cloud set, as "name=value", or null when it was cleared.
export function sessionFromSetCookie(lines) {
  let session;
  for (const line of lines) {
    const [pair, ...attributes] = String(line).split(';').map((part) => part.trim());
    const at = pair.indexOf('=');
    if (at < 1 || !pair.slice(0, at).endsWith('wendaflow_session')) continue;
    const cleared = !pair.slice(at + 1) || attributes.some((attr) => /^max-age=0$/i.test(attr));
    session = cleared ? null : pair;
  }
  return session;
}

async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > MAX_BODY) throw Object.assign(new Error('请求过大'), { status: 413 }); chunks.push(chunk); }
  return Buffer.concat(chunks);
}

export function cloudRelay({ remote, sessionFile, fetchImpl = fetch }) {
  const base = String(remote).replace(/\/+$/, '');
  const origin = new URL(base).origin;
  let session, loaded = false;
  const load = async () => {
    if (loaded) return session;
    try { session = JSON.parse(await readFile(sessionFile, 'utf8')).cookie || null; } catch { session = null; }
    loaded = true; return session;
  };
  const remember = async (next) => {
    session = next; loaded = true;
    if (next) { await mkdir(path.dirname(sessionFile), { recursive: true }); await writeFile(sessionFile, JSON.stringify({ cookie: next }), { mode: 0o600 }); }
    else await rm(sessionFile, { force: true });
  };
  return {
    remote: base,
    async handle(req, res) {
      if (!req.url?.startsWith('/cloud/')) return false;
      const pageOrigin = req.headers.origin;
      const cors = pageOrigin && pageOrigin !== 'null'
        ? { 'Access-Control-Allow-Origin': pageOrigin, Vary: 'Origin', 'Access-Control-Allow-Headers': 'content-type,x-cloud-user', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Expose-Headers': 'content-disposition' }
        : {};
      const fail = (status, error) => { if (!res.headersSent) res.writeHead(status, { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify({ error })); return true; };
      if (!isLocalOrigin(pageOrigin)) return fail(403, '来源不允许');
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return true; }
      if (!['GET', 'POST'].includes(req.method)) return fail(405, '请求方法不支持');
      try {
        const body = req.method === 'POST' ? await readBody(req) : undefined;
        const cookie = await load();
        const headers = { origin, accept: 'application/json' };
        if (req.headers['content-type']) headers['content-type'] = req.headers['content-type'];
        if (req.headers['x-cloud-user']) headers['x-cloud-user'] = req.headers['x-cloud-user'];
        if (cookie) headers.cookie = cookie;
        const upstream = await fetchImpl(`${base}${req.url}`, { method: req.method, headers, body, redirect: 'manual' });
        const next = sessionFromSetCookie(upstream.headers.getSetCookie?.() || []);
        if (next !== undefined) await remember(next);
        else if (upstream.status === 401 && cookie) await remember(null);
        const out = { ...cors, 'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
        const disposition = upstream.headers.get('content-disposition');
        if (disposition) out['Content-Disposition'] = disposition;
        res.writeHead(upstream.status, out);
        if (!upstream.body) { res.end(); return true; }
        Readable.fromWeb(upstream.body).on('error', () => res.destroy()).pipe(res);
      } catch (error) {
        if (error.status) return fail(error.status, error.message);
        return fail(502, `连不上个人云端（${new URL(base).host}），请检查网络后重试`);
      }
      return true;
    },
  };
}
