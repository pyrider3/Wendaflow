import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEBATE_PRESETS,
  normalizeDebateSettings,
  resolveDebateRoles,
  assignDebaterModels,
  buildDebaterMessages,
  buildJudgeMessages,
  debateLayoutPositions,
} from './debate.mjs';

test('normalizeDebateSettings clamps presets, rounds, models, and custom roles', () => {
  const def = normalizeDebateSettings(null);
  assert.equal(def.preset, 'pro_con');
  assert.equal(def.rounds, 1);
  assert.equal(def.wrapInGroup, true);
  assert.equal(def.customRoles.length, 2);

  const custom = normalizeDebateSettings({
    preset: 'first_principles',
    rounds: 2,
    models: ['gpt-5', 'claude-4', 'gpt-5', ''],
    judgeModel: 'claude-4',
    wrapInGroup: false,
  });
  assert.equal(custom.preset, 'first_principles');
  assert.equal(custom.rounds, 2);
  assert.deepEqual(custom.models, ['gpt-5', 'claude-4']);
  assert.equal(custom.judgeModel, 'claude-4');
  assert.equal(custom.wrapInGroup, false);
});

test('assignDebaterModels cycles selected models and falls back cleanly', () => {
  const roles = resolveDebateRoles({ preset: 'pro_con' }, true);
  assert.equal(roles.length, 3);
  const multi = assignDebaterModels(roles, ['model-a', 'model-b'], 'fallback');
  assert.deepEqual(
    multi.map((r) => r.model),
    ['model-a', 'model-b', 'model-a'],
  );

  const single = assignDebaterModels(roles, [], 'fallback');
  assert.deepEqual(
    single.map((r) => r.model),
    ['fallback', 'fallback', 'fallback'],
  );
});

test('buildDebaterMessages and buildJudgeMessages include round arguments and parent context', () => {
  const roles = resolveDebateRoles({ preset: DEBATE_PRESETS[0].id }, true);
  const parentCtx = [
    { role: 'user', content: '之前讨论了移动端策略' },
    { role: 'assistant', content: '结论是优先 PWA' },
  ];
  const r1 = buildDebaterMessages({
    topic: '是否用 Rust 重写前端',
    role: roles[0],
    round: 1,
    parentContext: parentCtx,
    isZh: true,
  });
  assert.equal(r1[0].role, 'system');
  assert.equal(r1.length, 4);
  assert.ok(r1[3].content.includes('是否用 Rust 重写前端'));

  const r2 = buildDebaterMessages({
    topic: '是否用 Rust 重写前端',
    role: roles[1],
    round: 2,
    peerArguments: [{ roleName: roles[0].name, model: 'm1', content: '性能更快' }],
    isZh: true,
  });
  assert.ok(r2[1].content.includes('性能更快'));
  assert.ok(r2[0].content.includes('第 2 轮'));

  const judge = buildJudgeMessages({
    topic: '是否用 Rust 重写前端',
    round1Entries: [{ roleName: roles[0].name, model: 'm1', content: '快' }],
    round2Entries: [{ roleName: roles[1].name, model: 'm2', content: '生态成本高' }],
    isZh: true,
  });
  assert.ok(judge[1].content.includes('生态成本高'));
  assert.ok(judge[0].content.includes('最终裁决'));
});

test('debateLayoutPositions generates non-overlapping coordinates and enclosing group rect', () => {
  const oneRound = debateLayoutPositions({ origin: { x: 100, y: 300 }, debaterCount: 3, rounds: 1, hasRootTopicCard: true });
  assert.ok(oneRound.topicPos);
  assert.equal(oneRound.round1.length, 3);
  assert.equal(oneRound.round2.length, 0);
  assert.ok(oneRound.round1[0].x > oneRound.topicPos.x + 360);
  assert.ok(oneRound.judgePos.x > oneRound.round1[0].x + 360);
  assert.ok(oneRound.groupRect.x < oneRound.topicPos.x);
  assert.ok(oneRound.groupRect.x + oneRound.groupRect.width > oneRound.judgePos.x + 360);

  const twoRounds = debateLayoutPositions({ origin: { x: 100, y: 300 }, debaterCount: 3, rounds: 2, hasRootTopicCard: false });
  assert.equal(twoRounds.topicPos, null);
  assert.equal(twoRounds.round2.length, 3);
  assert.ok(twoRounds.judgePos.x > twoRounds.round2[0].x + 360);
});
