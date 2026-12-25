import React, { useEffect, useState } from "react";
import { LOCAL_PROXY_URL } from "../localProxy.js";
import { AGENT_IDS, AGENT_LABELS, AGENT_SHORT_LABELS, RUNNER_CURATED_MODELS } from "../agents/catalog.mjs";
import { Button, Field, Fields, Group, Input, Page, Row, Select, Status, Switch } from "./settings/ui.jsx";
import { PiAccountPanel } from "./PiAccountPanel.jsx";
import { PiResourcesPanel } from "./PiResourcesPanel.jsx";
import { PiModelOptions, PiThinkingOptions, parsePiSelection, piSelectionValue } from "./PiOptions.jsx";
import { RunnerMark } from "./ModelMenu.jsx";
import { useSlidingThumb } from "./useSlidingThumb.js";

function RunnerModelField({ runner, value, onChange, liveState, onReload, placeholder, tr }) {
  const liveModels = liveState?.models || [];
  const presets = liveModels.length ? liveModels : (RUNNER_CURATED_MODELS[runner] || []);
  const ids = new Set(presets.map((m) => m.id));
  const isCustom = Boolean(value) && !ids.has(value);
  const selectValue = isCustom ? "__custom__" : (value || "");

  return (
    <Field label={tr("模型", "Model")} span>
      <div className="ag-model-select-row">
        <Select
          value={selectValue}
          onChange={(e) => {
            const next = e.target.value;
            if (next === "__custom__") return;
            onChange(next);
          }}
        >
          <option value="">{tr("使用默认模型", "Use default model")}</option>
          {presets.map((m) => (
            <option key={m.id} value={m.id}>{m.label && m.label !== m.id ? `${m.label} (${m.id})` : m.id}</option>
          ))}
          {isCustom && <option value="__custom__">{`${tr("自定义模型", "Custom model")}: ${value}`}</option>}
        </Select>
        {onReload && (
          <Button onClick={() => onReload(runner, true)} disabled={liveState?.loading}>
            {liveState?.loading ? tr("读取中…", "Loading…") : tr("刷新模型", "Refresh models")}
          </Button>
        )}
      </div>
      <Input
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder || tr("或直接输入自定义模型 ID", "Or type a custom model ID")}
        spellCheck={false}
      />
      {liveState?.source === "live" && liveModels.length > 0 && (
        <span className="sx-hint">{tr("已从本机 CLI 读取 {0} 个可用模型。", "Loaded {0} live models from the local CLI.").replace("{0}", String(liveModels.length))}</span>
      )}
    </Field>
  );
}

export function AgentsPanel({
  initialRunner = "pi",
  enabled,
  onToggle,
  settings,
  onSettingChange,
  detection,
  onRedetect,
  piInfo,
  piLevels,
  piResources,
  onReloadPi,
  agentModels,
  onReloadAgentModels,
  systemNotifications,
  onSystemNotificationsChange,
  workspaceConfig,
  onSaveWorkspace,
  onPickWorkspace,
  tr,
}) {
  const hints = {
    pi: tr("随 Wendaflow 一起安装，直接使用 设置 → 模型连接 里的模型。也可以填写路径，改用你自己装的 Pi。", "Installed with Wendaflow and uses the models from Settings → Model connections. Enter a path to use your own Pi install instead."),
    antigravity: tr("Google Antigravity 命令行（agy），支持 Gemini / Claude 等模型与计划/自动编辑模式。", "Google Antigravity CLI (agy) with Gemini/Claude models, effort levels, and plan/auto modes."),
    cursor: tr("Grok Build / Cursor 命令行（自动检测 grok / cursor-agent / agent），支持多模型与自主编码。", "Grok Build / Cursor CLI (auto-detects grok, cursor-agent, or agent) for multi-model agentic coding."),
    codex: tr("OpenAI 的 Codex 命令行。", "OpenAI's Codex command line."),
    claude: tr("Anthropic 的 Claude Code 命令行。", "Anthropic's Claude Code command line."),
    deepseek: tr("DeepSeek Harness，需要 DeepSeek API 密钥。", "DeepSeek Harness; needs a DeepSeek API key."),
  };

  const [selectedRunner, setSelectedRunner] = useState(() => (AGENT_IDS.includes(initialRunner) ? initialRunner : "pi"));
  const [tab, setTab] = useState("config");
  const effectiveTab = selectedRunner !== "pi" && (tab === "account" || tab === "extensions") ? "config" : tab;
  const tabsThumb = useSlidingThumb(`${selectedRunner}:${effectiveTab}`);
  const set = (id) => (patch) => onSettingChange(id, patch);

  const [folderDraft, setFolderDraft] = useState("");
  const [folderError, setFolderError] = useState("");
  const applyFolder = async (value) => {
    const failure = await onSaveWorkspace(value);
    setFolderError(failure || "");
    if (!failure) setFolderDraft("");
  };

  const [allowRules, setAllowRules] = useState({});
  useEffect(() => {
    fetch(`${LOCAL_PROXY_URL}/agents/allow-rules`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then((response) => response.json()).then((result) => setAllowRules(result.rules || {})).catch(() => {});
  }, []);
  const removeRule = async (workspace, index) => {
    const response = await fetch(`${LOCAL_PROXY_URL}/agents/allow-rules/remove`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspace, index }) });
    const result = await response.json().catch(() => ({}));
    if (response.ok) setAllowRules(result.rules || {});
  };
  const ruleLabel = (rule) => (rule.tool === "files" ? tr("修改此目录内的文件", "Edit files inside this folder") : rule.exact !== undefined ? tr("命令（完全一致）：{0}", "Command (exact): {0}").replace("{0}", rule.exact) : tr("以 {0} 开头的命令", "Commands starting with {0}").replace("{0}", rule.prefix));
  const ruleEntries = Object.entries(allowRules).flatMap(([folder, rules]) => rules.map((rule) => ({ folder, rule })));

  const status = (id) => {
    const found = detection?.[id];
    if (!detection) return <Status tone="busy">{tr("正在检测…", "Detecting…")}</Status>;
    if (found?.installed) return <Status tone="ok">{found.version ? tr(`已安装 · ${found.version}`, `Installed · ${found.version}`) : tr("已安装", "Installed")}</Status>;
    return <Status tone="warn">{found?.error || tr("没有检测到", "Not found")}</Status>;
  };

  const fields = {
    pi: (o, update) => {
      const noThinking = piLevels?.levels?.length === 1 && piLevels.levels[0] === "off";
      return (
        <Fields>
          <Field label={tr("命令或完整路径", "Command or full path")} span>
            <Input value={o.command} onChange={(e) => update({ command: e.target.value })} onBlur={onRedetect} placeholder={tr("留空则使用内置的 Pi", "Leave empty to use the built-in Pi")} spellCheck={false} />
          </Field>
          <Field label={tr("模型", "Model")} span>
            <Select value={piSelectionValue(o)} onChange={(e) => update({ ...parsePiSelection(e.target.value), thinking: "" })}>
              <PiModelOptions info={piInfo} selection={piSelectionValue(o)} tr={tr} />
            </Select>
            {piInfo?.error && <span className="sx-hint">{tr("无法读取 Pi 的模型列表：{0}", "Could not load Pi's model list: {0}").replace("{0}", piInfo.error)} <Button onClick={onReloadPi}>{tr("重试", "Retry")}</Button></span>}
            {!piInfo && <span className="sx-hint">{tr("正在读取 Pi 的模型列表…", "Loading Pi's model list…")}</span>}
          </Field>
          <Field label={tr("思考强度", "Thinking level")}>
            <Select value={o.thinking || ""} disabled={noThinking} onChange={(e) => update({ thinking: e.target.value })}>
              <PiThinkingOptions levels={piLevels} current={o.model ? undefined : piInfo?.current?.thinkingLevel} tr={tr} />
            </Select>
            {noThinking && <span className="sx-hint">{tr("这个模型不支持思考", "This model does not support thinking")}</span>}
          </Field>
          <Field label={tr("权限", "Permissions")}>
            <Select value={o.permission || (o.readOnly ? "read" : "full")} onChange={(e) => update({ permission: e.target.value, readOnly: e.target.value === "read" })}>
              <option value="ask">{tr("执行前询问", "Ask before acting")}</option>
              <option value="full">{tr("完全信任", "Full trust")}</option>
              <option value="read">{tr("只读（读取与搜索）", "Read-only (read and search)")}</option>
            </Select>
            <span className="sx-hint">{tr("Pi 自己不会在执行前询问。选“执行前询问”后，Wendaflow 会在编辑、写入和运行命令前请你批准；“只读”只开放读取和搜索。", "Pi never asks before acting by itself. “Ask before acting” makes Wendaflow ask you before edits, writes and commands; “Read-only” offers only read and search.")}</span>
          </Field>
          <Field label={tr("保存会话", "Save sessions")} span>
            <Switch checked={o.saveSession !== false} onChange={(value) => update({ saveSession: value })} label={tr("保存会话", "Save sessions")} onLabel={tr("保存到 Pi，可继续和分叉", "Saved in Pi; can continue and fork")} offLabel={tr("不保存", "Not saved")} />
          </Field>
          <Field label={tr("额外参数", "Extra arguments")} span>
            <Input value={o.extraArgs} onChange={(e) => update({ extraArgs: e.target.value })} placeholder="--append-system-prompt ./notes.md" spellCheck={false} />
          </Field>
        </Fields>
      );
    },
    antigravity: (o, update) => (
      <Fields>
        <Field label={tr("命令或完整路径", "Command or full path")} span>
          <Input value={o.command || ""} onChange={(e) => update({ command: e.target.value })} onBlur={onRedetect} placeholder={tr("留空则自动查找 agy", "Leave empty to auto-detect agy")} spellCheck={false} />
        </Field>
        <RunnerModelField
          runner="antigravity"
          value={o.model || ""}
          onChange={(model) => update({ model })}
          liveState={agentModels?.antigravity}
          onReload={onReloadAgentModels}
          placeholder={tr("自定义模型 ID（留空使用默认）", "Custom model ID (leave empty for default)")}
          tr={tr}
        />
        <Field label={tr("推理强度", "Reasoning effort")}>
          <Select value={o.effort || "high"} onChange={(e) => update({ effort: e.target.value })}>
            <option value="low">{tr("低", "Low")}</option>
            <option value="medium">{tr("中", "Medium")}</option>
            <option value="high">{tr("高", "High")}</option>
            <option value="xhigh">{tr("极高", "XHigh")}</option>
            <option value="max">{tr("最高", "Max")}</option>
          </Select>
        </Field>
        <Field label={tr("执行模式", "Execution mode")}>
          <Select value={o.permissionMode || "auto"} onChange={(e) => update({ permissionMode: e.target.value })}>
            <option value="auto">{tr("自动", "Auto")}</option>
            <option value="accept-edits">{tr("自动接受编辑", "Accept edits")}</option>
            <option value="plan">{tr("规划（只读）", "Plan (read-only)")}</option>
            <option value="bypassPermissions">{tr("完全访问（跳过审批）", "Full access (skip approvals)")}</option>
          </Select>
        </Field>
        <Field label={tr("沙箱隔离", "Sandbox")} span>
          <Switch checked={!!o.sandbox} onChange={(value) => update({ sandbox: value })} label={tr("沙箱隔离", "Sandbox")} onLabel={tr("限制终端权限", "Terminal sandbox enabled")} offLabel={tr("已关闭", "Off")} />
        </Field>
      </Fields>
    ),
    cursor: (o, update) => (
      <Fields>
        <Field label={tr("命令或完整路径", "Command or full path")} span>
          <Input value={o.command || ""} onChange={(e) => update({ command: e.target.value })} onBlur={onRedetect} placeholder={tr("留空则自动查找 grok / cursor-agent / agent", "Leave empty to auto-detect grok / cursor-agent / agent")} spellCheck={false} />
        </Field>
        <RunnerModelField
          runner="cursor"
          value={o.model || ""}
          onChange={(model) => update({ model })}
          liveState={agentModels?.cursor}
          onReload={onReloadAgentModels}
          placeholder={tr("使用默认模型（如 grok-4.7）", "Use default model (e.g. grok-4.7)")}
          tr={tr}
        />
        <Field label={tr("执行模式", "Execution mode")} span>
          <Select value={o.permissionMode || "default"} onChange={(e) => update({ permissionMode: e.target.value })}>
            <option value="default">{tr("默认（完整工具）", "Default (full tools)")}</option>
            <option value="plan">{tr("规划（只读）", "Plan (read-only)")}</option>
            <option value="ask">{tr("问答（只读）", "Ask (read-only)")}</option>
            <option value="force">{tr("强制允许命令", "Force allow commands")}</option>
          </Select>
        </Field>
        <Field label={tr("API 密钥（可选）", "API key (optional)")} span>
          <Input type="password" value={o.apiKey || ""} onChange={(e) => update({ apiKey: e.target.value })} placeholder={tr("已通过终端登录则留空", "Leave empty if already logged in via CLI")} spellCheck={false} />
        </Field>
      </Fields>
    ),
    codex: (o, update) => (
      <Fields>
        <RunnerModelField
          runner="codex"
          value={o.model || ""}
          onChange={(model) => update({ model })}
          liveState={agentModels?.codex}
          onReload={onReloadAgentModels}
          tr={tr}
        />
        <Field label={tr("推理强度", "Reasoning effort")}>
          <Select value={o.reasoning} onChange={(e) => update({ reasoning: e.target.value })}>
            <option value="low">{tr("低", "Low")}</option><option value="medium">{tr("中", "Medium")}</option>
            <option value="high">{tr("高", "High")}</option><option value="xhigh">{tr("极高", "XHigh")}</option>
            <option value="max">{tr("最高", "Max")}</option>
          </Select>
        </Field>
        <Field label={tr("执行模式", "Execution mode")}>
          <Select value={o.accessMode} onChange={(e) => update({ accessMode: e.target.value })}>
            <option value="read-only">{tr("只读分析", "Read-only analysis")}</option>
            <option value="workspace-write">{tr("工作区可写", "Workspace write")}</option>
            <option value="auto-review">{tr("自动审查并执行", "Auto-review and execute")}</option>
            <option value="full-access">{tr("完全访问（跳过审批与沙箱）", "Full access (skip approvals and sandbox)")}</option>
          </Select>
        </Field>
      </Fields>
    ),
    claude: (o, update) => (
      <Fields>
        <RunnerModelField
          runner="claude"
          value={o.model || ""}
          onChange={(model) => update({ model })}
          liveState={agentModels?.claude}
          onReload={onReloadAgentModels}
          tr={tr}
        />
        <Field label={tr("思考强度", "Thinking level")}>
          <Select value={o.effort || "high"} onChange={(e) => update({ effort: e.target.value })}>
            <option value="low">{tr("低", "Low")}</option>
            <option value="medium">{tr("中", "Medium")}</option>
            <option value="high">{tr("高", "High")}</option>
            <option value="xhigh">{tr("极高", "XHigh")}</option>
            <option value="max">{tr("最高", "Max")}</option>
          </Select>
        </Field>
        <Field label={tr("权限模式", "Permission mode")}>
          <Select value={o.permissionMode} onChange={(e) => update({ permissionMode: e.target.value })}>
            <option value="default">{tr("默认", "Default")}</option><option value="plan">{tr("规划（只读）", "Plan (read-only)")}</option>
            <option value="acceptEdits">{tr("自动接受编辑", "Accept edits")}</option><option value="bypassPermissions">{tr("跳过权限", "Bypass permissions")}</option>
          </Select>
        </Field>
        <Field label={tr("最大轮数", "Maximum turns")} span>
          <Input type="number" min="1" max="200" value={o.maxTurns} onChange={(e) => update({ maxTurns: e.target.value })} placeholder={tr("不限制", "No limit")} />
        </Field>
      </Fields>
    ),
    deepseek: (o, update) => (
      <Fields>
        <Field label={tr("推理策略", "Reasoning strategy")}>
          <Select value={o.reasoning} onChange={(e) => update({ reasoning: e.target.value })}>
            <option value="low">{tr("低", "Low")}</option><option value="medium">{tr("中", "Medium")}</option>
            <option value="high">{tr("高", "High")}</option><option value="max">{tr("最高", "Max")}</option>
          </Select>
        </Field>
        <Field label={tr("深度思考", "Extended thinking")}>
          <Switch checked={!!o.thinking} onChange={(value) => update({ thinking: value })} label={tr("深度思考", "Extended thinking")} onLabel={tr("已开启", "On")} offLabel={tr("已关闭", "Off")} />
        </Field>
        <Field label={tr("API 密钥", "API key")} span>
          <span className="sx-hint">{tr("写在 ~/.dsh/.env 里的 DEEPSEEK_API_KEY=…，Wendaflow 不会读取它。", "Put DEEPSEEK_API_KEY=… in ~/.dsh/.env. Wendaflow never reads it.")}</span>
        </Field>
      </Fields>
    ),
  };

  const activeDetection = detection?.[selectedRunner];
  const isPi = selectedRunner === "pi";
  const isEnabled = enabled.includes(selectedRunner);
  const subTabs = isPi
    ? [
        ["config", tr("Pi 设置", "Pi settings")],
        ["account", tr("账号与用量", "Account and usage")],
        ["extensions", tr("扩展与技能", "Extensions and skills")],
        ["workspace", tr("目录与审批", "Folders and approvals")],
      ]
    : [
        ["config", tr("执行器设置", "Agent settings")],
        ["workspace", tr("目录与审批", "Folders and approvals")],
      ];

  const liveModelCount = selectedRunner === "pi"
    ? piInfo?.models?.length
    : (agentModels?.[selectedRunner]?.models?.length || (RUNNER_CURATED_MODELS[selectedRunner]?.length ?? null));

  return (
    <Page
      title={tr("行动模式", "Action mode")}
      description={tr("内置 Pi 开箱即用，同时支持 Antigravity、Grok Build (Cursor)、Codex、Claude Code 与 DeepSeek，可在行动模式工具栏随时一键切换。", "Built-in Pi works out of the box alongside Antigravity, Grok Build (Cursor), Codex, Claude Code, and DeepSeek—switch any agent directly from the Action toolbar.")}
    >
      <div className="ag-runner-grid" role="tablist" aria-label={tr("执行器", "Agent")}>
        {AGENT_IDS.map((id) => {
          const found = detection?.[id];
          const on = enabled.includes(id);
          const active = selectedRunner === id;
          const chipTone = found?.installed ? "ok" : detection ? "warn" : "busy";
          const chipLabel = id === "pi"
            ? tr("内置", "Built in")
            : found?.installed
              ? (on ? tr("已启用", "Enabled") : tr("已检测", "Detected"))
              : found?.appOnly ? tr("缺命令行版", "CLI missing") : detection ? tr("未安装", "Not installed") : tr("检测中", "Checking");
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`ag-runner-card ${active ? "selected" : ""} ${on ? "is-enabled" : ""}`}
              onClick={() => {
                setSelectedRunner(id);
                if (id !== "pi" && (tab === "account" || tab === "extensions")) setTab("config");
              }}
            >
              <span className="ag-runner-mark"><RunnerMark id={id} size="md" /></span>
              <span className="ag-runner-meta">
                <strong>{AGENT_SHORT_LABELS[id] || AGENT_LABELS[id]}</strong>
                <em className={`ag-runner-pill ${chipTone}`}>{chipLabel}</em>
              </span>
            </button>
          );
        })}
      </div>

      <section key={selectedRunner} className="ag-hero">
        <span className={`ag-logo ${isPi ? "" : "ag-logo-brand"}`} aria-hidden="true">
          <RunnerMark id={selectedRunner} size="lg" />
        </span>
        <div className="ag-hero-text">
          <strong>{AGENT_LABELS[selectedRunner]}</strong>
          <small>
            {isPi
              ? (activeDetection?.installed ? `${activeDetection.version || ""} · ${settings.pi?.command ? tr("你指定的 Pi", "Your own Pi") : tr("内置", "Built in")}` : detection ? tr("没有找到 Pi", "Pi not found") : tr("正在检测…", "Detecting…"))
              : (activeDetection?.installed ? `${activeDetection.version || tr("已安装", "Installed")}${activeDetection.path ? ` · ${activeDetection.path}` : ""}` : activeDetection?.appOnly ? tr("已找到 Antigravity 应用，还需要单独安装命令行版 agy。在终端运行：{0}", "The Antigravity app is installed, but its command line (agy) is a separate install. Run in Terminal: {0}").replace("{0}", "curl -fsSL https://antigravity.google/cli/install.sh | bash") : detection ? tr("没有检测到", "Not found") : tr("正在检测…", "Detecting…"))}
          </small>
        </div>
        {isPi ? (
          <div className="ag-stats">
            <span><b>{piInfo?.models?.length ?? "–"}</b>{tr("个模型", "models")}</span>
            <span><b>{piResources?.skills?.filter((item) => item.enabled !== false).length ?? "–"}</b>{tr("个技能", "skills")}</span>
            <span><b>{piResources?.mcp?.filter((item) => item.enabled !== false).length ?? "–"}</b>MCP</span>
          </div>
        ) : (
          <div className="ag-hero-actions">
            {liveModelCount ? (
              <div className="ag-stats ag-stats-compact">
                <span><b>{liveModelCount}</b>{tr("个模型", "models")}</span>
              </div>
            ) : null}
            <Switch
              checked={isEnabled}
              onChange={(value) => onToggle(selectedRunner, value)}
              label={tr(`启用 ${AGENT_LABELS[selectedRunner]}`, `Enable ${AGENT_LABELS[selectedRunner]}`)}
              onLabel={tr("已启用", "Enabled")}
              offLabel={tr("未启用", "Off")}
            />
          </div>
        )}
      </section>

      <nav ref={tabsThumb.containerRef} className="ag-tabs has-slide-thumb" role="tablist">
        <span className="wf-slide-thumb" style={tabsThumb.thumbStyle} aria-hidden="true" />
        {subTabs.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={effectiveTab === key} className={effectiveTab === key ? "selected" : ""} onClick={() => setTab(key)}>{label}</button>
        ))}
      </nav>

      <div key={`${selectedRunner}:${effectiveTab}`} className="ag-tab-body">
        {effectiveTab === "config" && (
          <Group
            title={isPi ? tr("Pi · 内置", "Pi · built in") : AGENT_LABELS[selectedRunner]}
            hint={hints[selectedRunner]}
          >
            <div className="sx-row">
              <div className="sx-row-text">
                <strong>{tr("本机状态", "On this computer")}</strong>
                {activeDetection?.path && <span>{activeDetection.path}</span>}
              </div>
              <div className="sx-row-control">
                {status(selectedRunner)}
                <Button onClick={onRedetect}>{tr("重新检测", "Re-check")}</Button>
              </div>
            </div>
            {fields[selectedRunner](settings[selectedRunner] || {}, set(selectedRunner))}
          </Group>
        )}

        {isPi && effectiveTab === "account" && <PiAccountPanel command={settings.pi?.command || ""} onReloadPi={onReloadPi} tr={tr} />}
        {isPi && effectiveTab === "extensions" && (piResources ? <PiResourcesPanel resources={piResources} command={settings.pi?.command || ""} onChanged={() => onReloadPi?.()} tr={tr} /> : <p className="sx-hint">{tr("正在读取 Pi 的扩展与技能…", "Loading Pi's extensions and skills…")}</p>)}

        {effectiveTab === "workspace" && (
          <>
            <Group title={tr("默认工作目录", "Default working directory")} hint={tr("默认不选择工作目录（在独立空白空间运行）；如需让行动默认作用于某个项目，可在这里指定。", "No folder selected by default (runs in an isolated empty space). Set a folder here if you want actions to target a project by default.")}>
              <div className="sx-row">
                <div className="sx-row-text">
                  <strong>{workspaceConfig?.defaultWorkspace || tr("无工作目录（默认）", "No working folder (default)")}</strong>
                  {!workspaceConfig?.defaultWorkspace && <span>{tr("不绑定本地文件夹，执行器会在独立空白空间运行，不会读取或修改本地项目文件。", "No local folder is bound; agents run in an isolated empty space without reading or editing local project files.")}</span>}
                </div>
                <div className="sx-row-control">
                  <Button onClick={async () => setFolderError((await onPickWorkspace()) || "")}>{tr("选择文件夹", "Choose folder")}</Button>
                  {workspaceConfig?.defaultWorkspace && <Button onClick={() => applyFolder("")}>{tr("改为无工作目录", "Switch to no working folder")}</Button>}
                </div>
              </div>
              <div className="sx-row stack">
                <Input value={folderDraft} onChange={(e) => { setFolderDraft(e.target.value); setFolderError(""); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void applyFolder(folderDraft); } }} placeholder={tr("或直接输入文件夹路径，按回车确认", "Or type a folder path and press Enter")} aria-label={tr("工作目录路径", "Working directory path")} spellCheck={false} />
                {folderError && <span className="sx-hint" role="alert">{folderError}</span>}
              </div>
            </Group>
            <Group title={tr("通知", "Notifications")} hint={tr("页面在后台时，任务需要你批准或完成后弹出系统通知，点一下回到对应卡片。", "While the page is in the background, get a system notification when a task needs approval or finishes; click it to jump to the card.")}>
              <Row title={tr("系统通知", "System notifications")} hint={typeof Notification !== "undefined" && Notification.permission === "denied" ? tr("浏览器已拒绝通知，请在站点设置里允许。", "The browser blocked notifications; allow them in the site settings.") : undefined}>
                <Switch checked={!!systemNotifications} onChange={onSystemNotificationsChange} label={tr("系统通知", "System notifications")} onLabel={tr("已开启", "On")} offLabel={tr("已关闭", "Off")} />
              </Row>
            </Group>
            <Group title={tr("已记住的“以后都允许”", "Remembered “always allow” rules")} hint={tr("在审批卡上点“以后都允许”会出现在这里；只对那个目录生效，带管道、分号或重定向的命令不会被自动批准。", "Created from the approval card; they apply to that folder only, and commands with pipes, semicolons or redirects are never auto-approved.")}>
              {ruleEntries.length === 0 && <div className="sx-row"><div className="sx-row-text"><span>{tr("还没有。", "None yet.")}</span></div></div>}
              {ruleEntries.map(({ folder, rule }) => (
                <div className="sx-row" key={`${folder}:${rule.index}`}>
                  <div className="sx-row-text"><strong>{ruleLabel(rule)}</strong><span>{folder}</span></div>
                  <div className="sx-row-control"><Button onClick={() => removeRule(folder, rule.index)}>{tr("删除", "Remove")}</Button></div>
                </div>
              ))}
            </Group>
          </>
        )}
      </div>
    </Page>
  );
}
