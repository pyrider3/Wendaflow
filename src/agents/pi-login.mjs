// Signing in to Pi's providers from Wendaflow's own window, through Pi's SDK, so nobody needs a terminal.
// Pi drives each sign-in and saves the credential in its own auth.json; this keeps the state of the one
// sign-in under way and passes answers back. Credentials are never returned or logged.
import { randomUUID } from 'node:crypto';

// Google approved this sign-in for Pi's own interface only, so it stays in Pi's /login.
const TERMINAL_ONLY = new Set(['google-ai-ultra']);
const FLOW_LIMIT_MS = 15 * 60_000;
const POLL_MS = 20_000;

const webLink = (value) => { try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; } catch { return ''; } };
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// createRuntime() → Pi's ModelRuntime; getDeviceId() → the id OpenAI's sign-in asks for.
export function createPiLogin({ createRuntime, getDeviceId, openUrl = () => {}, onChanged = () => {}, pollMs = POLL_MS, limitMs = FLOW_LIMIT_MS }) {
  let flow = null;

  const withRuntime = async (use) => {
    const runtime = await createRuntime();
    try { return await use(runtime); } finally { await runtime.dispose?.(); }
  };

  const view = (item) => {
    const { id, version, provider, name, method, status, prompt, url, device, notes, progress, error, models } = item;
    return { id, version, provider, name, method, status, prompt: prompt?.shown || null, url, device, notes, progress, error, models };
  };
  const touch = (item) => { item.version += 1; for (const wake of item.waiting.splice(0)) wake(); };
  const find = (id) => { if (!flow || flow.id !== id) throw fail('这次登录已经结束，请重新开始', 404); return flow; };

  function ask(item, prompt) {
    return new Promise((resolve, reject) => {
      const signals = [item.abort.signal, prompt.signal].filter(Boolean);
      const entry = {
        shown: {
          id: randomUUID(), type: prompt.type, message: String(prompt.message || ''), placeholder: String(prompt.placeholder || ''),
          ...(prompt.type === 'select' ? { options: prompt.options.map(({ id, label, description = '' }) => ({ id, label, description })), default: prompt.default || '' } : {}),
        },
      };
      const settle = (done) => (value) => {
        for (const signal of signals) signal.removeEventListener('abort', cancel);
        if (item.prompt === entry) { item.prompt = null; touch(item); }
        done(value);
      };
      const cancel = () => entry.reject(new Error('Login cancelled'));
      entry.resolve = settle(resolve); entry.reject = settle(reject);
      if (signals.some((signal) => signal.aborted)) { cancel(); return; }
      for (const signal of signals) signal.addEventListener('abort', cancel, { once: true });
      item.prompt = entry; touch(item);
    });
  }

  function notify(item, event) {
    if (event.type === 'auth_url') {
      item.url = webLink(event.url);
      if (item.url && item.open) openUrl(item.url);
    } else if (event.type === 'device_code') {
      // Not opened by itself: the user needs the code first.
      item.device = { code: String(event.userCode), url: webLink(event.verificationUri), expiresAt: event.expiresInSeconds ? Date.now() + event.expiresInSeconds * 1000 : 0 };
    } else if (event.type === 'info') {
      item.notes.push({ message: String(event.message), links: (event.links || []).map((link) => ({ url: webLink(link.url), label: String(link.label || link.url) })).filter((link) => link.url) });
    } else item.progress = String(event.message || '');
    touch(item);
  }

  async function run(item, runtime) {
    const timer = setTimeout(() => { item.expired = true; item.abort.abort(); }, limitMs);
    timer.unref?.();
    try {
      await runtime.login(item.provider, item.method, { signal: item.abort.signal, prompt: (prompt) => ask(item, prompt), notify: (event) => notify(item, event) }, { getDeviceId });
      // Some catalogs stay empty until the first signed-in refresh; Pi retries later if this fails.
      item.status = 'finishing'; item.url = ''; item.device = null; touch(item);
      await runtime.refresh({ providers: [item.provider], signal: AbortSignal.timeout(15_000) }).catch(() => {});
      item.models = (await runtime.getAvailable(item.provider).catch(() => [])).length;
      item.status = 'done';
    } catch (error) {
      // Pi saved the credential but could not reload its own state; the next Pi process reads it from disk.
      if (error?.name === 'CredentialSynchronizationError' || error?.operation === 'login') item.status = 'done';
      else if (item.expired) { item.status = 'error'; item.error = '登录超时，请重新开始'; }
      else if (item.abort.signal.aborted) item.status = 'cancelled';
      else { item.status = 'error'; item.error = String(error?.message || error).slice(0, 600); }
    } finally {
      clearTimeout(timer);
      item.prompt = null; item.progress = '';
      await runtime.dispose?.().catch?.(() => {});
      if (item.status === 'done') await onChanged();
      touch(item);
    }
  }

  return {
    providers: () => withRuntime(async (runtime) => {
      const saved = new Map((await runtime.listCredentials()).map((item) => [item.providerId, item.type]));
      return runtime.getProviders()
        .map((provider) => ({
          id: provider.id, name: provider.name,
          account: provider.auth.oauth && !TERMINAL_ONLY.has(provider.id) ? { name: provider.auth.oauth.name, subscription: provider.auth.oauth.isSubscription === true } : null,
          apiKey: provider.auth.apiKey?.login ? { name: provider.auth.apiKey.name } : null,
          connected: saved.get(provider.id) || '',
        }))
        .filter((provider) => provider.account || provider.apiKey || provider.connected)
        .sort((a, b) => a.name.localeCompare(b.name));
    }),

    async start({ provider: providerId, method, open = true }) {
      if (!['oauth', 'api_key'].includes(method)) throw fail('登录方式无效');
      flow?.abort.abort();
      const runtime = await createRuntime();
      const provider = runtime.getProvider(String(providerId || ''));
      const available = provider && (method === 'oauth' ? provider.auth.oauth && !TERMINAL_ONLY.has(provider.id) : provider.auth.apiKey?.login);
      if (!available) { await runtime.dispose?.(); throw fail('这个服务商不支持这种登录方式'); }
      // Another start may have come in while this one was loading Pi.
      flow?.abort.abort();
      const item = { id: randomUUID(), version: 0, provider: provider.id, name: provider.name, method, status: 'running', prompt: null, url: '', device: null, notes: [], progress: '', error: '', models: 0, open: open !== false, expired: false, abort: new AbortController(), waiting: [] };
      flow = item;
      void run(item, runtime);
      return view(item);
    },

    // Answers as soon as anything changed since `version`, or after a while without news.
    async state({ id, version = -1 }) {
      const item = find(id);
      if (item.version <= version && ['running', 'finishing'].includes(item.status)) {
        await new Promise((resolve) => { const timer = setTimeout(resolve, pollMs); item.waiting.push(() => { clearTimeout(timer); resolve(); }); });
      }
      return view(item);
    },

    answer({ id, promptId, value }) {
      const item = find(id), prompt = item.prompt;
      if (!prompt || prompt.shown.id !== promptId) throw fail('这一步已经过去了', 409);
      const text = String(value ?? '').trim();
      if (text.length > 20_000) throw fail('内容太长');
      if (prompt.shown.type === 'select' && !prompt.shown.options.some((option) => option.id === text)) throw fail('选项无效');
      if (['secret', 'manual_code'].includes(prompt.shown.type) && !text) throw fail('内容不能为空');
      prompt.resolve(text);
      return view(item);
    },

    cancel({ id }) { if (flow?.id === id) flow.abort.abort(); return { ok: true }; },

    async logout({ provider }) {
      await withRuntime((runtime) => runtime.logout(String(provider || '')));
      await onChanged();
      return { ok: true };
    },
  };
}
