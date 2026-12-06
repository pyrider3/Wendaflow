// Thread view: one line of the canvas read top to bottom, the way a chat reads.
// A thread is the primary-parent chain from a root down to a "leaf" card. At every
// card whose parent has several children the reader can switch to a sibling line.
import { isGroupNode } from './groups.mjs';

// Children of every card in visual order (top to bottom, then left to right), groups left out.
export function threadIndex(nodes) {
  const byId = new Map(), order = new Map(), children = new Map();
  nodes.forEach((node, index) => {
    if (isGroupNode(node)) return;
    byId.set(node.id, node);
    order.set(node.id, index);
  });
  for (const node of byId.values()) {
    const parent = node.parentId && node.parentId !== node.id ? byId.get(node.parentId) : null;
    if (!parent) continue;
    if (!children.has(parent.id)) children.set(parent.id, []);
    children.get(parent.id).push(node);
  }
  for (const list of children.values()) list.sort((a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0) || order.get(a.id) - order.get(b.id));
  return { byId, order, children };
}

// Cards are appended as they are made, so the last child in the array is the newest one.
function newestChild(index, id) {
  const list = index.children.get(id);
  if (!list?.length) return null;
  return list.reduce((best, node) => (index.order.get(node.id) > index.order.get(best.id) ? node : best));
}

// Follows the newest child down from `id` until a card without children.
export function newestLeaf(index, id) {
  let cursor = index.byId.get(id);
  if (!cursor) return null;
  const seen = new Set([cursor.id]);
  for (let next = newestChild(index, cursor.id); next && !seen.has(next.id); next = newestChild(index, cursor.id)) {
    seen.add(next.id);
    cursor = next;
  }
  return cursor.id;
}

// Root → leaf along primary parents.
export function threadPath(index, leafId) {
  const path = [], seen = new Set();
  for (let cursor = index.byId.get(leafId); cursor && !seen.has(cursor.id); cursor = index.byId.get(cursor.parentId)) {
    seen.add(cursor.id);
    path.unshift(cursor);
  }
  return path;
}

// The entries the view draws: each card with the sibling lines it could switch to and
// the extra parents whose branches merge into it.
export function buildThread(index, leafId) {
  return threadPath(index, leafId).map((node) => {
    const siblings = node.parentId ? index.children.get(node.parentId) || [node] : [node];
    const merged = (node.extraParentIds || []).map((id) => index.byId.get(id)).filter(Boolean);
    return { node, siblings, position: Math.max(0, siblings.findIndex((item) => item.id === node.id)), merged };
  });
}

// Which leaf to show once `targetId` becomes the card of interest: keep the current line
// when the card is already on it, otherwise follow the card's newest continuation.
export function resolveThreadLeaf(index, currentLeafId, targetId) {
  if (!index.byId.has(targetId)) return currentLeafId && index.byId.has(currentLeafId) ? currentLeafId : null;
  if (currentLeafId && threadPath(index, currentLeafId).some((node) => node.id === targetId)) return currentLeafId;
  return newestLeaf(index, targetId);
}

// The card a thread opens on when nothing is selected: the newest card on the canvas.
export function newestCardId(index) {
  let best = null;
  for (const node of index.byId.values()) if (!best || index.order.get(node.id) > index.order.get(best.id)) best = node;
  return best?.id || null;
}

// Lists every root conversation/thought line in the canvas, sorted by most recent activity.
export function listThreads(index) {
  const roots = [];
  for (const node of index.byId.values()) {
    if (!node.parentId || !index.byId.has(node.parentId)) roots.push(node);
  }
  return roots
    .map((root) => {
      const leafId = newestLeaf(index, root.id) || root.id;
      const path = threadPath(index, leafId);
      const lastOrder = Math.max(...path.map((n) => index.order.get(n.id) ?? 0));
      return {
        rootId: root.id,
        leafId,
        title: String(root.title || root.prompt || root.content || '').replace(/\s+/g, ' ').trim(),
        count: path.length,
        lastOrder,
      };
    })
    .sort((a, b) => b.lastOrder - a.lastOrder);
}

const PENDING = new Set(['queued', 'thinking']);
const RUNNING = new Set(['queued', 'thinking', 'streaming', 'running']);

// What a card says, split into the asking side and the answering side.
export function threadMessage(node) {
  const status = node.status || 'done';
  const running = RUNNING.has(status);
  if (node.type === 'conversation') {
    const question = String(node.prompt || '').trim();
    const raw = String(node.content || '');
    // A queued card still holds the question as its content until the first token arrives.
    const answer = PENDING.has(status) && raw.trim() === question ? '' : raw;
    return { kind: 'conversation', question, answer, running, status };
  }
  if (node.type === 'action') {
    const [task, ...rest] = String(node.content || '').split('\n\n---\n\n');
    return { kind: 'action', question: task.trim(), answer: rest.join('\n\n---\n\n').trim(), running, status };
  }
  if (node.type === 'thought') {
    const content = String(node.content || '').trim();
    return { kind: 'thought', question: '', answer: content || String(node.title || '').trim(), running: false, status };
  }
  return { kind: node.type || 'card', question: '', answer: String(node.content || '').trim(), running, status };
}
