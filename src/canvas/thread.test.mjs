import test from 'node:test';
import assert from 'node:assert/strict';
import { buildThread, newestCardId, newestLeaf, resolveThreadLeaf, threadIndex, threadMessage, threadPath } from './thread.mjs';

// root ─┬─ a ── a1
//       ├─ b ─┬─ b1
//       │     └─ b2   (newest)
//       └─ g (group, ignored)
const nodes = [
  { id: 'root', type: 'conversation', x: 0, y: 0 },
  { id: 'a', parentId: 'root', type: 'conversation', x: 300, y: -100 },
  { id: 'b', parentId: 'root', type: 'conversation', x: 300, y: 100 },
  { id: 'a1', parentId: 'a', type: 'thought', x: 600, y: -100 },
  { id: 'b1', parentId: 'b', type: 'conversation', x: 600, y: 200 },
  { id: 'b2', parentId: 'b', type: 'conversation', x: 600, y: 50, extraParentIds: ['a1'] },
  { id: 'g', parentId: 'root', type: 'group', x: 0, y: 900 },
];
const index = threadIndex(nodes);

test('children are ordered on screen and groups are left out', () => {
  assert.deepEqual(index.children.get('root').map((n) => n.id), ['a', 'b']);
  assert.deepEqual(index.children.get('b').map((n) => n.id), ['b2', 'b1']);
});

test('newest leaf follows the most recently made child', () => {
  assert.equal(newestLeaf(index, 'root'), 'b2');
  assert.equal(newestLeaf(index, 'a'), 'a1');
  assert.equal(newestLeaf(index, 'b1'), 'b1');
  assert.equal(newestLeaf(index, 'missing'), null);
  assert.equal(newestCardId(index), 'b2');
});

test('the thread runs root to leaf with siblings and merged parents', () => {
  assert.deepEqual(threadPath(index, 'b2').map((n) => n.id), ['root', 'b', 'b2']);
  const entries = buildThread(index, 'b2');
  assert.deepEqual(entries.map((e) => [e.node.id, e.siblings.length, e.position]), [['root', 1, 0], ['b', 2, 1], ['b2', 2, 0]]);
  assert.deepEqual(entries[2].merged.map((n) => n.id), ['a1']);
});

test('selecting a card on the line keeps the line; elsewhere follows that card', () => {
  assert.equal(resolveThreadLeaf(index, 'b2', 'b'), 'b2');
  assert.equal(resolveThreadLeaf(index, 'b2', 'a'), 'a1');
  assert.equal(resolveThreadLeaf(index, 'b1', 'gone'), 'b1');
  assert.equal(resolveThreadLeaf(index, null, 'root'), 'b2');
});

test('parent cycles do not hang', () => {
  const loop = threadIndex([{ id: 'x', parentId: 'y' }, { id: 'y', parentId: 'x' }]);
  assert.equal(threadPath(loop, 'x').length, 2);
  assert.ok(['x', 'y'].includes(newestLeaf(loop, 'x')));
});

test('messages split questions from answers', () => {
  assert.deepEqual(threadMessage({ type: 'conversation', prompt: 'Why?', content: 'Why?', status: 'queued' }), { kind: 'conversation', question: 'Why?', answer: '', running: true, status: 'queued' });
  assert.equal(threadMessage({ type: 'conversation', prompt: 'Why?', content: 'Because', status: 'done' }).answer, 'Because');
  const action = threadMessage({ type: 'action', content: 'Fix it\n\n---\n\n**Result**\n\nDone', status: 'done' });
  assert.equal(action.question, 'Fix it');
  assert.equal(action.answer, '**Result**\n\nDone');
  assert.equal(threadMessage({ type: 'thought', title: 'Idea', content: '' }).answer, 'Idea');
});
