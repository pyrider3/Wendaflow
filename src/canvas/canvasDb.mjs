import { normalizeWdf } from './document.mjs';

export const CANVAS_INDEX_KEY = 'branchspace-canvas-index';
export const CANVAS_DB_NAME = 'wonderful-canvas-store';
export const CANVAS_DB_VERSION = 1;
export const CANVAS_STORE = 'canvases';

export function isNewerVersion(candidate, current) {
  const numbers = (value) => String(value || '').replace(/^v/i, '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const next = numbers(candidate);
  const now = numbers(current);
  for (let index = 0; index < Math.max(next.length, now.length); index += 1) {
    const delta = (next[index] || 0) - (now[index] || 0);
    if (delta) return delta > 0;
  }
  return false;
}

export function hasCopyableTextSelection() {
  const selection = window.getSelection?.();
  return !!selection && !selection.isCollapsed && selection.rangeCount > 0 && !!selection.toString().trim();
}

export function capturePointer(target, pointerId) {
  try {
    target?.setPointerCapture?.(pointerId);
  } catch {}
}

let canvasDbPromise = null;
export function openCanvasDb(errorText = 'Cannot open canvas database') {
  if (canvasDbPromise) return canvasDbPromise;
  canvasDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(CANVAS_DB_NAME, CANVAS_DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(CANVAS_STORE)) {
        request.result.createObjectStore(CANVAS_STORE);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      const reset = () => { canvasDbPromise = null; };
      db.onclose = reset;
      db.onversionchange = () => { db.close(); reset(); };
      resolve(db);
    };
    request.onerror = () => {
      canvasDbPromise = null;
      reject(request.error || new Error(errorText));
    };
  });
  return canvasDbPromise;
}

export async function readCanvasState(id, raw = false) {
  const db = await openCanvasDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(CANVAS_STORE, 'readonly').objectStore(CANVAS_STORE).get(id);
    request.onsuccess = () => {
      try {
        const saved = request.result;
        resolve(saved ? (raw ? saved : normalizeWdf({ ...saved, format: saved.format || 'branchspace-wdf' })) : null);
      } catch (error) {
        reject(error);
      }
    };
    request.onerror = () => reject(request.error);
  });
}

export async function writeCanvasState(id, state) {
  const db = await openCanvasDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(CANVAS_STORE, 'readwrite');
    transaction.objectStore(CANVAS_STORE).put(state, id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function deleteCanvasState(id) {
  const db = await openCanvasDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(CANVAS_STORE, 'readwrite');
    transaction.objectStore(CANVAS_STORE).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

export function loadState(canvasId) {
  try {
    if (canvasId) {
      const canvasValue = JSON.parse(localStorage.getItem(`branchspace-canvas-${canvasId}`));
      if (Array.isArray(canvasValue?.nodes)) {
        return normalizeWdf({ ...canvasValue, format: canvasValue.format || 'branchspace-wdf' });
      }
    }
  } catch {}
  return { nodes: [], selectedId: null, collapsedIds: [], viewport: { x: 20, y: 20, zoom: 0.9 } };
}

export function ancestors(nodes, id) {
  const map = new Map(nodes.map((node) => [node.id, node]));
  const result = [];
  let cursor = map.get(id);
  const seen = new Set();
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    result.unshift(cursor);
    cursor = cursor.parentId ? map.get(cursor.parentId) : null;
  }
  for (const node of [...result]) {
    for (const extraId of node.extraParentIds || []) {
      const extra = map.get(extraId);
      if (extra && !seen.has(extraId)) {
        seen.add(extraId);
        result.unshift(extra);
      }
    }
  }
  return result;
}

export function patchLatestRequest(item, patch) {
  const requestRecord = { ...(item.requestRecord || {}), ...patch };
  const requestHistory = [...(item.requestHistory || [])];
  if (requestHistory.length) requestHistory[requestHistory.length - 1] = { ...requestHistory[requestHistory.length - 1], ...patch };
  else if (Object.keys(requestRecord).length) requestHistory.push(requestRecord);
  return { ...item, requestRecord, requestHistory };
}

export function semanticPreview(zoom) {
  // Binary target keeps semantic preview transitions decisive without half-states.
  return zoom < 0.54 ? 1 : 0;
}

export function findBranchPosition(nodes, parent, nodeSizes) {
  const parentSize = nodeSizes.get(parent.id) || { width: parent.manualWidth || 224, height: parent.manualHeight || 110 };
  const x = parent.x + parentSize.width + 86;
  const offsets = [0, 155, -155, 310, 465, -310, 620, -465, 775, -620];
  const overlaps = (candidateY) => nodes.some((node) => {
    const size = nodeSizes.get(node.id) || { width: node.manualWidth || 224, height: node.manualHeight || 110 };
    return x < node.x + size.width + 28 && x + 224 + 28 > node.x && candidateY < node.y + size.height + 28 && candidateY + 110 + 28 > node.y;
  });
  const offset = offsets.find((value) => !overlaps(parent.y + value));
  return { x, y: parent.y + (offset ?? offsets[offsets.length - 1]) };
}

export function isDescendant(nodes, nodeId, ancestorId) {
  const map = new Map(nodes.map((node) => [node.id, node]));
  let cursor = map.get(nodeId);
  const seen = new Set();
  while (cursor?.parentId && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    if (cursor.parentId === ancestorId) return true;
    cursor = map.get(cursor.parentId);
  }
  return false;
}

export function outputAssets(content = '') {
  return [...content.matchAll(/!?\[([^\]]*)\]\(([^)]+)\)/g)]
    .map((match) => ({
      name: match[1] || match[2].split('/').pop(),
      url: match[2],
      image: match[0].startsWith('!') || /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(match[2]),
    }))
    .slice(0, 6);
}

export function localArtifactPath(artifact) {
  if (artifact?.localPath) return artifact.localPath;
  const value = String(artifact?.href || '').trim().replace(/^file:\/\//i, '');
  return /^[A-Za-z]:[\\/]/.test(value) ? decodeURIComponent(value) : '';
}
