import { computeMobileFocusViewport, isPhoneViewport } from '../components/mobileViewport.mjs';

export const AUTO_SYNC_STORAGE_PREFIX = 'wendaflow-cloud-autosync:';

export function readAutoSyncPreference(storage, userId) {
  if (!storage || !userId) return false;
  try {
    return storage.getItem(`${AUTO_SYNC_STORAGE_PREFIX}${userId}`) === '1';
  } catch {
    return false;
  }
}

export function writeAutoSyncPreference(storage, userId, enabled) {
  if (!storage || !userId) return;
  try {
    storage.setItem(`${AUTO_SYNC_STORAGE_PREFIX}${userId}`, enabled ? '1' : '0');
  } catch {}
}

/**
 * Merges signed-in Personal Cloud documents into the CanvasPicker / CanvasHome item list.
 * - Locally linked canvases (browser or desktop .wdf archives) are annotated with live cloud
 *   revision metadata and deduplicated so the same canvas never appears twice.
 * - Remote-only cloud canvases (uploaded from another device) are appended with `fromCloud: true`
 *   so they can be opened directly in one tap from the canvas switcher.
 */
export function mergeCloudIntoPickerItems(localItems = [], cloudUser = null, cloudDocs = []) {
  if (!cloudUser?.id || !Array.isArray(cloudDocs) || cloudDocs.length === 0) {
    return localItems;
  }
  const activeDocs = cloudDocs.filter((doc) => doc && doc.id && !doc.deleted);
  if (!activeDocs.length) return localItems;

  const docsById = new Map(activeDocs.map((doc) => [doc.id, doc]));
  const linkedCloudIds = new Set();

  const annotated = localItems.map((item) => {
    const cloudId = item?.cloud?.owner === cloudUser.id ? item.cloud.id : null;
    if (!cloudId || !docsById.has(cloudId)) return item;
    const doc = docsById.get(cloudId);
    linkedCloudIds.add(cloudId);
    const localRevision = Number(item.cloud.revision) || 0;
    const remoteRevision = Number(doc.revision) || 0;
    const hasUpdate = remoteRevision > localRevision;
    const latestTimestamp =
      doc.updated && String(doc.updated) > String(item.updatedAt || '')
        ? doc.updated
        : item.updatedAt;
    return {
      ...item,
      updatedAt: latestTimestamp,
      cloudDoc: doc,
      cloudSync: {
        id: doc.id,
        revision: remoteRevision,
        localRevision,
        hasUpdate,
        updated: doc.updated,
        synced: true,
        remoteOnly: false,
      },
    };
  });

  const remoteOnly = [];
  for (const doc of activeDocs) {
    if (linkedCloudIds.has(doc.id)) continue;
    remoteOnly.push({
      id: `cloud-${cloudUser.id}-${doc.id}`,
      name: doc.name || 'Untitled',
      createdAt: doc.updated,
      updatedAt: doc.updated,
      lastOpenedAt: doc.updated,
      fromCloud: true,
      cloudDoc: doc,
      cloud: { owner: cloudUser.id, id: doc.id, revision: Number(doc.revision) || 1 },
      cloudSync: {
        id: doc.id,
        revision: Number(doc.revision) || 1,
        localRevision: 0,
        hasUpdate: false,
        updated: doc.updated,
        synced: true,
        remoteOnly: true,
      },
    });
  }

  return remoteOnly.length ? [...annotated, ...remoteOnly] : annotated;
}

/**
 * Collects unlinked local canvases (both browser canvases and desktop .wdf archives)
 * eligible for one-click batch upload to Personal Cloud.
 */
export function collectLocalCanvasesToUpload({
  canvases = [],
  savedCanvases = [],
  workspaceCards = {},
  activeCanvasId = null,
  activeNodeCount = 0,
  userId = null,
  publicWeb = false,
} = {}) {
  if (!userId) return [];
  const results = [];
  const seen = new Set();

  for (const canvas of canvases) {
    if (!canvas?.id || seen.has(canvas.id)) continue;
    seen.add(canvas.id);
    if (workspaceCards?.[canvas.id]?.trashedAt) continue;
    if (canvas.cloud) continue;
    if (canvas.temporary === true && !(canvas.id === activeCanvasId && activeNodeCount > 0)) continue;
    if (canvas.id === activeCanvasId && activeNodeCount <= 0) continue;
    results.push({
      id: canvas.id,
      name: (canvas.name || '').trim() || 'Untitled',
      source: 'browser',
    });
  }

  if (!publicWeb && Array.isArray(savedCanvases)) {
    for (const archive of savedCanvases) {
      if (!archive?.id || seen.has(archive.id)) continue;
      seen.add(archive.id);
      if (archive.cloud) continue;
      if (Number.isFinite(archive.nodeCount) && archive.nodeCount <= 0) continue;
      results.push({
        id: archive.id,
        name: (archive.name || '').trim() || 'Untitled',
        source: 'archive',
        nodeCount: archive.nodeCount,
      });
    }
  }

  return results;
}

/**
 * Determines whether the auto-sync switch should automatically upload an unlinked local canvas.
 */
export function shouldAutoSyncLocalCanvas({
  enabled = false,
  userId = null,
  canvas = null,
  nodeCount = 0,
  trashed = false,
} = {}) {
  return Boolean(enabled && userId && canvas?.id && !canvas.cloud && !trashed && Number(nodeCount) > 0);
}

function readNodeRect(node, nodeSizes) {
  const measured = nodeSizes && typeof nodeSizes.get === 'function' ? nodeSizes.get(node.id) : null;
  const isGroup = node.type === 'group';
  return {
    x: Number(node.x) || 0,
    y: Number(node.y) || 0,
    width: measured?.width || node.manualWidth || (isGroup ? 360 : 224),
    height: measured?.height || node.manualHeight || (isGroup ? 240 : 110),
  };
}

/**
 * Computes an auto-framed viewport when opening a cloud canvas across different screen sizes.
 * - On phones (<= 700px): always frames content using mobile focus framing so desktop-saved
 *   coordinates never leave the phone staring at blank whitespace.
 * - On tablets/desktops (> 700px): preserves the saved viewport when at least one card is
 *   visibly on screen at a sane zoom, and auto-fits only when content would be completely off-screen.
 */
export function computeCrossScreenViewport(
  nodes,
  nodeSizes,
  savedViewport,
  rect,
  options = {},
) {
  if (!Array.isArray(nodes) || !nodes.length || !rect || !rect.width || !rect.height) {
    return null;
  }
  const { preferredId = null, topInset = 64, bottomInset = 96 } = options;

  if (isPhoneViewport(rect.width)) {
    return computeMobileFocusViewport(nodes, nodeSizes, rect, {
      preferredId,
      topInset,
      bottomInset,
    });
  }

  const vp = savedViewport;
  if (
    vp &&
    Number.isFinite(vp.x) &&
    Number.isFinite(vp.y) &&
    Number.isFinite(vp.zoom) &&
    vp.zoom >= 0.15 &&
    vp.zoom <= 2.2
  ) {
    const viewLeft = 24;
    const viewTop = 56;
    const viewRight = rect.width - 24;
    const viewBottom = rect.height - 24;
    const anyVisible = nodes.some((node) => {
      const box = readNodeRect(node, nodeSizes);
      const sx1 = box.x * vp.zoom + vp.x;
      const sy1 = box.y * vp.zoom + vp.y;
      const sx2 = (box.x + box.width) * vp.zoom + vp.x;
      const sy2 = (box.y + box.height) * vp.zoom + vp.y;
      const overlapX = Math.min(sx2, viewRight) - Math.max(sx1, viewLeft);
      const overlapY = Math.min(sy2, viewBottom) - Math.max(sy1, viewTop);
      return overlapX >= 20 && overlapY >= 20;
    });
    if (anyVisible) return null;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    const box = readNodeRect(node, nodeSizes);
    if (box.x < minX) minX = box.x;
    if (box.y < minY) minY = box.y;
    if (box.x + box.width > maxX) maxX = box.x + box.width;
    if (box.y + box.height > maxY) maxY = box.y + box.height;
  }
  const graphWidth = Math.max(224, maxX - minX);
  const graphHeight = Math.max(110, maxY - minY);
  const leftPadding = 86;
  const rightPadding = 86;
  const topPadding = 92;
  const bottomPadding = 70;
  const availableWidth = Math.max(240, rect.width - leftPadding - rightPadding);
  const availableHeight = Math.max(180, rect.height - topPadding - bottomPadding);
  const zoom = Math.min(1, Math.max(0.15, Math.min(availableWidth / graphWidth, availableHeight / graphHeight)));
  return {
    x: leftPadding + (availableWidth - graphWidth * zoom) / 2 - minX * zoom,
    y: topPadding + (availableHeight - graphHeight * zoom) / 2 - minY * zoom,
    zoom,
  };
}

/**
 * Classifies a queued IndexedDB outbox job against the latest server document list
 * and the current local canvas list so deleted or superseded cloud documents never
 * trap the sync queue in an endless 409 retry loop.
 *
 * Returns:
 * - 'drop-deleted': remote document was moved to cloud trash -> drop stale outbox job
 * - 'drop-relinked': local canvas was re-uploaded / linked to a different cloud doc -> drop stale job
 * - 'keep': valid pending sync job
 */
export function classifyOutboxJob(job, cloudDocs = [], localCanvases = [], ownerId = null) {
  if (!job || !job.id) return 'drop-relinked';
  const remote = Array.isArray(cloudDocs) ? cloudDocs.find((d) => d && d.id === job.id) : null;
  if (remote?.deleted) return 'drop-deleted';
  if (Array.isArray(localCanvases) && localCanvases.length > 0 && job.localId) {
    const local = localCanvases.find((c) => c && c.id === job.localId);
    if (local?.cloud?.id && local.cloud.id !== job.id && (!ownerId || local.cloud.owner === ownerId)) {
      return 'drop-relinked';
    }
  }
  return 'keep';
}

/**
 * Resolves a 409 conflict response after fetching the latest remote document.
 * - 'drop-deleted': remote was deleted -> drop outbox job
 * - 'already-synced': remote content signature is identical to local job -> adopt remote revision cleanly
 * - 'retry-rebase': remote content still matches our local baseline -> safe to retry on remote revision
 * - 'conflict': genuine divergent edits between devices -> ask user how to resolve
 */
export function resolveConflictStrategy({
  jobSignature,
  remoteSignature,
  remoteDeleted = false,
  baselineSignature = null,
}) {
  if (remoteDeleted) return 'drop-deleted';
  if (jobSignature && remoteSignature && jobSignature === remoteSignature) return 'already-synced';
  if (baselineSignature && remoteSignature && baselineSignature === remoteSignature) return 'retry-rebase';
  return 'conflict';
}
