// AI Debate & Synthesis Arena plugin:
// Turns any question or branch into a multi-perspective (and multi-model) debate
// on the canvas, optionally runs a Round 2 cross-rebuttal, and finishes with an
// automatic Judge Synthesis merge card uniting all viewpoints.
import React, { useEffect, useState } from 'react';
import { contextMessages, streamCloud, streamOllama } from '../../modelGateway';
import { resolveModelProfile } from '../../components/modelProfiles.mjs';
import { Page, Group, Row, Fields, Field, Input, Select, Switch, Button, Status } from '../../components/settings/ui.jsx';
import {
  DEBATE_PRESETS,
  normalizeDebateSettings,
  resolveDebateRoles,
  assignDebaterModels,
  buildDebaterMessages,
  buildJudgeMessages,
  debateLayoutPositions,
} from './debate.mjs';
import './debate.css';

export const DEBATE_MODE = 'debate';
const SETTINGS_KEY = 'wendaflow-debate-v1';

function readSettings() {
  try {
    return normalizeDebateSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'));
  } catch {
    return normalizeDebateSettings(null);
  }
}

export function useDebatePlugin(app) {
  const {
    enabled,
    nodeType,
    setNodeType,
    openSettingsSection,
    quickThought,
    draft,
    setDraft,
    drawBusy,
    setDrawBusy,
    drawAbortRef,
    model,
    models = [],
    cloudProfiles,
    localProfiles,
    normalizeChatOptions,
    notify,
    tr,
    uiLanguage,
    nodes,
    nodeSizes,
    canvasRef,
    viewportRef,
    fitViewRef,
    beginHistory,
    endHistory,
    setNodes,
    setSelectedIds,
    setSelectedId,
    setNewNodeId,
    branchingFrom,
    closeBranch,
    setRootComposerOpen,
    currentNodes,
    activeCanvasIdRef,
    updateTaskNode,
  } = app;

  const [settings, setSettings] = useState(readSettings);
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      /* storage blocked */
    }
  }, [settings]);

  useEffect(() => {
    if (!enabled && nodeType === DEBATE_MODE) setNodeType('conversation');
  }, [enabled, nodeType]);

  const active = enabled && !quickThought && nodeType === DEBATE_MODE;
  const isZh = String(uiLanguage || 'zh').startsWith('zh');

  function makeId(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  async function streamIntoCard({
    canvasId,
    nodeId,
    modelVal,
    messages,
    signal,
  }) {
    const { cloud: profile, local: localProfile } = resolveModelProfile(modelVal, cloudProfiles, localProfiles);
    const patch = (fields) =>
      updateTaskNode(canvasId, nodeId, (node) => ({ ...node, ...fields }));

    if (!profile && !localProfile) {
      const msg = tr('模型未配置，请在设置中检查模型列表。', 'Model is not configured. Check your model settings.');
      patch({ status: 'failed', content: msg, error: msg });
      return { ok: false, content: '' };
    }
    if (profile && !profile.apiKey) {
      const msg = tr('模型未配置，请在设置中检查模型列表。', 'Model is not configured. Check your model settings.');
      patch({ status: 'failed', content: msg, error: msg });
      return { ok: false, content: '' };
    }

    patch({
      status: 'thinking',
      generationPhase: tr('正在构思论点…', 'Forming arguments…'),
      error: '',
    });

    let fullContent = '';
    let fullThinking = '';
    try {
      const onToken = (partial) => {
        if (signal?.aborted) return;
        fullContent = typeof partial === 'string' ? partial : String(partial || '');
        patch({
          status: 'streaming',
          content: fullContent,
          thinking: fullThinking || undefined,
          generationPhase: tr('正在陈述观点…', 'Presenting viewpoint…'),
        });
      };
      const onThinking = (partialThinking) => {
        if (signal?.aborted) return;
        fullThinking = typeof partialThinking === 'string' ? partialThinking : String(partialThinking || '');
        patch({
          status: fullContent ? 'streaming' : 'thinking',
          thinking: fullThinking || undefined,
        });
      };

      const chatOptions = normalizeChatOptions
        ? normalizeChatOptions(profile?.chatOptions || localProfile?.chatOptions || {})
        : {};

      const answer = profile
        ? await streamCloud({
            ...profile,
            messages,
            chatOptions,
            signal,
            onToken,
            onThinking,
          })
        : await streamOllama({
            endpoint: localProfile.endpoint,
            model: localProfile.model,
            messages,
            chatOptions,
            signal,
            onToken,
            onThinking,
          });

      const finalText = String(answer || fullContent || '').trim() || tr('（模型未返回内容）', '(No output returned)');
      patch({ status: 'done', content: finalText, generationPhase: '' });
      return { ok: true, content: finalText };
    } catch (error) {
      if (signal?.aborted || error?.name === 'AbortError') {
        patch({
          status: 'stopped',
          content: fullContent || tr('已停止辩论。', 'Debate stopped.'),
          generationPhase: '',
        });
        return { ok: false, aborted: true, content: fullContent };
      }
      const errMsg = error?.message || String(error);
      patch({
        status: 'failed',
        content: fullContent || errMsg,
        error: errMsg,
        generationPhase: '',
      });
      return { ok: false, content: fullContent };
    }
  }

  async function submit() {
    if (drawBusy) {
      drawAbortRef.current?.abort();
      return;
    }
    const topic = String(draft || '').trim();
    if (!topic) return;

    const norm = normalizeDebateSettings(settings);
    const roles = resolveDebateRoles(norm, isZh);
    const availableModelValues = (models || []).map((m) => m.value).filter(Boolean);
    const validSelected = norm.models.filter((m) => availableModelValues.includes(m));
    const fallbackModel = model || availableModelValues[0] || '';

    if (!fallbackModel && !validSelected.length) {
      notify(tr('请先在设置中配置至少一个可用模型。', 'Configure at least one model in Settings first.'));
      return;
    }

    const assignedRoles = assignDebaterModels(roles, validSelected, fallbackModel);
    const judgeModel =
      norm.judgeModel && availableModelValues.includes(norm.judgeModel)
        ? norm.judgeModel
        : fallbackModel || assignedRoles[0]?.model || '';

    const canvasId = activeCanvasIdRef.current;
    const liveNodes = currentNodes();
    const parentNode = branchingFrom || null;

    // Determine anchor origin on canvas
    let origin = { x: 180, y: 200 };
    if (parentNode) {
      const parentSize = nodeSizes?.get?.(parentNode.id);
      const pw = parentSize?.width || parentNode.width || 360;
      origin = { x: (parentNode.x || 0) + pw + 90, y: parentNode.y || 0 };
    } else if (canvasRef?.current && viewportRef?.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const vp = viewportRef.current;
      const zoom = vp.zoom || 1;
      origin = {
        x: Math.round((rect.width * 0.18 - vp.x) / zoom),
        y: Math.round((rect.height * 0.45 - vp.y) / zoom),
      };
    }

    const layout = debateLayoutPositions({
      origin,
      debaterCount: assignedRoles.length,
      rounds: norm.rounds,
      hasRootTopicCard: !parentNode,
    });

    const maxOrder = liveNodes.reduce((acc, n) => Math.max(acc, Number(n.order || 0)), 0);
    let orderCursor = maxOrder + 1;
    const createdNodes = [];

    const topicNodeId = parentNode ? parentNode.id : makeId('debate-topic');
    if (!parentNode && layout.topicPos) {
      createdNodes.push({
        id: topicNodeId,
        type: 'thought',
        title: tr('辩论议题', 'Debate Topic'),
        content: topic,
        x: layout.topicPos.x,
        y: layout.topicPos.y,
        width: 340,
        order: orderCursor++,
        status: 'done',
        tags: [tr('辩论', 'Debate')],
      });
    }

    const r1Cards = assignedRoles.map((role, idx) => {
      const id = makeId(`debate-r1-${idx + 1}`);
      const { cloud: pCloud, local: pLocal } = resolveModelProfile(role.model, cloudProfiles, localProfiles);
      const displayModel = pCloud?.model || pLocal?.model || role.model;
      const card = {
        id,
        type: 'conversation',
        parentId: topicNodeId,
        title: `${role.name}${norm.rounds === 2 ? (isZh ? ' · 第 1 轮' : ' · R1') : ''}`,
        prompt: topic,
        content: '',
        model: displayModel,
        modelValue: role.model,
        color: role.color || '',
        x: layout.round1[idx].x,
        y: layout.round1[idx].y,
        width: 360,
        order: orderCursor++,
        status: 'queued',
        generationPhase: tr('等待开辩…', 'Waiting to debate…'),
        tags: [role.name],
      };
      createdNodes.push(card);
      return { id, role, card };
    });

    const r2Cards =
      norm.rounds === 2
        ? assignedRoles.map((role, idx) => {
            const id = makeId(`debate-r2-${idx + 1}`);
            const { cloud: pCloud, local: pLocal } = resolveModelProfile(role.model, cloudProfiles, localProfiles);
            const displayModel = pCloud?.model || pLocal?.model || role.model;
            const peerR1Ids = r1Cards.filter((_, j) => j !== idx).map((item) => item.id);
            const card = {
              id,
              type: 'conversation',
              parentId: r1Cards[idx].id,
              relations: peerR1Ids.map((targetId) => ({ targetId, type: 'reference' })),
              title: `${role.name}${isZh ? ' · 第 2 轮反驳' : ' · R2 Rebuttal'}`,
              prompt: isZh ? `第 2 轮交叉反驳：${topic}` : `Round 2 rebuttal: ${topic}`,
              content: '',
              model: displayModel,
              modelValue: role.model,
              color: role.color || '',
              x: layout.round2[idx].x,
              y: layout.round2[idx].y,
              width: 360,
              order: orderCursor++,
              status: 'queued',
              generationPhase: tr('等待第 1 轮结束…', 'Waiting for Round 1…'),
              tags: [role.name, tr('反驳', 'Rebuttal')],
            };
            createdNodes.push(card);
            return { id, role, card };
          })
        : [];

    const finalRoundCards = norm.rounds === 2 ? r2Cards : r1Cards;
    const judgeId = makeId('debate-judge');
    const { cloud: jCloud, local: jLocal } = resolveModelProfile(judgeModel, cloudProfiles, localProfiles);
    const judgeDisplayModel = jCloud?.model || jLocal?.model || judgeModel;
    const judgeCard = {
      id: judgeId,
      type: 'conversation',
      parentId: finalRoundCards[0].id,
      extraParentIds: finalRoundCards.slice(1).map((c) => c.id),
      title: tr('裁决汇总 · 综合结论', 'Judge Verdict · Synthesis'),
      prompt: isZh ? `综合裁决：${topic}` : `Synthesis verdict: ${topic}`,
      content: '',
      model: judgeDisplayModel,
      modelValue: judgeModel,
      color: '#f5efff',
      x: layout.judgePos.x,
      y: layout.judgePos.y,
      width: 380,
      order: orderCursor++,
      status: 'queued',
      generationPhase: tr('等待各方辩论完成…', 'Waiting for debaters to finish…'),
      tags: [tr('裁决', 'Verdict')],
    };
    createdNodes.push(judgeCard);

    if (norm.wrapInGroup) {
      const groupTitle = `${tr('辩论擂台', 'Debate Arena')} · ${topic.slice(0, 22)}${topic.length > 22 ? '…' : ''}`;
      createdNodes.unshift({
        id: makeId('debate-group'),
        type: 'group',
        title: groupTitle,
        content: '',
        color: '#f5efff',
        borderStyle: 'dashed',
        x: layout.groupRect.x,
        y: layout.groupRect.y,
        manualWidth: layout.groupRect.width,
        manualHeight: layout.groupRect.height,
        order: maxOrder + 0.5,
      });
    }

    const parentContext = parentNode
      ? contextMessages(liveNodes, parentNode.id, '', [], []).filter((m) => m.role !== 'system')
      : [];

    beginHistory();
    setNodes((items) => [...items, ...createdNodes]);
    setSelectedId(judgeId);
    setSelectedIds(new Set([judgeId]));
    setNewNodeId(r1Cards[0].id);
    setDraft('');
    closeBranch?.();
    setRootComposerOpen?.(false);
    endHistory();

    window.setTimeout(() => fitViewRef?.current?.(), 60);

    const controller = new AbortController();
    drawAbortRef.current = controller;
    setDrawBusy(true);
    notify(
      tr(
        '辩论已开场：{0} 位辩手正在并行陈述…',
        'Debate started: {0} debaters are responding in parallel…',
      ).replace('{0}', String(r1Cards.length)),
    );

    try {
      // Round 1 — parallel streaming
      const r1Results = await Promise.all(
        r1Cards.map(async ({ id, role }) => {
          const messages = buildDebaterMessages({
            topic,
            role,
            round: 1,
            parentContext,
            isZh,
          });
          const res = await streamIntoCard({
            canvasId,
            nodeId: id,
            modelVal: role.model,
            messages,
            signal: controller.signal,
          });
          return { id, roleName: role.name, model: role.model, ...res };
        }),
      );

      if (controller.signal.aborted) return;

      // Round 2 — cross-rebuttal (optional)
      let r2Results = [];
      if (norm.rounds === 2 && r2Cards.length) {
        notify(tr('第 1 轮完成，进入第 2 轮交叉反驳…', 'Round 1 done. Starting Round 2 cross-rebuttal…'));
        r2Results = await Promise.all(
          r2Cards.map(async ({ id, role }, idx) => {
            const peerArguments = r1Results.filter((_, j) => j !== idx && r1Results[j].content);
            const messages = buildDebaterMessages({
              topic,
              role,
              round: 2,
              peerArguments,
              parentContext,
              isZh,
            });
            const res = await streamIntoCard({
              canvasId,
              nodeId: id,
              modelVal: role.model,
              messages,
              signal: controller.signal,
            });
            return { id, roleName: role.name, model: role.model, ...res };
          }),
        );
      }

      if (controller.signal.aborted) return;

      // Final Judge Verdict
      notify(tr('各方辩论完成，裁决官正在综合研判…', 'Debaters finished. Judge is synthesizing the verdict…'));
      const judgeMessages = buildJudgeMessages({
        topic,
        round1Entries: r1Results.filter((r) => r.content),
        round2Entries: r2Results.filter((r) => r.content),
        parentContext,
        isZh,
      });
      await streamIntoCard({
        canvasId,
        nodeId: judgeId,
        modelVal: judgeModel,
        messages: judgeMessages,
        signal: controller.signal,
      });

      if (!controller.signal.aborted) {
        notify(tr('辩论与裁决已完成', 'Debate and verdict complete'));
      }
    } finally {
      if (drawAbortRef.current === controller) drawAbortRef.current = null;
      setDrawBusy(false);
    }
  }

  function toggleDebateModel(modelValue) {
    setSettings((cur) => {
      const next = new Set(cur.models || []);
      if (next.has(modelValue)) next.delete(modelValue);
      else next.add(modelValue);
      return normalizeDebateSettings({ ...cur, models: [...next] });
    });
  }

  function updateCustomRole(index, patch) {
    setSettings((cur) => {
      const roles = [...(cur.customRoles || [])];
      roles[index] = { ...roles[index], ...patch };
      return normalizeDebateSettings({ ...cur, customRoles: roles });
    });
  }

  function addCustomRole() {
    setSettings((cur) => {
      if ((cur.customRoles || []).length >= 4) return cur;
      const idx = (cur.customRoles || []).length + 1;
      return normalizeDebateSettings({
        ...cur,
        customRoles: [
          ...(cur.customRoles || []),
          {
            id: `custom-${Date.now()}`,
            name: tr('新视角 {0}', 'Perspective {0}').replace('{0}', String(idx)),
            prompt: '',
            color: 'sky',
          },
        ],
      });
    });
  }

  function removeCustomRole(index) {
    setSettings((cur) => {
      if ((cur.customRoles || []).length <= 2) return cur;
      return normalizeDebateSettings({
        ...cur,
        customRoles: cur.customRoles.filter((_, i) => i !== index),
      });
    });
  }

  function renderSettings() {
    const norm = normalizeDebateSettings(settings);
    const activeRoles = resolveDebateRoles(norm, isZh);
    const availableModelValues = (models || []).map((m) => m.value).filter(Boolean);
    const assignedPreview = assignDebaterModels(
      activeRoles,
      norm.models.filter((m) => availableModelValues.includes(m)),
      model || availableModelValues[0] || '',
    );

    return (
      <Page
        title={tr('多模型辩论擂台', 'AI Debate Arena')}
        description={tr(
          '输入框选择「辩论」模式，让多个立场或不同模型围绕同一议题并行交锋，并自动汇合生成裁决卡。',
          'Choose "Debate" in the composer to pit multiple stances or models against each other and synthesize a verdict card.',
        )}
      >
        <Group
          title={tr('辩论阵容模板', 'Debate presets')}
          hint={tr('选择辩手的视角分工，或自定义 2–4 个角色。', 'Choose how debaters divide perspectives, or customize 2–4 roles.')}
        >
          <div className="dbt-presets" role="radiogroup" aria-label={tr('辩论阵容模板', 'Debate presets')}>
            {DEBATE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={norm.preset === preset.id}
                className={`dbt-preset-card ${norm.preset === preset.id ? 'active' : ''}`}
                onClick={() => setSettings((cur) => normalizeDebateSettings({ ...cur, preset: preset.id }))}
              >
                <strong>{isZh ? preset.labelZh : preset.labelEn}</strong>
                <small>{isZh ? preset.descZh : preset.descEn}</small>
              </button>
            ))}
            <button
              type="button"
              role="radio"
              aria-checked={norm.preset === 'custom'}
              className={`dbt-preset-card ${norm.preset === 'custom' ? 'active' : ''}`}
              onClick={() => setSettings((cur) => normalizeDebateSettings({ ...cur, preset: 'custom' }))}
            >
              <strong>{tr('自定义角色', 'Custom roles')}</strong>
              <small>{tr('自由设定 2–4 位辩手的名称与立场提示', 'Define 2–4 custom debater names and stances')}</small>
            </button>
          </div>

          <div className="dbt-role-preview">
            {assignedPreview.map((r) => {
              const friendly = (models || []).find((m) => m.value === r.model)?.label || r.model;
              return (
                <span key={r.id} className="dbt-role-pill">
                  <span>{r.name}</span>
                  {friendly && <em>· {friendly}</em>}
                </span>
              );
            })}
          </div>
        </Group>

        {norm.preset === 'custom' && (
          <Group title={tr('自定义辩手', 'Custom debaters')}>
            <div className="dbt-roles-list">
              {norm.customRoles.map((role, idx) => (
                <div key={role.id} className="dbt-role-editor">
                  <Input
                    value={role.name}
                    placeholder={tr('角色名', 'Role name')}
                    onChange={(e) => updateCustomRole(idx, { name: e.target.value })}
                  />
                  <Input
                    value={role.prompt}
                    placeholder={tr('立场或评审角度说明…', 'Stance or review perspective…')}
                    onChange={(e) => updateCustomRole(idx, { prompt: e.target.value })}
                  />
                  <Select
                    value={role.color || ''}
                    onChange={(e) => updateCustomRole(idx, { color: e.target.value })}
                  >
                    <option value="">{tr('默认色', 'Default')}</option>
                    <option value="#edf7f1">{tr('薄荷绿', 'Mint')}</option>
                    <option value="#eef6ff">{tr('天空蓝', 'Sky')}</option>
                    <option value="#fff4dc">{tr('琥珀黄', 'Amber')}</option>
                    <option value="#fff0f0">{tr('珊瑚红', 'Coral')}</option>
                    <option value="#f5efff">{tr('紫罗兰', 'Violet')}</option>
                  </Select>
                  <Button
                    className="small danger"
                    disabled={norm.customRoles.length <= 2}
                    onClick={() => removeCustomRole(idx)}
                  >
                    {tr('移除', 'Remove')}
                  </Button>
                </div>
              ))}
            </div>
            {norm.customRoles.length < 4 && (
              <div style={{ marginTop: 8 }}>
                <Button className="small" onClick={addCustomRole}>
                  {tr('添加辩手', 'Add debater')}
                </Button>
              </div>
            )}
          </Group>
        )}

        <Group
          title={tr('赛制与模型分配', 'Format & model assignment')}
          hint={tr(
            '勾选多个模型可实现真正的多模型同台辩论；未勾选时默认全部使用当前选中模型。',
            'Select multiple models for cross-model debates; if none are checked, all debaters use the active model.',
          )}
        >
          <Fields>
            <Field label={tr('辩论轮次', 'Debate rounds')}>
              <Select
                value={String(norm.rounds)}
                onChange={(e) => setSettings((cur) => normalizeDebateSettings({ ...cur, rounds: Number(e.target.value) }))}
              >
                <option value="1">{tr('1 轮（并行陈述 → 裁决汇总）', '1 round (Parallel arguments → Verdict)')}</option>
                <option value="2">{tr('2 轮（陈述 → 交叉反驳 → 裁决汇总）', '2 rounds (Arguments → Cross-rebuttal → Verdict)')}</option>
              </Select>
            </Field>
            <Field label={tr('裁决官模型', 'Judge model')}>
              <Select
                value={norm.judgeModel}
                onChange={(e) => setSettings((cur) => normalizeDebateSettings({ ...cur, judgeModel: e.target.value }))}
              >
                <option value="">{tr('跟随当前选中模型', 'Use current active model')}</option>
                {(models || []).map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label || m.value}
                  </option>
                ))}
              </Select>
            </Field>
          </Fields>

          <div className="sx-field span" role="group" aria-label={tr('参战模型（可选多选）', 'Participating models (optional multi-select)')}>
            <span>{tr('参战模型（按顺序分配给各位辩手）', 'Participating models (assigned across debaters)')}</span>
            <div className="dbt-models-grid">
              {(models || []).length ? (
                models.map((m) => {
                  const picked = norm.models.includes(m.value);
                  return (
                    <button
                      key={m.value}
                      type="button"
                      aria-pressed={picked}
                      className={`dbt-model-chip ${picked ? 'selected' : ''}`}
                      onClick={() => toggleDebateModel(m.value)}
                    >
                      <span>{picked ? '✓' : '+'}</span>
                      <span>{m.label || m.value}</span>
                    </button>
                  );
                })
              ) : (
                <Status tone="idle">{tr('尚未配置模型', 'No models configured yet')}</Status>
              )}
            </div>
          </div>

          <Row
            title={tr('自动用分组框包住整场辩论', 'Wrap each debate in a group frame')}
            hint={tr('生成后用虚线分组框把议题、辩手与裁决卡归整在一起，方便整体拖动或折叠。', 'Groups the topic, debaters, and verdict inside a dashed frame so you can move or collapse them together.')}
          >
            <Switch
              checked={norm.wrapInGroup}
              onChange={(checked) => setSettings((cur) => normalizeDebateSettings({ ...cur, wrapInGroup: checked }))}
              label={tr('自动用分组框包住整场辩论', 'Wrap each debate in a group frame')}
            />
          </Row>
        </Group>
      </Page>
    );
  }

  function renderComposerControls() {
    if (!active) return null;
    const norm = normalizeDebateSettings(settings);
    const availableModelValues = (models || []).map((m) => m.value).filter(Boolean);
    const multiCount = norm.models.filter((m) => availableModelValues.includes(m)).length;
    return (
      <div className="dbt-composer-controls" onPointerDown={(e) => e.stopPropagation()}>
        <select
          className="dbt-inline-select"
          aria-label={tr('辩论阵容模板', 'Debate presets')}
          value={norm.preset}
          onChange={(e) => setSettings((cur) => normalizeDebateSettings({ ...cur, preset: e.target.value }))}
        >
          {DEBATE_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>{isZh ? p.labelZh : p.labelEn}</option>
          ))}
          <option value="custom">{tr('自定义角色', 'Custom roles')}</option>
        </select>
        <button
          type="button"
          className={`dbt-inline-pill ${norm.rounds === 2 ? 'active' : ''}`}
          title={tr('点击切换 1 轮或 2 轮交叉反驳', 'Click to toggle 1 round or 2-round cross-rebuttal')}
          onClick={() => setSettings((cur) => normalizeDebateSettings({ ...cur, rounds: cur.rounds === 2 ? 1 : 2 }))}
        >
          {norm.rounds === 2 ? tr('2 轮反驳', '2 rounds') : tr('1 轮陈述', '1 round')}
        </button>
        {openSettingsSection && (
          <button
            type="button"
            className={`dbt-inline-pill ${multiCount >= 2 ? 'active' : ''}`}
            onClick={() => openSettingsSection(DEBATE_MODE)}
          >
            {multiCount >= 2
              ? tr('多模型 ×{0}', 'Multi-model ×{0}').replace('{0}', String(multiCount))
              : tr('辩手配置', 'Configure')}
          </button>
        )}
      </div>
    );
  }

  return {
    enabled,
    active,
    busy: active && drawBusy,
    composerMode: enabled ? [DEBATE_MODE, tr('辩论', 'Debate')] : null,
    settingsSection: enabled ? { id: DEBATE_MODE, label: tr('辩论擂台', 'Debate Arena') } : null,
    placeholder: tr(
      '输入一个值得争辩的问题或决策，让多个立场/模型并行辩论并给出裁决…',
      'Enter a decision or topic to debate across multiple stances/models and synthesize a verdict…',
    ),
    submit,
    renderComposerControls,
    renderSettings,
  };
}
