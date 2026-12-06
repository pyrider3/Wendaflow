import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPluginGate } from './server-gate.mjs';
import { readPluginState, enabledPluginIds, PLUGIN_STORAGE_KEY } from './registry.js';

const memory = (value) => ({ getItem: (key) => (key === PLUGIN_STORAGE_KEY ? value : null) });

test('plugins are off unless explicitly turned on, and bad storage falls back to off', () => {
  assert.deepEqual(readPluginState(memory(null)), { comfyui: false });
  assert.deepEqual(readPluginState(memory('{"comfyui":"yes"}')), { comfyui: false });
  assert.deepEqual(readPluginState(memory('{not json')), { comfyui: false });
  assert.deepEqual(readPluginState(memory('{"comfyui":true,"unknown":true}')), { comfyui: true });
  assert.deepEqual(enabledPluginIds({ comfyui: true }), ['comfyui']);
  assert.deepEqual(enabledPluginIds({ comfyui: false }), []);
});

test('server gate refuses a plugin route until the browser enables it, then forwards to it', async () => {
  const gate = createPluginGate({ comfyui: { '/comfy/status': async (body) => ({ ok: true, echo: body.endpoint }) } });
  assert.equal(gate.route('GET', '/health'), null);
  assert.equal(gate.route('GET', '/comfy/status'), null);
  const blocked = gate.route('POST', '/comfy/status');
  assert.equal(blocked.status, 403); assert.equal(blocked.body.code, 'plugin_disabled'); assert.equal(blocked.apply, undefined);
  assert.deepEqual(gate.route('POST', '/plugins').apply({ enabled: ['comfyui', 'nope'] }), { enabled: ['comfyui'] });
  assert.equal(gate.isEnabled('comfyui'), true);
  assert.deepEqual(await gate.route('POST', '/comfy/status').apply({ endpoint: 'x' }), { ok: true, echo: 'x' });
  gate.route('POST', '/plugins').apply({ enabled: [] });
  assert.equal(gate.route('POST', '/comfy/status').status, 403);
});

test('the main app reaches the ComfyUI plugin only through the plugin hook', () => {
  const main = fs.readFileSync(new URL('../main.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /comfyCall|\/comfy\/|comfyui\.mjs|COMFY_TEMPLATES|comfySettings/);
  assert.match(main, /useComfyPlugin\(/);
  const card = fs.readFileSync(new URL('../cards/CardContent.jsx', import.meta.url), 'utf8');
  assert.match(card, /view\.comfyTools && node\.comfy/);
  const server = fs.readFileSync(new URL('../../server.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(server, /comfyRoutes\[/);
  assert.match(server, /createPluginGate\(\{ comfyui: comfyRoutes \}\)/);
});
