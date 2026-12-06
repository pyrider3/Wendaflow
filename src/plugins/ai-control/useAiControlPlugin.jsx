// AI Control plugin (Plan A + Plan B):
// - Plan B (Built-in Canvas Controller): works everywhere (local + public web); uses your
//   configured model to create/edit/connect/recolor/group/arrange/rename/organize the canvas.
// - Plan A (External MCP / CLI Bridge): on local desktop, detects installed external AI
//   clients (Claude Code, Claude Desktop, Codex, Cursor, Antigravity, Windsurf), installs
//   the Wendaflow MCP server in one click, runs live bridge self-tests, and lets you pause
//   external remote control anytime.
import React, { useEffect, useState } from 'react';
import { LOCAL_PROXY_URL, PUBLIC_WEB } from '../../localProxy.js';
import { contextMessages, streamCloud, streamOllama } from '../../modelGateway';
import { resolveModelProfile } from '../../components/modelProfiles.mjs';
import { Page, Group, Row, Switch, Button, Status } from '../../components/settings/ui.jsx';
import { syncPluginsToServer } from '../registry.js';
import {
  buildControlPrompt,
  countStreamedActions,
  executeControlPlan,
  parseControlPlan,
} from './canvas-controller.mjs';
import './ai-control.css';

export const AI_CONTROL_MODE = 'ai-control';
const SETTINGS_KEY = 'wendaflow-ai-control-v1';

function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    return { confirmDelete: saved?.confirmDelete !== false };
  } catch {
    return { confirmDelete: true };
  }
}

export function useAiControlPlugin(app) {
  const {
    enabled,
    settingsOpen,
    settingsSection,
    closeSettings,
    nodeType,
    setNodeType,
    quickThought,
    draft,
    setDraft,
    drawBusy,
    setDrawBusy,
    drawAbortRef,
    model,
    cloudProfiles,
    localProfiles,
    normalizeChatOptions,
    notify,
    tr,
    text,
    nodes,
    nodeSizes,
    selectedIds,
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
    activeCanvasName,
    folders,
    renameActiveCanvas,
    moveActiveCanvasToFolder,
    autoLayout,
    askConfirm,
    generateResponse,
    focusNodeById,
    enabledPluginState,
  } = app;

  const [prefs, setPrefs] = useState(readSettings);
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(prefs));
    } catch {
      /* storage blocked */
    }
  }, [prefs]);

  const [mcpStatus, setMcpStatus] = useState({ loading: false, error: '', data: null });
  const [mcpBusyId, setMcpBusyId] = useState('');
  const [testState, setTestState] = useState({ tone: 'idle', text: '' });
  const [showJson, setShowJson] = useState(false);
  const [recentLog, setRecentLog] = useState([]);

  // Turning the plugin off while composer is in AI Control mode falls back to chat.
  useEffect(() => {
    if (!enabled && nodeType === AI_CONTROL_MODE) setNodeType('conversation');
  }, [enabled, nodeType]);

  const active = enabled && !quickThought && nodeType === AI_CONTROL_MODE;

  async function controlCall(path, body = {}, retried = false) {
    if (PUBLIC_WEB) {
      throw new Error(tr('公开网页版不支持本机 MCP / CLI 接入，请使用本机版本。', 'External MCP / CLI integration is only available in the local desktop version.'));
    }
    let response;
    try {
      response = await fetch(`${LOCAL_PROXY_URL}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error(
        tr(
          '无法连接本机服务（server.mjs，端口 4318）。请用 npm run app 启动，或另开终端运行 npm run proxy。',
          'Cannot reach the local service (server.mjs, port 4318). Start with npm run app, or run npm run proxy in another terminal.',
        ),
      );
    }
    const result = await response.json().catch(() => ({}));
    if (
      response.status === 403 &&
      result?.code === 'plugin_disabled' &&
      !retried &&
      enabled &&
      (await syncPluginsToServer(enabledPluginState || { [AI_CONTROL_MODE]: true }))
    ) {
      return controlCall(path, body, true);
    }
    if (!response.ok) throw new Error(result?.error || `HTTP ${response.status}`);
    return result;
  }

  async function refreshMcpStatus() {
    if (!enabled || PUBLIC_WEB) return;
    setMcpStatus((cur) => ({ ...cur, loading: true, error: '' }));
    try {
      const data = await controlCall('/ai-control/status');
      setMcpStatus({ loading: false, error: '', data });
    } catch (error) {
      setMcpStatus({ loading: false, error: error.message, data: null });
    }
  }

  useEffect(() => {
    if (enabled && !PUBLIC_WEB && settingsOpen && settingsSection === AI_CONTROL_MODE) {
      void refreshMcpStatus();
    }
  }, [enabled, settingsOpen, settingsSection]);

  async function toggleExternalAccess(allowExternal) {
    setMcpBusyId('__access__');
    try {
      const data = await controlCall('/ai-control/access', { allowExternal });
      setMcpStatus({ loading: false, error: '', data });
      notify(
        allowExternal
          ? tr('已允许本机外部 AI（MCP / CLI）操控画布。', 'External local AI (MCP / CLI) control enabled.')
          : tr('已暂停本机外部 AI（MCP / CLI）操控。', 'External local AI (MCP / CLI) control paused.'),
      );
    } catch (error) {
      notify(tr(`切换外部操控失败：${error.message}`, `Could not update external access: ${error.message}`));
    } finally {
      setMcpBusyId('');
    }
  }

  async function installClient(client) {
    setMcpBusyId(client.id);
    try {
      const res = await controlCall('/ai-control/install', { clientId: client.id });
      if (res.status) setMcpStatus({ loading: false, error: '', data: res.status });
      notify(
        tr(
          `已将 Wendaflow 写入 ${client.name} 配置，重启或刷新该客户端后即可使用。`,
          `Configured Wendaflow for ${client.name}. Restart or reload that client to start using it.`,
        ),
      );
    } catch (error) {
      notify(tr(`接入 ${client.name} 失败：${error.message}`, `Failed to configure ${client.name}: ${error.message}`));
    } finally {
      setMcpBusyId('');
    }
  }

  async function uninstallClient(client) {
    setMcpBusyId(client.id);
    try {
      const res = await controlCall('/ai-control/uninstall', { clientId: client.id });
      if (res.status) setMcpStatus({ loading: false, error: '', data: res.status });
      notify(tr(`已从 ${client.name} 移除 Wendaflow MCP 配置。`, `Removed Wendaflow MCP config from ${client.name}.`));
    } catch (error) {
      notify(tr(`移除失败：${error.message}`, `Could not remove config: ${error.message}`));
    } finally {
      setMcpBusyId('');
    }
  }

  async function runBridgeTest() {
    setTestState({ tone: 'busy', text: tr('正在检测外部 AI 操控接口…', 'Testing external AI bridge…') });
    try {
      const res = await controlCall('/ai-control/test');
      const liveText = res.live
        ? tr('实时画布同步已连接', 'live canvas sync connected')
        : tr('当前无活动标签页', 'no live tab connected');
      setTestState({
        tone: 'ok',
        text: tr(
          `接口正常 · ${liveText} · 检测到 ${res.canvasCount} 张本地画布`,
          `Bridge healthy · ${liveText} · ${res.canvasCount} local canvases detected`,
        ),
      });
    } catch (error) {
      setTestState({ tone: 'warn', text: error.message });
    }
  }

  function copySnippet(value, label) {
    if (!value) return;
    navigator.clipboard?.writeText(value).then(
      () => notify(tr(`已复制 ${label}。`, `Copied ${label}.`)),
      () => notify(tr('复制失败，请手动复制。', 'Copy failed; please copy manually.')),
    );
  }

  function tryExamplePrompt(example) {
    setNodeType(AI_CONTROL_MODE);
    setDraft(example);
    closeSettings?.();
    if (!branchingFrom) setRootComposerOpen?.(true);
    window.setTimeout(() => document.querySelector('.composer textarea')?.focus(), 120);
  }

  // Plan B: Built-in AI Canvas Controller
  async function submit() {
    const request = draft.trim();
    if (drawBusy) {
      drawAbortRef.current?.abort();
      return;
    }
    if (!request) return;
    const { cloud: profile, local: localProfile } = resolveModelProfile(model, cloudProfiles, localProfiles);
    if (!profile && !localProfile) {
      notify(tr('请先在设置 → 模型连接中添加并选择一个模型', 'Add and select a model in Settings → Model connections first'));
      return;
    }
    if (profile && !profile.apiKey) {
      notify(tr(`尚未填写 ${profile.name} 的 API 密钥`, `Missing API key for ${profile.name}`));
      return;
    }

    setDrawBusy(true);
    const controller = new AbortController();
    drawAbortRef.current = controller;
    notify(tr('AI 正在规划画布操作……', 'AI is planning canvas actions…'));

    try {
      const list = typeof currentNodes === 'function' ? currentNodes() : nodes;
      const promptText = buildControlPrompt({
        request,
        canvasName: activeCanvasName || '',
        nodes: list,
        selectedIds,
        focusNodeId: branchingFrom || null,
        folders: folders || [],
        nodeSizes,
      });
      const messages = contextMessages([], null, promptText, [], []);
      const chatOptions = normalizeChatOptions(profile?.chatOptions || localProfile?.chatOptions || {});
      let buffer = '';
      let lastReportedCount = 0;

      const onToken = (partial) => {
        buffer = partial;
        const count = countStreamedActions(partial);
        if (count > lastReportedCount) {
          lastReportedCount = count;
          notify(tr(`AI 正在规划画布操作（已生成 ${count} 步）……`, `AI is planning canvas actions (${count} steps)…`));
        }
      };

      const answer = profile
        ? await streamCloud({ ...profile, messages, chatOptions, signal: controller.signal, onToken })
        : await streamOllama({
            endpoint: localProfile.endpoint,
            model: localProfile.model,
            messages,
            chatOptions,
            signal: controller.signal,
            onToken,
          });

      const plan = parseControlPlan(answer || buffer);

      if (plan.deleteCount > 0 && prefs.confirmDelete && typeof askConfirm === 'function') {
        const choice = await askConfirm({
          title: tr('确认让 AI 删除卡片？', 'Allow AI to delete cards?'),
          message: tr(
            `本次操作包含删除 ${plan.deleteCount} 张卡片${plan.summary ? `（${plan.summary}）` : ''}。执行后仍可按 Ctrl+Z 撤销。`,
            `This plan deletes ${plan.deleteCount} cards${plan.summary ? ` (${plan.summary})` : ''}. You can still undo with Ctrl+Z.`,
          ),
          actions: [
            { id: 'cancel', label: tr('取消', 'Cancel') },
            { id: 'confirm', label: tr('确认执行', 'Run actions'), kind: 'danger' },
          ],
        });
        if (choice !== 'confirm') {
          notify(tr('已取消本次 AI 画布操作。', 'Cancelled AI canvas actions.'));
          return;
        }
      }

      const freshNodes = typeof currentNodes === 'function' ? currentNodes() : nodes;
      const rect = canvasRef.current?.getBoundingClientRect();
      const view = viewportRef.current;
      const origin = rect && view?.zoom
        ? { x: Math.round((rect.width / 2 - view.x) / view.zoom - 120), y: Math.round((rect.height / 2 - view.y) / view.zoom - 60) }
        : { x: 220, y: 220 };

      const result = executeControlPlan({
        nodes: freshNodes,
        nodeSizes,
        plan,
        origin,
        stamp: Date.now(),
        author: tr('AI 助手', 'AI Assistant'),
        model: profile?.model || localProfile?.model || null,
        modelValue: model,
      });

      const canvasId = activeCanvasIdRef.current;
      const changedNodes = result.nodes !== freshNodes;
      if (changedNodes) {
        beginHistory();
        setNodes(result.nodes);
        endHistory();
      }

      if (result.renameCanvas) renameActiveCanvas?.(result.renameCanvas);
      if (result.moveToFolder) moveActiveCanvasToFolder?.(result.moveToFolder);

      const nextFocusIds = result.selectedIds || (result.createdIds.length ? result.createdIds : null);
      if (nextFocusIds?.length) {
        setSelectedIds(new Set(nextFocusIds));
        setSelectedId(nextFocusIds[0]);
        if (result.createdIds.length) {
          setNewNodeId(result.createdIds.at(-1));
          window.setTimeout(() => setNewNodeId(null), 520);
        }
      }

      if (result.arrange) {
        window.setTimeout(() => autoLayout?.(), 40);
      } else if (result.selectedIds?.length === 1 && typeof focusNodeById === 'function') {
        window.setTimeout(() => focusNodeById(result.selectedIds[0]), 60);
      } else if (result.createdIds.length >= 2) {
        window.setTimeout(() => fitViewRef.current?.(), 160);
      }

      // Kick off real streaming answers for any ask_branch cards created by AI.
      if (result.askCards.length && typeof generateResponse === 'function') {
        const snapshot = result.nodes;
        for (const askCard of result.askCards) {
          void generateResponse(askCard.id, model, snapshot, askCard.parentId, askCard.prompt, [], [], canvasId, []);
        }
      }

      setDraft('');
      setRootComposerOpen?.(false);
      if (branchingFrom) closeBranch();

      const summaryText =
        result.summary ||
        tr(`已执行 ${plan.actions.length} 项画布操作`, `Executed ${plan.actions.length} canvas actions`);
      setRecentLog((cur) => [{ id: Date.now(), summary: summaryText, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }, ...cur].slice(0, 8));
      notify(tr(`${summaryText}（可按 Ctrl+Z 撤销）`, `${summaryText} (Ctrl+Z to undo)`));
    } catch (error) {
      if (error?.name === 'AbortError') {
        notify(tr('已停止 AI 画布操作。', 'Stopped AI canvas control.'));
      } else {
        notify(tr(`AI 操控失败：${error.message}`, `AI control failed: ${error.message}`));
      }
    } finally {
      setDrawBusy(false);
      drawAbortRef.current = null;
    }
  }

  function renderSettings() {
    if (!enabled) return null;
    const status = mcpStatus.data;
    const clients = status?.clients
      ? [...status.clients].sort((a, b) => Number(b.configured) - Number(a.configured) || Number(b.installed) - Number(a.installed))
      : [];
    const examples = [
      tr('把选中的卡片按主题建两个分组框并自动排版', 'Group the selected cards into two themed frames and auto-arrange'),
      tr('从当前画布总结出 3 条行动项卡片并用晴空色高亮', 'Summarize 3 action-item cards from this canvas highlighted in sky blue'),
      tr('整理整个画布并重命名为「产品规划」', 'Tidy the whole canvas layout and rename it to “Product Plan”'),
    ];

    return (
      <Page
        title={tr('AI 操控', 'AI Control')}
        description={tr(
          '内置画布助手可直接使用当前模型操作画布（新建/编辑/分组/连线/配色/排版/归档）；本机版还支持一键把 Wendaflow MCP 接入外部 AI 客户端。',
          'Use the built-in canvas controller with your configured model to edit, group, color, arrange, and organize cards; on desktop, also connect external AI clients via MCP in one click.',
        )}
      >
        <Group
          title={tr('内置画布助手', 'Built-in canvas controller')}
          hint={tr(
            '在输入框切换到“AI 操控”模式，用自然语言直接操作当前画布；每次操作都支持 Ctrl+Z 一键撤销。',
            'Switch the composer to “AI Control” to manipulate the current canvas with natural language; every batch is undoable with Ctrl+Z.',
          )}
        >
          <Row
            title={tr('删除卡片前先确认', 'Confirm before deleting cards')}
            hint={tr('当 AI 计划删除画布上的卡片时弹窗确认，避免误删。', 'Ask for confirmation when an AI plan includes deleting cards.')}
          >
            <Switch
              checked={prefs.confirmDelete}
              onChange={(value) => setPrefs((cur) => ({ ...cur, confirmDelete: value }))}
              label={tr('删除卡片前先确认', 'Confirm before deleting cards')}
              onLabel={text('enabled')}
              offLabel={text('disabled')}
            />
          </Row>
          <div className="aic-examples">
            {examples.map((sample) => (
              <button key={sample} type="button" className="aic-example" onClick={() => tryExamplePrompt(sample)}>
                {sample}
              </button>
            ))}
          </div>
          {recentLog.length > 0 && (
            <div className="aic-log">
              {recentLog.map((item) => (
                <div key={item.id} className="aic-log-item">
                  <span>{item.summary}</span>
                  <time>{item.time}</time>
                </div>
              ))}
            </div>
          )}
        </Group>

        <Group
          title={tr('外部 AI 一键接入（MCP / CLI）', 'External AI one-click setup (MCP / CLI)')}
          hint={
            PUBLIC_WEB
              ? tr(
                  '公开网页版仅支持上方的内置画布助手；连接 Claude Code / Codex / Cursor 等本机外部 AI 需要使用本机版本。',
                  'Only the built-in canvas controller runs on the public web version; connecting external local AI clients requires the local desktop version.',
                )
              : tr(
                  '自动检测本机已安装的 AI 客户端并一键写入 Wendaflow MCP 配置（修改前自动备份原配置文件）。',
                  'Detects installed AI clients on this computer and writes the Wendaflow MCP entry in one click (automatically backs up existing configs).',
                )
          }
          action={
            !PUBLIC_WEB && (
              <Button className="small" onClick={refreshMcpStatus} disabled={mcpStatus.loading}>
                {tr('刷新检测', 'Refresh')}
              </Button>
            )
          }
        >
          {!PUBLIC_WEB && (
            <>
              <Row
                title={tr('允许外部 AI 操控画布', 'Allow external AI control')}
                hint={tr(
                  '关闭后本机 /agent-api/v1 接口将立即拒绝所有外部 MCP / CLI 请求。',
                  'When turned off, the local /agent-api/v1 endpoint immediately rejects all external MCP / CLI requests.',
                )}
              >
                <Switch
                  checked={status ? status.externalAllowed : true}
                  onChange={(value) => void toggleExternalAccess(value)}
                  label={tr('允许外部 AI 操控画布', 'Allow external AI control')}
                  onLabel={text('enabled')}
                  offLabel={text('disabled')}
                />
              </Row>

              {mcpStatus.error && (
                <div className="sx-actionbar">
                  <Status tone="warn">{mcpStatus.error}</Status>
                </div>
              )}

              {clients.length > 0 && (
                <div className="aic-clients">
                  {clients.map((client) => {
                    const busy = mcpBusyId === client.id;
                    return (
                      <div key={client.id} className="aic-client">
                        <div className="aic-client-info">
                          <div className="aic-client-title">
                            <strong>{client.name}</strong>
                            {client.configured && !client.outdated && (
                              <span className="aic-badge ok">{tr('已接入', 'Connected')}</span>
                            )}
                            {client.configured && client.outdated && (
                              <span className="aic-badge warn">{tr('路径已变更', 'Needs update')}</span>
                            )}
                            {!client.configured && client.installed && (
                              <span className="aic-badge">{tr('已检测到', 'Detected')}</span>
                            )}
                            {!client.configured && !client.installed && (
                              <span className="aic-badge">{tr('未检测到', 'Not detected')}</span>
                            )}
                          </div>
                          <span className="aic-client-path" title={client.configPath}>
                            {client.configPath}
                          </span>
                        </div>
                        <div className="aic-client-actions">
                          {(!client.configured || client.outdated) && (
                            <Button
                              kind={client.installed ? 'primary' : 'default'}
                              className="small"
                              disabled={busy}
                              onClick={() => void installClient(client)}
                            >
                              {client.outdated ? tr('更新配置', 'Update') : tr('一键接入', 'Install')}
                            </Button>
                          )}
                          {client.configured && (
                            <Button className="small danger" disabled={busy} onClick={() => void uninstallClient(client)}>
                              {tr('移除', 'Remove')}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {status && (
                <>
                  <div className="aic-snippets">
                    <Button className="small" onClick={() => copySnippet(status.mcpJson, 'MCP JSON')}>
                      {tr('复制 MCP JSON', 'Copy MCP JSON')}
                    </Button>
                    <Button className="small" onClick={() => copySnippet(status.claudeAddCmd, tr('Claude 命令', 'Claude command'))}>
                      {tr('复制 Claude 命令', 'Copy Claude command')}
                    </Button>
                    <Button className="small" onClick={() => copySnippet(status.cliExample, tr('CLI 示例', 'CLI command'))}>
                      {tr('复制 CLI 示例', 'Copy CLI command')}
                    </Button>
                    <Button className="small ghost" onClick={() => setShowJson((v) => !v)}>
                      {showJson ? tr('收起配置预览', 'Hide JSON') : tr('查看配置预览', 'Preview JSON')}
                    </Button>
                  </div>
                  {showJson && <pre className="aic-code">{status.mcpJson}</pre>}
                </>
              )}

              <div className="sx-actionbar">
                <Status tone={testState.tone}>
                  {testState.text ||
                    (status?.agentApiRunning
                      ? tr('本机操控接口运行中', 'Local control bridge running')
                      : tr('点击右侧测试接口状态', 'Run a self-test to verify the bridge'))}
                </Status>
                <Button kind="primary" onClick={() => void runBridgeTest()}>
                  {tr('一键自检', 'Self-test')}
                </Button>
              </div>
            </>
          )}
        </Group>
      </Page>
    );
  }

  return {
    enabled,
    active,
    busy: active && drawBusy,
    composerMode: enabled ? [AI_CONTROL_MODE, tr('AI 操控', 'AI Control')] : null,
    settingsSection: enabled ? { id: AI_CONTROL_MODE, label: tr('AI 操控', 'AI Control') } : null,
    placeholder: tr(
      '直接命令 AI 操控画布，例如：把选中卡片分成两组并自动排版、标红关键结论、重命名画布……',
      'Tell AI how to edit the canvas, e.g. group selected cards into two frames, highlight key points, or tidy layout…',
    ),
    submit,
    renderSettings,
  };
}
