import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  buildMcpEntry,
  createAiControlRoutes,
  detectMcpClients,
  inspectJsonMcpConfig,
  inspectTomlMcpConfig,
  installMcpClient,
  removeJsonMcpConfig,
  removeTomlMcpConfig,
  uninstallMcpClient,
  upsertJsonMcpConfig,
  upsertTomlMcpConfig,
} from './mcp-setup.mjs';
import {
  buildControlPrompt,
  countStreamedActions,
  executeControlPlan,
  parseControlPlan,
  resolveControlColor,
} from './canvas-controller.mjs';

test('Plan A: JSON MCP upsert/remove preserves unrelated servers and rejects malformed JSON', () => {
  const entry = buildMcpEntry({ mcpScript: '/app/scripts/wendaflow-mcp.mjs', nodePath: '/usr/bin/node' });
  const initial = JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'npx', args: ['foo'] } } }, null, 2);
  const updated = upsertJsonMcpConfig(initial, entry);
  const parsed = JSON.parse(updated);
  assert.equal(parsed.theme, 'dark');
  assert.deepEqual(parsed.mcpServers.other, { command: 'npx', args: ['foo'] });
  assert.deepEqual(parsed.mcpServers.wendaflow, entry);
  assert.deepEqual(inspectJsonMcpConfig(updated, entry), { configured: true, outdated: false });
  assert.deepEqual(inspectJsonMcpConfig(updated, { command: 'node', args: entry.args }), { configured: true, outdated: false });
  assert.deepEqual(inspectJsonMcpConfig(updated, { command: '/usr/bin/node', args: ['/other/wendaflow-mcp.mjs'] }), { configured: true, outdated: true });

  const removed = removeJsonMcpConfig(updated);
  const parsedAfter = JSON.parse(removed);
  assert.equal(parsedAfter.mcpServers.wendaflow, undefined);
  assert.deepEqual(parsedAfter.mcpServers.other, { command: 'npx', args: ['foo'] });

  assert.throws(() => upsertJsonMcpConfig('{broken json', entry), /JSON/);
});

test('Plan A: TOML MCP upsert/remove preserves existing Codex config sections cleanly', () => {
  const entry = buildMcpEntry({ mcpScript: '/app/scripts/wendaflow-mcp.mjs', nodePath: '/usr/bin/node' });
  const initial = 'model = "gpt-5"\n\n[mcp_servers.other]\ncommand = "echo"\nargs = ["ok"]\n';
  const updated = upsertTomlMcpConfig(initial, entry);
  assert.match(updated, /model = "gpt-5"/);
  assert.match(updated, /\[mcp_servers\.other\]/);
  assert.match(updated, /\[mcp_servers\.wendaflow\]/);
  assert.deepEqual(inspectTomlMcpConfig(updated, entry), { configured: true, outdated: false });

  // Updating in-place replaces old block instead of duplicating
  const entry2 = buildMcpEntry({ mcpScript: '/new/scripts/wendaflow-mcp.mjs', nodePath: '/usr/bin/node' });
  const replaced = upsertTomlMcpConfig(updated, entry2);
  assert.equal((replaced.match(/\[mcp_servers\.wendaflow\]/g) || []).length, 1);
  assert.deepEqual(inspectTomlMcpConfig(replaced, entry2), { configured: true, outdated: false });

  const removed = removeTomlMcpConfig(replaced);
  assert.doesNotMatch(removed, /mcp_servers\.wendaflow/);
  assert.match(removed, /\[mcp_servers\.other\]/);
});

test('Plan A: detect, install (with backup), uninstall, access pause, and self-test routes work end-to-end', async () => {
  const homeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wf-aic-home-'));
  try {
    await fs.mkdir(path.join(homeDir, '.codex'), { recursive: true });
    await fs.mkdir(path.join(homeDir, '.cursor'), { recursive: true });
    await fs.writeFile(path.join(homeDir, '.codex', 'config.toml'), 'model = "o3"\n', 'utf8');
    await fs.writeFile(path.join(homeDir, '.claude.json'), JSON.stringify({ mcpServers: {} }), 'utf8');

    const mcpScript = '/opt/wendaflow/scripts/wendaflow-mcp.mjs';
    const nodePath = '/usr/bin/node';

    const detected = await detectMcpClients({ homeDir, platform: 'linux', env: {}, mcpScript, nodePath });
    assert.equal(detected.find((c) => c.id === 'codex').installed, true);
    assert.equal(detected.find((c) => c.id === 'codex').configured, false);
    assert.equal(detected.find((c) => c.id === 'cursor').installed, true);
    assert.equal(detected.find((c) => c.id === 'windsurf').installed, false);

    const installed = await installMcpClient('codex', { homeDir, platform: 'linux', env: {}, mcpScript, nodePath });
    assert.equal(installed.ok, true);
    assert.ok(installed.backupPath, 'modifying existing config.toml must create a backup file');
    const codexText = await fs.readFile(path.join(homeDir, '.codex', 'config.toml'), 'utf8');
    assert.match(codexText, /\[mcp_servers\.wendaflow\]/);

    let externalAllowed = true;
    const discoveryFile = path.join(homeDir, 'agent.json');
    await fs.writeFile(discoveryFile, '{}', 'utf8');
    const fakeAgentApi = {
      discovery: discoveryFile,
      service: {
        status: async () => ({ ok: true, browsers: 1, activeCanvasId: 'c1', activeCanvasName: 'Main' }),
        listCanvases: async () => ({ canvases: [{ id: 'c1' }, { id: 'c2' }] }),
      },
    };
    const routes = createAiControlRoutes({
      agentApi: fakeAgentApi,
      rootDir: '/opt/wendaflow',
      nodePath,
      homeDir,
      platform: 'linux',
      env: {},
      getExternalAllowed: () => externalAllowed,
      setExternalAllowed: (v) => { externalAllowed = v; },
    });

    const st = await routes['/ai-control/status']();
    assert.equal(st.externalAllowed, true);
    assert.equal(st.clients.find((c) => c.id === 'codex').configured, true);

    const testOk = await routes['/ai-control/test']();
    assert.equal(testOk.ok, true);
    assert.equal(testOk.canvasCount, 2);
    assert.equal(testOk.discoveryReady, true);

    await routes['/ai-control/access']({ allowExternal: false });
    assert.equal(externalAllowed, false);
    await assert.rejects(routes['/ai-control/test'](), /已暂停/);

    await uninstallMcpClient('codex', { homeDir, platform: 'linux', env: {}, mcpScript, nodePath });
    const afterUninstall = await detectMcpClients({ homeDir, platform: 'linux', env: {}, mcpScript, nodePath });
    assert.equal(afterUninstall.find((c) => c.id === 'codex').configured, false);
  } finally {
    await fs.rm(homeDir, { recursive: true, force: true });
  }
});

test('Plan B: buildControlPrompt captures selection, focus, groups, and folders; parseControlPlan extracts fenced JSON', () => {
  const prompt = buildControlPrompt({
    request: '把选中的卡片分两组',
    canvasName: '产品规划',
    nodes: [
      { id: 'n1', type: 'thought', title: '目标', content: '增长', x: 0, y: 0 },
      { id: 'g1', type: 'group', title: '旧分组', x: -20, y: -20, manualWidth: 300, manualHeight: 200 },
    ],
    selectedIds: new Set(['n1']),
    focusNodeId: 'n1',
    folders: [{ id: 'f1', name: '工作' }],
  });
  assert.match(prompt, /当前画布名称：产品规划/);
  assert.match(prompt, /\[n1\]\{SELECTED,FOCUS\}/);
  assert.match(prompt, /已有画布文件夹：工作/);
  assert.match(prompt, /\[g1\] \(group\) 旧分组/);

  const raw = '```json\n{"summary":"新增卡片并删除旧卡片","actions":[{"type":"add_card","ref":"c1","title":"新点子"},{"type":"delete_cards","ids":["n1"]}]}\n```';
  assert.equal(countStreamedActions(raw), 2);
  const plan = parseControlPlan(raw);
  assert.equal(plan.summary, '新增卡片并删除旧卡片');
  assert.equal(plan.actions.length, 2);
  assert.equal(plan.deleteCount, 1);
  assert.equal(resolveControlColor('sky'), '#eef6ff');
  assert.equal(resolveControlColor('default'), '');
  assert.throws(() => parseControlPlan('not json'), /有效/);
  assert.throws(() => parseControlPlan('{"actions":[]}'), /没有生成/);
});

test('Plan B: executeControlPlan runs add, temp-ref connect, recolor, group, ask_branch, delete, arrange, rename, and folder move atomically', () => {
  const initial = [
    { id: 'root1', type: 'thought', title: '主题', content: '核心问题', parentId: null, x: 100, y: 100, status: 'done', attachments: [] },
    { id: 'old1', type: 'thought', title: '待删卡片', content: '', parentId: 'root1', x: 400, y: 100, status: 'done', attachments: [] },
    { id: 'keep1', type: 'thought', title: '保留子卡', content: '', parentId: 'old1', x: 700, y: 100, status: 'done', attachments: [] },
  ];
  const plan = parseControlPlan(JSON.stringify({
    summary: '整理分支、建分组并重命名画布',
    actions: [
      { type: 'add_card', ref: 'c1', title: '正面论点', content: '速度快', parentId: 'root1', color: 'sage', tags: ['优势'] },
      { type: 'add_card', ref: 'c2', title: '反面风险', content: '成本高', parentId: 'root1', color: 'rose' },
      { type: 'connect', from: 'c1', to: 'c2', kind: 'reference' },
      { type: 'update_card', id: 'root1', title: '核心议题（已更新）' },
      { type: 'recolor', ids: ['root1'], color: 'sky' },
      { type: 'create_group', ref: 'g1', title: '正反对比', cardIds: ['c1', 'c2'], color: 'lilac' },
      { type: 'update_group', id: 'g1', locked: true },
      { type: 'ask_branch', ref: 'q1', prompt: '如何平衡速度与成本？', parentId: 'c1' },
      { type: 'delete_cards', ids: ['old1'], cascade: false },
      { type: 'arrange' },
      { type: 'select', ids: ['c1', 'c2'] },
      { type: 'rename_canvas', name: '技术选型讨论' },
      { type: 'move_to_folder', folderName: '研发' },
    ],
  }));

  const out = executeControlPlan({ nodes: initial, plan, stamp: 1000, model: 'gpt-5', modelValue: 'cloud:1' });
  assert.equal(out.stats.added, 2);
  assert.equal(out.stats.connected, 1);
  assert.equal(out.stats.grouped, 1);
  assert.equal(out.stats.asked, 1);
  assert.equal(out.stats.deleted, 1);
  assert.equal(out.arrange, true);
  assert.equal(out.renameCanvas, '技术选型讨论');
  assert.equal(out.moveToFolder, '研发');

  const root = out.nodes.find((n) => n.id === 'root1');
  assert.equal(root.title, '核心议题（已更新）');
  assert.equal(root.color, '#eef6ff');

  // Orphan re-attachment when deleting old1 without cascade
  assert.equal(out.nodes.find((n) => n.id === 'old1'), undefined);
  assert.equal(out.nodes.find((n) => n.id === 'keep1').parentId, 'root1');

  const c1 = out.nodes.find((n) => n.title === '正面论点');
  const c2 = out.nodes.find((n) => n.title === '反面风险');
  assert.equal(c1.color, '#edf7f1');
  assert.equal(c2.color, '#fff0f0');
  assert.equal(c2.relations[0].targetId, c1.id);

  const grp = out.nodes.find((n) => n.type === 'group');
  assert.equal(grp.title, '正反对比');
  assert.equal(grp.locked, true);
  assert.equal(grp.autoFit, true);

  assert.equal(out.askCards.length, 1);
  assert.equal(out.askCards[0].parentId, c1.id);
  assert.deepEqual(out.selectedIds, [c1.id, c2.id]);
});
