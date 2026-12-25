import test from 'node:test';
import assert from 'node:assert/strict';
import { createPiLogin } from './pi-login.mjs';

function fakePi(login) {
  const saved = new Map();
  const list = [
    { id: 'plan', name: 'Plan', auth: { oauth: { name: 'Plan account', isSubscription: true } } },
    { id: 'keyed', name: 'Keyed', auth: { apiKey: { name: 'Keyed API key', login() {} } } },
    { id: 'ambient', name: 'Ambient', auth: { apiKey: { name: 'From the environment' } } },
    { id: 'google-ai-ultra', name: 'Ultra', auth: { oauth: { name: 'Ultra' } } },
  ];
  return {
    saved,
    createRuntime: async () => ({
      getProviders: () => list, getProvider: (id) => list.find((item) => item.id === id),
      listCredentials: async () => [...saved].map(([providerId, type]) => ({ providerId, type })),
      login: async (id, method, interaction) => { await login(interaction); saved.set(id, method); },
      logout: async (id) => { saved.delete(id); },
      refresh: async () => {}, getAvailable: async () => [1, 2, 3], dispose: async () => {},
    }),
  };
}
async function until(login, id, ready) {
  let state = await login.state({ id });
  while (!ready(state)) state = await login.state({ id, version: state.version });
  return state;
}

test('lists only providers that can be signed in to from the window', async () => {
  const login = createPiLogin(fakePi(async () => {}));
  assert.deepEqual((await login.providers()).map((item) => [item.id, !!item.account, !!item.apiKey]), [['keyed', false, true], ['plan', true, false]]);
  await assert.rejects(login.start({ provider: 'google-ai-ultra', method: 'oauth' }));
  await assert.rejects(login.start({ provider: 'ambient', method: 'api_key' }));
});

test('an API key goes to Pi and never comes back in the state', async () => {
  let received = '', changed = 0;
  const pi = fakePi(async ({ prompt }) => { received = await prompt({ type: 'secret', message: 'Enter key' }); });
  const login = createPiLogin({ ...pi, onChanged: () => { changed += 1; } });
  const { id } = await login.start({ provider: 'keyed', method: 'api_key' });
  const asking = await until(login, id, (state) => state.prompt);
  assert.throws(() => login.answer({ id, promptId: asking.prompt.id, value: '  ' }));
  login.answer({ id, promptId: asking.prompt.id, value: ' test-key ' });
  const done = await until(login, id, (state) => state.status === 'done');
  assert.equal(received, 'test-key'); assert.equal(done.models, 3); assert.equal(changed, 1);
  assert.ok(!JSON.stringify(done).includes('test-key'));
  assert.equal((await login.providers()).find((item) => item.id === 'keyed').connected, 'api_key');
  await login.logout({ provider: 'keyed' });
  assert.equal((await login.providers()).find((item) => item.id === 'keyed').connected, '');
});

test('browser sign-in opens only web addresses and the pasted-code step goes away when the browser finishes', async () => {
  const opened = []; let finish;
  const pi = fakePi(async ({ prompt, notify }) => {
    notify({ type: 'auth_url', url: 'file:///etc/passwd' });
    notify({ type: 'auth_url', url: 'https://example.com/login' });
    const manual = new AbortController();
    const pasted = prompt({ type: 'manual_code', message: 'Paste', signal: manual.signal }).catch(() => {});
    await new Promise((resolve) => { finish = resolve; });
    manual.abort(); await pasted;
  });
  const login = createPiLogin({ ...pi, openUrl: (url) => opened.push(url) });
  const { id } = await login.start({ provider: 'plan', method: 'oauth' });
  const state = await until(login, id, (item) => item.prompt);
  assert.deepEqual(opened, ['https://example.com/login']);
  finish();
  await until(login, id, (item) => item.status === 'done');
  assert.throws(() => login.answer({ id, promptId: state.prompt.id, value: 'late' }));
});

test('cancelling, failing and starting another sign-in each end the current one', async () => {
  const wait = createPiLogin(fakePi(({ prompt }) => prompt({ type: 'text', message: 'Domain' })));
  const first = await wait.start({ provider: 'plan', method: 'oauth' });
  wait.cancel({ id: first.id });
  await until(wait, first.id, (state) => state.status === 'cancelled');
  const second = await wait.start({ provider: 'plan', method: 'oauth' });
  await wait.start({ provider: 'plan', method: 'oauth' });
  await assert.rejects(wait.state({ id: second.id }), /已经结束/);
  const broken = createPiLogin(fakePi(async () => { throw new Error('denied'); }));
  const { id } = await broken.start({ provider: 'plan', method: 'oauth' });
  assert.equal((await until(broken, id, (state) => state.status === 'error')).error, 'denied');
});
