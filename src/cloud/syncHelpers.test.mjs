import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeCloudIntoPickerItems,
  collectLocalCanvasesToUpload,
  shouldAutoSyncLocalCanvas,
  computeCrossScreenViewport,
  readAutoSyncPreference,
  writeAutoSyncPreference,
  classifyOutboxJob,
  resolveConflictStrategy,
} from './syncHelpers.mjs';

test('mergeCloudIntoPickerItems appends remote-only cloud canvases and deduplicates linked local ones', () => {
  const user = { id: 'u1', username: 'pyrider' };
  const localItems = [
    { id: 'canvas-local-only', name: '晨报', updatedAt: '2026-12-04T10:00:00Z' },
    {
      id: 'canvas-linked',
      name: '规划',
      updatedAt: '2026-12-04T07:00:00Z',
      cloud: { owner: 'u1', id: 'doc-plan', revision: 1 },
    },
    {
      id: 'canvas-synced-latest',
      name: 'pua',
      updatedAt: '2026-12-04T07:23:29Z',
      cloud: { owner: 'u1', id: 'doc-pua', revision: 1 },
    },
  ];
  const cloudDocs = [
    { id: 'doc-plan', name: '规划', revision: 2, deleted: false, updated: '2026-12-04T07:35:22Z' },
    { id: 'doc-pua', name: 'pua', revision: 1, deleted: false, updated: '2026-12-04T07:23:29Z' },
    { id: 'doc-remote', name: 'ai获客', revision: 1, deleted: false, updated: '2026-12-04T07:23:46Z' },
    { id: 'doc-deleted', name: '已删除画布', revision: 1, deleted: true, updated: '2026-12-04T08:00:00Z' },
  ];

  const merged = mergeCloudIntoPickerItems(localItems, user, cloudDocs);
  assert.equal(merged.length, 4);

  const localOnly = merged.find((item) => item.id === 'canvas-local-only');
  assert.equal(localOnly.cloudSync, undefined);

  const updatedLinked = merged.find((item) => item.id === 'canvas-linked');
  assert.equal(updatedLinked.cloudSync.hasUpdate, true);
  assert.equal(updatedLinked.cloudSync.revision, 2);
  assert.equal(updatedLinked.cloudSync.remoteOnly, false);
  assert.equal(updatedLinked.updatedAt, '2026-12-04T07:35:22Z');

  const syncedLatest = merged.find((item) => item.id === 'canvas-synced-latest');
  assert.equal(syncedLatest.cloudSync.hasUpdate, false);

  const remote = merged.find((item) => item.id === 'cloud-u1-doc-remote');
  assert.equal(remote.fromCloud, true);
  assert.equal(remote.name, 'ai获客');
  assert.equal(remote.cloudSync.remoteOnly, true);

  assert.equal(merged.some((item) => item.name === '已删除画布'), false);
});

test('collectLocalCanvasesToUpload deduplicates browser & desktop archives and skips linked, trashed, or empty canvases', () => {
  const result = collectLocalCanvasesToUpload({
    userId: 'u1',
    publicWeb: false,
    activeCanvasId: 'c-active-temp',
    activeNodeCount: 3,
    workspaceCards: { 'c-trashed': { trashedAt: '2026-12-04T00:00:00Z' } },
    canvases: [
      { id: 'c-active-temp', name: '新画布 1', temporary: true },
      { id: 'c-empty-temp', name: '新画布 2', temporary: true },
      { id: 'c-synced', name: 'pua', temporary: false, cloud: { owner: 'u1', id: 'doc-1', revision: 1 } },
      { id: 'c-trashed', name: '废纸篓', temporary: false },
      { id: 'c-local', name: '晨报', temporary: false },
    ],
    savedCanvases: [
      { id: 'c-local', name: '晨报', nodeCount: 16, cloud: null },
      { id: 'c-disk-synced', name: '规划', nodeCount: 55, cloud: { owner: 'u1', id: 'doc-2', revision: 2 } },
      { id: 'c-disk-empty', name: '空白', nodeCount: 0, cloud: null },
      { id: 'c-disk-only', name: 'AI社', nodeCount: 39, cloud: null },
    ],
  });

  assert.deepEqual(
    result.map((c) => [c.id, c.source]),
    [
      ['c-active-temp', 'browser'],
      ['c-local', 'browser'],
      ['c-disk-only', 'archive'],
    ],
  );
});

test('shouldAutoSyncLocalCanvas only triggers for enabled signed-in users on non-empty unlinked canvases', () => {
  assert.equal(
    shouldAutoSyncLocalCanvas({ enabled: true, userId: 'u1', canvas: { id: 'c1' }, nodeCount: 2 }),
    true,
  );
  assert.equal(
    shouldAutoSyncLocalCanvas({ enabled: false, userId: 'u1', canvas: { id: 'c1' }, nodeCount: 2 }),
    false,
  );
  assert.equal(
    shouldAutoSyncLocalCanvas({ enabled: true, userId: 'u1', canvas: { id: 'c1' }, nodeCount: 0 }),
    false,
  );
  assert.equal(
    shouldAutoSyncLocalCanvas({ enabled: true, userId: 'u1', canvas: { id: 'c1', cloud: { id: 'd1' } }, nodeCount: 5 }),
    false,
  );
  assert.equal(
    shouldAutoSyncLocalCanvas({ enabled: true, userId: 'u1', canvas: { id: 'c1' }, nodeCount: 5, trashed: true }),
    false,
  );
});

test('computeCrossScreenViewport always reframes on phone and reframes desktop only when content is off-screen', () => {
  const nodes = [
    { id: 'n1', x: 1400, y: 900, type: 'thought' },
    { id: 'n2', x: 1700, y: 950, type: 'thought' },
  ];

  // Phone: desktop viewport puts nodes way off-screen; helper must frame them visibly.
  const phoneVp = computeCrossScreenViewport(
    nodes,
    new Map(),
    { x: -1200, y: -600, zoom: 0.7 },
    { width: 390, height: 844 },
    { preferredId: 'n1' },
  );
  assert.ok(phoneVp);
  const phoneCenterX = (1400 + 112) * phoneVp.zoom + phoneVp.x;
  const phoneCenterY = (900 + 55) * phoneVp.zoom + phoneVp.y;
  assert.ok(phoneCenterX > 0 && phoneCenterX < 390, `expected node on phone X, got ${phoneCenterX}`);
  assert.ok(phoneCenterY > 50 && phoneCenterY < 800, `expected node on phone Y, got ${phoneCenterY}`);

  // Desktop where nodes are already in view: keep saved viewport (return null).
  const desktopInView = computeCrossScreenViewport(
    nodes,
    new Map(),
    { x: -1100, y: -700, zoom: 0.9 },
    { width: 1440, height: 900 },
  );
  assert.equal(desktopInView, null);

  // Desktop where nodes are completely off-screen: compute a fitted viewport.
  const desktopOffScreen = computeCrossScreenViewport(
    nodes,
    new Map(),
    { x: 500, y: 500, zoom: 0.9 },
    { width: 1440, height: 900 },
  );
  assert.ok(desktopOffScreen);
  const fittedX = 1400 * desktopOffScreen.zoom + desktopOffScreen.x;
  assert.ok(fittedX >= 80 && fittedX <= 1360);
});

test('auto-sync preference persists per user in storage', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  assert.equal(readAutoSyncPreference(storage, 'u1'), false);
  writeAutoSyncPreference(storage, 'u1', true);
  assert.equal(readAutoSyncPreference(storage, 'u1'), true);
  assert.equal(readAutoSyncPreference(storage, 'u2'), false);
  writeAutoSyncPreference(storage, 'u1', false);
  assert.equal(readAutoSyncPreference(storage, 'u1'), false);
});

test('classifyOutboxJob drops zombie jobs for deleted or relinked cloud documents', () => {
  const docs = [
    { id: 'doc-deleted', deleted: true, revision: 50 },
    { id: 'doc-active', deleted: false, revision: 1 },
  ];
  const locals = [
    { id: 'c-plan', cloud: { owner: 'u1', id: 'doc-active', revision: 1 } },
  ];

  // Deleted remote doc -> drop immediately
  assert.equal(
    classifyOutboxJob({ id: 'doc-deleted', localId: 'c-plan' }, docs, locals, 'u1'),
    'drop-deleted',
  );
  // Local canvas was re-uploaded to doc-active, old job still points to doc-old -> drop immediately
  assert.equal(
    classifyOutboxJob({ id: 'doc-old', localId: 'c-plan' }, docs, locals, 'u1'),
    'drop-relinked',
  );
  // Active linked doc -> keep
  assert.equal(
    classifyOutboxJob({ id: 'doc-active', localId: 'c-plan' }, docs, locals, 'u1'),
    'keep',
  );
});

test('resolveConflictStrategy auto-heals identical content and deleted docs, flags real divergence', () => {
  assert.equal(
    resolveConflictStrategy({ jobSignature: 'A', remoteSignature: 'B', remoteDeleted: true }),
    'drop-deleted',
  );
  assert.equal(
    resolveConflictStrategy({ jobSignature: 'A', remoteSignature: 'A' }),
    'already-synced',
  );
  assert.equal(
    resolveConflictStrategy({ jobSignature: 'B', remoteSignature: 'A', baselineSignature: 'A' }),
    'retry-rebase',
  );
  assert.equal(
    resolveConflictStrategy({ jobSignature: 'B', remoteSignature: 'C', baselineSignature: 'A' }),
    'conflict',
  );
});
