import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPluginGate } from './server-gate.mjs';
import { readPluginState, enabledPluginIds, PLUGIN_STORAGE_KEY } from './registry.js';

const memory = (value) => ({ getItem: (key) => (key === PLUGIN_STORAGE_KEY ? value : null) });
const ALL_OFF = { comfyui: false, 'ai-control': false, debate: false, 'vault-bridge': false };

test('plugins are off unless explicitly turned on, and bad storage falls back to off', () => {
  assert.deepEqual(readPluginState(memory(null)), ALL_OFF);
  assert.deepEqual(readPluginState(memory('{"comfyui":"yes"}')), ALL_OFF);
  assert.deepEqual(readPluginState(memory('{not json')), ALL_OFF);
  assert.deepEqual(
    readPluginState(memory('{"comfyui":true,"ai-control":true,"debate":true,"vault-bridge":true,"unknown":true}')),
    { comfyui: true, 'ai-control': true, debate: true, 'vault-bridge': true },
  );
  assert.deepEqual(enabledPluginIds({ ...ALL_OFF, comfyui: true }), ['comfyui']);
  assert.deepEqual(enabledPluginIds({ ...ALL_OFF, 'ai-control': true, debate: true }), ['ai-control', 'debate']);
  assert.deepEqual(enabledPluginIds({ ...ALL_OFF, 'vault-bridge': true }), ['vault-bridge']);
  assert.deepEqual(enabledPluginIds(ALL_OFF), []);
});

test('server gate refuses a plugin route until the browser enables it, then forwards to it', async () => {
  const gate = createPluginGate({
    comfyui: { '/comfy/status': async (body) => ({ ok: true, echo: body.endpoint }) },
    'ai-control': { '/ai-control/status': async () => ({ ok: true }) },
    'vault-bridge': { '/vault/scan': async () => ({ ok: true, notes: [] }) },
  });
  assert.equal(gate.route('GET', '/health'), null);
  assert.equal(gate.route('GET', '/comfy/status'), null);
  const blocked = gate.route('POST', '/comfy/status');
  assert.equal(blocked.status, 403); assert.equal(blocked.body.code, 'plugin_disabled'); assert.equal(blocked.apply, undefined);
  assert.equal(gate.route('POST', '/ai-control/status').status, 403);
  assert.equal(gate.route('POST', '/vault/scan').status, 403);
  assert.deepEqual(
    gate.route('POST', '/plugins').apply({ enabled: ['comfyui', 'ai-control', 'vault-bridge', 'nope'] }),
    { enabled: ['comfyui', 'ai-control', 'vault-bridge'] },
  );
  assert.equal(gate.isEnabled('comfyui'), true);
  assert.equal(gate.isEnabled('ai-control'), true);
  assert.equal(gate.isEnabled('vault-bridge'), true);
  assert.deepEqual(await gate.route('POST', '/comfy/status').apply({ endpoint: 'x' }), { ok: true, echo: 'x' });
  assert.deepEqual(await gate.route('POST', '/ai-control/status').apply({}), { ok: true });
  assert.deepEqual(await gate.route('POST', '/vault/scan').apply({}), { ok: true, notes: [] });
  gate.route('POST', '/plugins').apply({ enabled: [] });
  assert.equal(gate.route('POST', '/comfy/status').status, 403);
  assert.equal(gate.route('POST', '/ai-control/status').status, 403);
  assert.equal(gate.route('POST', '/vault/scan').status, 403);
});

test('the main app reaches optional plugins only through their plugin hooks', () => {
  const main = fs.readFileSync(new URL('../main.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /comfyCall|\/comfy\/|comfyui\.mjs|COMFY_TEMPLATES|comfySettings|['"`]\/ai-control\/|canvas-controller\.mjs|mcp-setup\.mjs|['"`]\/vault\/|vault-server\.mjs|debate\.mjs/);
  assert.match(main, /useComfyPlugin\(/);
  assert.match(main, /useAiControlPlugin\(/);
  assert.match(main, /useDebatePlugin\(/);
  assert.match(main, /useVaultBridgePlugin\(/);
  const card = fs.readFileSync(new URL('../cards/CardContent.jsx', import.meta.url), 'utf8');
  assert.match(card, /view\.comfyTools && node\.comfy/);
  assert.match(card, /view\.vaultTools && node\.vault/);
  const server = fs.readFileSync(new URL('../../server.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(server, /comfyRoutes\[|aiControlRoutes\[|vaultRoutes\[/);
  assert.match(server, /createPluginGate\(\{ comfyui: comfyRoutes, 'ai-control': aiControlRoutes, 'vault-bridge': vaultRoutes \}\)/);
});
