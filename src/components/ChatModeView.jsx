import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buildThread, listThreads, newestLeaf, threadMessage } from "../canvas/thread.mjs";
import { AgentControls } from "../cards/AgentControls.jsx";
import { ChangesPanel } from "../cards/ChangesPanel.jsx";
import { UsageLine } from "../cards/UsageLine.jsx";
import { ToolEvent } from "../cards/ToolEvent.jsx";
import { ActivityIcon } from "../cards/ActivityIcon.jsx";
import { PlanReady } from "../cards/CardContent.jsx";
import { BrandMark } from "./BrandMark.jsx";
import { ContextMenu } from "./ContextMenu.jsx";
import { RichMarkdown } from "./RichMarkdown.jsx";
import { SuggestTextarea } from "./SuggestTextarea.jsx";
import { useExitAnimation } from "./useExitAnimation.js";
import { useSlidingThumb } from "./useSlidingThumb.js";
import "./chat-mode.css";

export const NEW_CHAT_LEAF = "__new__";

function CmIcon({ name }) {
  const paths = {
    compose: "M9.5 3H4.5A1.5 1.5 0 0 0 3 4.5v7A1.5 1.5 0 0 0 4.5 13h7a1.5 1.5 0 0 0 1.5-1.5V6.5M12.2 2.8a1.2 1.2 0 0 1 1.7 1.7L8.2 10.2 6 10.8l.6-2.2 5.6-5.8Z",
    search: "M7.2 12a4.8 4.8 0 1 0 0-9.6 4.8 4.8 0 0 0 0 9.6ZM10.8 10.8 13.8 13.8",
    sidebar: "M2.5 3.5h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1ZM5.8 3.5v9",
    canvas: "M2.5 2.5h4.5v4.5H2.5ZM9 2.5h4.5v4.5H9ZM2.5 9h4.5v4.5H2.5ZM9 9h4.5v4.5H9Z",
    chat: "M3 5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2H7l-3.2 2.3a.4.4 0 0 1-.65-.32V11.5A2 2 0 0 1 3 9.5V5Z",
    action: "M9.2 1.8 3.8 8.8h4.2l-1.2 5.4 5.4-7H8l1.2-5.4Z",
    settings: "M2.5 5h6M11 5h2.5M2.5 11h2.5M7.5 11h6M9.8 3.2v3.6M6.2 9.2v3.6",
    plus: "M8 3.2v9.6M3.2 8h9.6",
    send: "M8 12.2V3.8M4.5 7.2 8 3.7l3.5 3.5",
    stop: "M5.2 5.2h5.6v5.6H5.2Z",
    branch: "M4.5 2.5v11M4.5 9c0-2.6 2.2-3.6 7-3.6M9.4 3.2l2.2 2.2-2.2 2.2",
    locate: "M8 2.2v2M8 11.8v2M2.2 8h2M11.8 8h2M8 10.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z",
    copy: "M5.5 5.5h7v8h-7zM3.5 10.5v-7a1 1 0 0 1 1-1h6",
    check: "m3.5 8.5 3 3 6-6.5",
    retry: "M12.8 8a4.8 4.8 0 1 1-1.4-3.4L12.8 6M12.8 3v3H9.8",
    left: "M9.6 4.2 5.8 8l3.8 3.8",
    right: "M6.4 4.2 10.2 8l-3.8 3.8",
    down: "M4.5 6.4 8 9.8l3.5-3.4",
    arrowDown: "M8 3.5v9M4.6 9.2 8 12.6l3.4-3.4",
    close: "M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6",
    spark: "M8 2.4 9.3 6.2 13.1 7.5 9.3 8.8 8 12.6 6.7 8.8 2.9 7.5 6.7 6.2Z",
  };
  return (
    <svg className="cm-svg" viewBox="0 0 16 16" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

// Single persistent segmented Canvas | Chat switcher anchored in .app-shell so switching
// never unmounts the control and the sliding thumb glides smoothly between Canvas and Chat.
export function ViewModeSwitch({ mode, onSelectCanvas, onSelectChat, hidden = false, hasWindowControls = false, tr }) {
  const { containerRef, thumbStyle } = useSlidingThumb(mode);

  useLayoutEffect(() => {
    const el = containerRef.current;
    const shell = el?.closest(".app-shell");
    if (!el || !shell) return undefined;
    const sync = () => {
      const w = Math.ceil(el.getBoundingClientRect().width);
      if (w > 0) shell.style.setProperty("--wf-view-switch-w", `${w}px`);
    };
    sync();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [containerRef, tr]);

  return (
    <div
      ref={containerRef}
      className={`cm-view-switch wf-view-switch wf-view-switch-floating ${mode === "chat" ? "is-chat" : "is-canvas"} ${hidden ? "is-hidden" : ""} ${hasWindowControls ? "has-window-controls" : ""}`}
      role="group"
      aria-label={tr("视图模式", "View mode")}
    >
      <span className="wf-slide-thumb" style={thumbStyle} aria-hidden="true" />
      <button
        type="button"
        className={`cm-switch-canvas ${mode === "canvas" ? "active" : ""}`}
        aria-current={mode === "canvas" ? "page" : undefined}
        title={`${tr("画布模式", "Canvas mode")} (Shift+T)`}
        onClick={onSelectCanvas}
      >
        <CmIcon name="canvas" />
        <span>{tr("画布", "Canvas")}</span>
      </button>
      <button
        type="button"
        className={`cm-switch-chat ${mode === "chat" ? "active" : ""}`}
        aria-current={mode === "chat" ? "page" : undefined}
        title={`${tr("传统对话模式", "Traditional chat mode")} (Shift+T)`}
        onClick={onSelectChat}
      >
        <CmIcon name="chat" />
        <span>{tr("对话", "Chat")}</span>
      </button>
    </div>
  );
}

function shortTitle(node, tr) {
  const title = String(node?.title || node?.prompt || node?.content || "").replace(/\s+/g, " ").trim();
  return title || tr("未命名对话", "Untitled chat");
}

function compactModelLabel(option, fallback = "") {
  const raw = option?.label || fallback || "";
  const parts = raw.split("·").map((s) => s.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : raw;
}

// Keeps children mounted during the 300ms collapse transition so height folds smoothly 1fr -> 0fr
// in BOTH directions (never unmounting on frame 0).
function SmoothCollapse({ open, children }) {
  const [retained, setRetained] = useState(open ? children : null);
  useEffect(() => {
    if (open) {
      setRetained(children);
      return undefined;
    }
    const timer = window.setTimeout(() => setRetained(null), 300);
    return () => window.clearTimeout(timer);
  }, [open, children]);
  const content = open ? children : retained;
  return (
    <div className={`cm-collapse ${open ? "is-open" : ""}`} aria-hidden={!open}>
      <div className="cm-collapse-inner">{content}</div>
    </div>
  );
}

const ChatTurn = memo(function ChatTurn({
  entry,
  isLast,
  tr,
  systemText,
  statusLabel,
  language,
  onPickBranch,
  onForkFrom,
  onLocateOnCanvas,
  onCopy,
  onStop,
  onRetry,
  onOpenCanvasLink,
  onContextMenu,
  actionActions,
  actionArtifacts,
  piModelChoices,
}) {
  const { node, siblings, position, merged } = entry;
  const message = threadMessage(node);
  const [copied, setCopied] = useState(false);
  const [feedOpen, setFeedOpen] = useState(() => node.status === "running");
  const isThought = node.type === "thought";
  const isAction = node.type === "action";
  const status = node.status && node.status !== "done" ? statusLabel(node.status, language) : "";
  const liveEvents = isAction ? (node.execution?.events || []) : [];
  const artifacts = isAction && actionArtifacts ? actionArtifacts(node) : [];
  const pendingCount = isAction ? (node.execution?.pending || []).length : 0;

  useEffect(() => {
    if (isAction && node.status === "running") setFeedOpen(true);
  }, [isAction, node.status]);

  const handleCopy = () => {
    const payload = [message.question, message.answer].filter(Boolean).join("\n\n");
    onCopy?.(payload);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <article
      className={`cm-turn ${isLast ? "is-last" : ""} ${isThought ? "is-thought" : ""} ${isAction ? "is-action" : ""}`}
      data-thread-id={node.id}
      onContextMenu={(event) => onContextMenu?.(event, node)}
    >
      {merged.length > 0 && (
        <div className="cm-merged">
          <CmIcon name="branch" />
          <span>{tr("汇合分支：", "Merged branches:")}</span>
          {merged.map((item) => (
            <button key={item.id} type="button" onClick={() => onPickBranch(item.id, true)}>
              {shortTitle(item, tr)}
            </button>
          ))}
        </div>
      )}

      {message.question && (
        <div className="cm-user-wrap">
          <div className={`cm-user-pill ${isAction ? "is-action-task" : ""}`}>
            {isAction && (
              <span className="cm-action-badge">
                <CmIcon name="action" />
                <span>{node.model || tr("行动", "Action")}</span>
              </span>
            )}
            <span>{message.question}</span>
          </div>
        </div>
      )}

      {!!node.attachments?.length && (
        <div className="cm-files">
          {node.attachments.map((item, idx) =>
            item.dataUrl?.startsWith("data:image/") ? (
              <img key={item.id || idx} src={item.dataUrl} alt={item.name || ""} />
            ) : (
              <span key={item.id || idx} className="cm-file-chip">{item.name}</span>
            ),
          )}
        </div>
      )}

      <div className={`cm-reply ${isThought ? "cm-thought-note" : ""} ${isAction ? "cm-action-reply" : ""}`}>
        {isThought && (
          <div className="cm-thought-eyebrow">
            <CmIcon name="spark" />
            <span>{tr("想法卡片", "Idea card")}</span>
          </div>
        )}

        {isAction && (
          <div className="cm-action-header">
            <span className={`cm-action-status-dot ${pendingCount > 0 ? "waiting" : node.status || "done"}`} aria-hidden="true" />
            <strong>{node.model || tr("执行代理", "Agent")}</strong>
            {status && <span className="cm-action-status-pill">{pendingCount > 0 ? tr("等你批准", "Needs approval") : status}</span>}
            {node.actionWorkspace && (
              <code className="cm-action-cwd" title={node.actionWorkspace}>
                {node.actionWorkspace.split(/[\\/]/).filter(Boolean).pop() || node.actionWorkspace}
              </code>
            )}
          </div>
        )}

        {isAction && node.status === "running" && node.actionRunner === "pi" && actionActions && (
          <div className="cm-action-controls-box">
            <AgentControls
              node={node}
              tr={tr}
              respondAgentApproval={actionActions.respondAgentApproval}
              steerAgent={actionActions.steerAgent}
              switchPiModel={actionActions.switchPiModel}
              piModelChoices={piModelChoices || []}
            />
          </div>
        )}

        {isAction && liveEvents.length > 0 && (
          <section className={`action-live-feed cm-action-feed ${feedOpen ? "" : "collapsed"}`}>
            <header>
              <button
                type="button"
                className="activity-toggle"
                aria-expanded={feedOpen}
                onClick={() => setFeedOpen((v) => !v)}
              >
                <span>{tr("行动动态", "Action activity")}</span>
                <small>
                  {!feedOpen
                    ? tr(`${liveEvents.length} 条记录 · 已折叠`, `${liveEvents.length} entries · collapsed`)
                    : node.status === "running"
                      ? tr("实时更新", "Live updates")
                      : tr("执行记录", "Execution record")}
                </small>
                <i>⌄</i>
              </button>
            </header>
            <div>
              {liveEvents.filter((event) => event.type !== "config").map((event) => event.meta?.tool ? (
                <ToolEvent key={event.id} event={event} tr={tr} />
              ) : event.type === "status" ? (
                <p key={event.id} className="activity-status">{event.text}</p>
              ) : (
                <article key={event.id} className={event.type}>
                  <ActivityIcon kind={["thinking", "message", "user", "file", "stderr", "command"].includes(event.type) ? (event.type === "command" ? "bash" : event.type) : "status"} />
                  <span>
                    <strong>
                      {event.type === "thinking"
                        ? tr("正在思考", "Thinking")
                        : event.type === "command"
                          ? tr("运行命令", "Running command")
                          : event.type === "file"
                            ? tr("修改文件", "Changing files")
                            : event.type === "message"
                              ? tr("阶段结果", "Step result")
                              : event.type === "user"
                                ? tr("你追加了指令", "You added an instruction")
                                : event.type === "stderr"
                                  ? tr("终端错误", "Terminal error")
                                  : tr("终端输出", "Terminal output")}
                    </strong>
                    <small>{event.text}</small>
                  </span>
                </article>
              ))}
            </div>
            {node.execution?.terminal && (
              <details className="action-terminal">
                <summary>{tr("完整终端输出", "Full terminal output")}</summary>
                <pre>{node.execution.terminal}</pre>
              </details>
            )}
          </section>
        )}

        {node.thinking && node.type === "conversation" && (
          <details className="cm-thinking">
            <summary>
              <CmIcon name="down" />
              <span>{tr("思考过程", "Thinking")}</span>
            </summary>
            <div className="cm-thinking-body">{node.thinking}</div>
          </details>
        )}

        {message.answer ? (
          <div className="cm-md">
            <RichMarkdown
              content={message.answer}
              isAction={isAction}
              artifacts={artifacts}
              openActionArtifact={actionActions?.openActionArtifact}
              tr={tr}
              onOpenCanvasLink={onOpenCanvasLink}
            />
          </div>
        ) : message.running ? (
          <div className="cm-streaming">
            <span className="cm-dot-pulse" />
            <span>{node.generationPhase || (isAction ? tr("执行代理正在处理…", "Agent is working…") : tr("正在生成…", "Generating…"))}</span>
          </div>
        ) : null}

        {isAction && node.actionPlanFirst && !node.planApproved && node.status === "done" && actionActions?.executePlan && (
          <PlanReady node={node} tr={tr} executePlan={actionActions.executePlan} />
        )}

        {isAction && actionActions?.applyAgentChanges && (
          <ChangesPanel node={node} tr={tr} applyAgentChanges={actionActions.applyAgentChanges} />
        )}

        {isAction && artifacts.length > 0 && (
          <section className="action-artifacts v2 cm-action-artifacts">
            <header><span>{tr("生成的文件", "Files from this run")}</span><small>{artifacts.length}</small></header>
            <ul>
              {artifacts.map((artifact) => {
                const name = String(artifact.name || "");
                const base = name.split(/[\\/]/).pop() || name;
                const folder = name.slice(0, Math.max(0, name.length - base.length)).replace(/[\\/]$/, "");
                const ext = (base.match(/\.([a-z0-9]{1,6})$/i)?.[1] || "").toLowerCase();
                const kind = artifact.image || ["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext) ? "image" : ["md", "txt", "doc", "docx", "pdf"].includes(ext) ? "doc" : ["js", "jsx", "ts", "tsx", "py", "mjs", "css", "html", "json", "sh", "go", "rs"].includes(ext) ? "code" : "file";
                const openable = artifact.href || artifact.localPath;
                return (
                  <li key={artifact.id} className={`artifact-row ${kind}`}>
                    <span className="artifact-type">{ext ? ext.toUpperCase().slice(0, 4) : kind === "image" ? "IMG" : "FILE"}</span>
                    <span className="artifact-text">
                      <strong title={name}>{base}</strong>
                      <small>{[systemText ? systemText(artifact.state) : artifact.state, folder].filter(Boolean).join(" · ")}</small>
                    </span>
                    {openable && actionActions?.openActionArtifact && (
                      <button type="button" className="artifact-action" onClick={() => actionActions.openActionArtifact(artifact)}>{tr("打开", "Open")}</button>
                    )}
                    {openable && actionActions?.downloadActionArtifact && (
                      <button type="button" className="artifact-action quiet" onClick={() => actionActions.downloadActionArtifact(artifact)}>{tr("另存为", "Save as")}</button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {isAction && <UsageLine usage={node.execution?.usage} tr={tr} />}

        {node.error && message.answer !== node.error && (
          <p className="cm-error">{node.error}</p>
        )}

        <footer className="cm-turn-bar">
          {siblings.length > 1 && (
            <div className="cm-branch-nav" aria-label={tr("切换此处的分岔", "Switch branch here")}>
              <button
                type="button"
                disabled={position <= 0}
                aria-label={tr("上一个分岔", "Previous branch")}
                title={position > 0 ? shortTitle(siblings[position - 1], tr) : undefined}
                onClick={() => position > 0 && onPickBranch(siblings[position - 1].id)}
              >
                <CmIcon name="left" />
              </button>
              <span title={siblings.map((s, i) => `${i + 1}. ${shortTitle(s, tr)}`).join("\n")}>
                {`${position + 1}/${siblings.length}`}
              </span>
              <button
                type="button"
                disabled={position >= siblings.length - 1}
                aria-label={tr("下一个分岔", "Next branch")}
                title={position < siblings.length - 1 ? shortTitle(siblings[position + 1], tr) : undefined}
                onClick={() => position < siblings.length - 1 && onPickBranch(siblings[position + 1].id)}
              >
                <CmIcon name="right" />
              </button>
            </div>
          )}

          <button
            type="button"
            className={`cm-act-btn ${copied ? "copied" : ""}`}
            aria-label={copied ? tr("已复制", "Copied") : tr("复制", "Copy")}
            title={copied ? tr("已复制", "Copied") : tr("复制", "Copy")}
            onClick={handleCopy}
          >
            <CmIcon name={copied ? "check" : "copy"} />
          </button>

          {node.type === "conversation" && !message.running && onRetry && (
            <button
              type="button"
              className="cm-act-btn"
              aria-label={tr("重新生成", "Regenerate")}
              title={tr("重新生成", "Regenerate")}
              onClick={() => onRetry(node)}
            >
              <CmIcon name="retry" />
            </button>
          )}

          <button
            type="button"
            className="cm-act-btn"
            aria-label={tr("从这里开新分支", "Branch from here")}
            title={tr("从这里开新分支", "Branch from here")}
            onClick={() => onForkFrom(node)}
          >
            <CmIcon name="branch" />
          </button>

          <button
            type="button"
            className="cm-act-btn"
            aria-label={tr("在画布查看", "View on canvas")}
            title={tr("在画布查看", "View on canvas")}
            onClick={() => onLocateOnCanvas(node)}
          >
            <CmIcon name="locate" />
          </button>

          {message.running && (
            <button
              type="button"
              className="cm-act-btn danger"
              aria-label={tr("停止", "Stop")}
              title={tr("停止", "Stop")}
              onClick={() => onStop(node)}
            >
              <CmIcon name="stop" />
            </button>
          )}

          {(node.model || status) && (
            <span className="cm-model-caption">
              {node.model || ""}
              {node.model && status ? " · " : ""}
              {status}
            </span>
          )}
        </footer>
      </div>
    </article>
  );
});

// Flagship linear Chat UI (inspired by Claude.ai & ChatGPT) sharing Wendaflow's live graph.
export function ChatModeView({
  index,
  leafId,
  canvasName,
  canvases = [],
  activeCanvasId = "",
  onSwitchCanvas,
  onOpenSearch,
  model,
  setModel,
  modelOptions,
  draft,
  setDraft,
  attachments,
  setAttachments,
  externalForkNode = null,
  onClearExternalFork,
  onAddAttachments,
  onSendMessage,
  onNewChat,
  onSelectThread,
  onLocateOnCanvas,
  onCopy,
  onStop,
  onRetry,
  onDeleteNode,
  onDeleteThread,
  onRenameNode,
  onCopyCanvasLink,
  onCopyCanvasNameLink,
  onBranchQuote,
  onExtractQuote,
  onExitChatMode,
  onOpenSettings,
  onOpenCanvasLink,
  statusLabel,
  systemText,
  language,
  tr,
  // Action mode support in Chat Mode
  actionAvailable = false,
  composerMode = "conversation",
  onChangeComposerMode,
  actionRunner = "pi",
  actionRunnerLabel = "",
  enabledAgentsCount = 0,
  suggestProps = null,
  renderActionRunnerControls,
  renderPiSessionPills,
  renderPiRunningStrip,
  runningPiSource,
  onSteerRunningPi,
  actionActions = null,
  actionArtifacts = null,
  piModelChoices = [],
}) {
  const shellRef = useRef(null);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const modelMenuRef = useRef(null);
  const stickRef = useRef(true);

  useExitAnimation(shellRef, { duration: 240, to: "scale(1.014) translateY(8px)", inPlace: true });

  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window === "undefined" ? true : window.innerWidth > 900));
  const [forkTarget, setForkTarget] = useState(null);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [menu, setMenu] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renameDraft, setRenameDraft] = useState("");

  useEffect(() => {
    if (externalForkNode) {
      setForkTarget(externalForkNode);
      inputRef.current?.focus();
    }
  }, [externalForkNode]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(200, Math.max(44, el.scrollHeight))}px`;
  }, [draft]);

  useEffect(() => {
    if (!modelMenuOpen) return undefined;
    const onDown = (event) => {
      if (!modelMenuRef.current?.contains(event.target)) setModelMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [modelMenuOpen]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      if (menu) {
        event.preventDefault();
        setMenu(null);
        return;
      }
      if (renamingId) {
        event.preventDefault();
        setRenamingId(null);
        return;
      }
      if (modelMenuOpen) {
        event.preventDefault();
        setModelMenuOpen(false);
        return;
      }
      if (forkTarget) {
        event.preventDefault();
        setForkTarget(null);
        onClearExternalFork?.();
        return;
      }
      if (!document.querySelector(".sx-card, .search-panel, .wf-context-menu, .chip-pop, .suggest-menu")) {
        event.preventDefault();
        onExitChatMode?.();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menu, renamingId, modelMenuOpen, forkTarget, onClearExternalFork, onExitChatMode]);

  const threads = useMemo(() => listThreads(index), [index]);
  const isNewChat = leafId === NEW_CHAT_LEAF;
  const effectiveLeafId = isNewChat
    ? null
    : leafId && index.byId.has(leafId)
      ? leafId
      : threads[0]?.leafId || null;
  const entries = useMemo(() => (effectiveLeafId ? buildThread(index, effectiveLeafId) : []), [index, effectiveLeafId]);
  const activeLeaf = entries.at(-1)?.node || null;
  const activeRoot = entries[0]?.node || null;
  const effectiveParent = forkTarget || activeLeaf || null;
  const isActionMode = actionAvailable && composerMode === "action";
  const modeThumb = useSlidingThumb(isActionMode ? "action" : "conversation");
  const canvasStripThumb = useSlidingThumb(activeCanvasId);
  const piPillsContent = isActionMode && renderPiSessionPills ? renderPiSessionPills(effectiveParent) : null;
  const runningStripContent = isActionMode && renderPiRunningStrip ? renderPiRunningStrip(effectiveParent) : null;
  const runningPi = isActionMode && runningPiSource ? runningPiSource(effectiveParent) : null;
  const leafRunning = Boolean(activeLeaf && threadMessage(activeLeaf).running);
  const leafLength = `${activeLeaf?.id}:${activeLeaf?.content?.length || 0}:${activeLeaf?.execution?.events?.length || 0}:${activeLeaf?.execution?.pending?.length || 0}`;
  const isEmpty = entries.length === 0;
  const activeModelOption = modelOptions.find((opt) => opt.value === model) || modelOptions[0];

  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (box && stickRef.current) box.scrollTop = box.scrollHeight;
  }, [entries.length, leafLength]);

  useEffect(() => {
    inputRef.current?.focus();
  }, [effectiveLeafId, forkTarget?.id]);

  const handleSubmit = () => {
    if (runningPi && draft.trim()) {
      onSteerRunningPi?.(runningPi, "followUp");
      return;
    }
    if (leafRunning && activeLeaf && !draft.trim() && !attachments?.length) {
      onStop(activeLeaf);
      return;
    }
    const text = draft.trim();
    if (!text && !attachments?.length) return;
    const parentNode = forkTarget || activeLeaf || null;
    stickRef.current = true;
    setForkTarget(null);
    onClearExternalFork?.();
    onSendMessage({ parentNode, text, mode: isActionMode ? "action" : "conversation" });
  };

  const handleModSubmit = () => {
    if (runningPi && draft.trim()) {
      onSteerRunningPi?.(runningPi, "steer");
    } else {
      handleSubmit();
    }
  };

  const pickBranch = (targetId, exact = false) => {
    const nextLeaf = exact ? targetId : newestLeaf(index, targetId) || targetId;
    onSelectThread(nextLeaf, targetId);
  };

  const canSend = Boolean(draft.trim() || attachments?.length);
  const showStop = leafRunning && !canSend;

  const composerPlaceholder = isActionMode
    ? runningPi
      ? tr("给正在运行的 Pi 补充指令：回车排队，⌘/Ctrl+回车立即引导", "Tell the running Pi more: Enter queues, Cmd/Ctrl+Enter steers now")
      : enabledAgentsCount > 0
        ? actionRunner === "pi"
          ? `${tr("让 Pi 接着做什么……", "What should Pi do next…")}  ${tr("@ 引用文件 · / 命令和技能 · ! 直接运行命令", "@ files · / commands and skills · ! run a command")}`
          : tr(`描述要交给${actionRunnerLabel || actionRunner}的任务……`, `Describe the task for ${actionRunnerLabel || actionRunner}…`)
        : tr("先在 设置 → 行动模式 里启用一个执行器", "Enable an agent in Settings → Action mode first")
    : forkTarget
      ? tr("输入针对这条分岔的新问题……", "Ask a new question on this branch…")
      : tr("给 AI 发消息…", "Message AI…");

  const composerCard = (
    <div className={`cm-composer-card composer ${isActionMode ? "is-action-mode" : ""}`}>
      <SmoothCollapse open={Boolean(forkTarget)}>
        {forkTarget && (
          <div className="cm-fork-banner">
            <CmIcon name="branch" />
            <span>{tr(`将从「${shortTitle(forkTarget, tr)}」开出一条新分支`, `Branching from “${shortTitle(forkTarget, tr)}”`)}</span>
            <button
              type="button"
              aria-label={tr("取消", "Cancel")}
              onClick={() => {
                setForkTarget(null);
                onClearExternalFork?.();
              }}
            >
              <CmIcon name="close" />
            </button>
          </div>
        )}
      </SmoothCollapse>

      <SmoothCollapse open={Boolean(piPillsContent)}>
        {piPillsContent && (
          <div className="cm-action-pills-row">
            {piPillsContent}
          </div>
        )}
      </SmoothCollapse>

      <SmoothCollapse open={Boolean(runningStripContent)}>
        {runningStripContent}
      </SmoothCollapse>

      <SmoothCollapse open={Boolean(attachments?.length)}>
        {!!attachments?.length && (
          <div className="cm-attach-chips">
            {attachments.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setAttachments((cur) => cur.filter((a) => a.id !== item.id))}
              >
                <span>{item.name}</span>
                <CmIcon name="close" />
              </button>
            ))}
          </div>
        )}
      </SmoothCollapse>

      <SuggestTextarea
        textareaRef={inputRef}
        autoGrow
        value={draft}
        onChange={setDraft}
        onSubmit={handleSubmit}
        onModSubmit={handleModSubmit}
        placeholder={composerPlaceholder}
        enabled={Boolean(isActionMode && suggestProps?.enabled)}
        commandsEnabled={Boolean(isActionMode && suggestProps?.commandsEnabled)}
        workspace={suggestProps?.workspace || ""}
        piCommand={suggestProps?.piCommand || ""}
        tr={tr}
      />

      <div className="cm-composer-foot">
        <div className="cm-composer-left">
          {actionAvailable && onChangeComposerMode && (
            <div
              ref={modeThumb.containerRef}
              className={`cm-mode-switch ${isActionMode ? "is-action" : "is-chat"}`}
              role="group"
              aria-label={tr("发送模式", "Composer mode")}
            >
              <span className="wf-slide-thumb" style={modeThumb.thumbStyle} aria-hidden="true" />
              <button
                type="button"
                className={!isActionMode ? "active" : ""}
                aria-pressed={!isActionMode}
                onClick={() => {
                  setModelMenuOpen(false);
                  onChangeComposerMode("conversation");
                }}
              >
                <CmIcon name="chat" />
                <span>{tr("对话", "Chat")}</span>
              </button>
              <button
                type="button"
                className={isActionMode ? "active" : ""}
                aria-pressed={isActionMode}
                onClick={() => {
                  setModelMenuOpen(false);
                  onChangeComposerMode("action");
                }}
              >
                <CmIcon name="action" />
                <span>{tr("行动", "Action")}</span>
              </button>
            </div>
          )}

          <button
            type="button"
            className="cm-ghost-circle"
            aria-label={tr("添加附件", "Attach file")}
            title={tr("添加附件", "Attach file")}
            onClick={() => fileInputRef.current?.click()}
          >
            <CmIcon name="plus" />
          </button>
          <input ref={fileInputRef} type="file" multiple hidden onChange={onAddAttachments} />

          {isActionMode ? (
            <div className="cm-action-controls cm-ctrl-swap" key="action-controls">
              {renderActionRunnerControls?.(effectiveParent)}
            </div>
          ) : (
            <div className="cm-model-picker cm-ctrl-swap" key="chat-model-picker" ref={modelMenuRef}>
              <button
                type="button"
                className={`cm-model-trigger ${modelMenuOpen ? "open" : ""}`}
                aria-haspopup="listbox"
                aria-expanded={modelMenuOpen}
                onClick={() => setModelMenuOpen((v) => !v)}
              >
                <span>{compactModelLabel(activeModelOption, tr("选择模型", "Select model"))}</span>
                <CmIcon name="down" />
              </button>
              {modelMenuOpen && (
                <div className={`cm-model-menu ${isEmpty ? "drop-down" : "drop-up"}`} role="listbox" aria-label={tr("模型", "Model")}>
                  {modelOptions.map((opt) => {
                    const active = opt.value === model;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={active ? "active" : ""}
                        onClick={() => {
                          setModel(opt.value);
                          setModelMenuOpen(false);
                        }}
                      >
                        <span>{opt.label}</span>
                        {active && <CmIcon name="check" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          className={`cm-send-btn ${showStop ? "stop" : canSend ? "ready" : ""}`}
          disabled={!showStop && !canSend}
          aria-label={showStop ? tr("停止", "Stop") : tr("发送", "Send")}
          onClick={handleSubmit}
        >
          <CmIcon name={showStop ? "stop" : "send"} />
        </button>
      </div>
    </div>
  );

  const commitRename = () => {
    const clean = renameDraft.trim();
    if (renamingId && clean) onRenameNode?.(renamingId, clean);
    setRenamingId(null);
  };

  const openShellSurfaceMenu = (event) => {
    if (event.shiftKey || event.target.closest("input, textarea, [contenteditable='true']")) return;
    event.preventDefault();
    setMenu({ kind: "surface", x: event.clientX, y: event.clientY, openedAt: Date.now() });
  };

  const openMessageMenu = (event, node) => {
    if (event.shiftKey || event.target.closest("input, textarea, [contenteditable='true']")) return;
    event.preventDefault();
    event.stopPropagation();
    const sel = window.getSelection?.();
    const selectedText = sel && !sel.isCollapsed ? String(sel.toString() || "").replace(/\s+/g, " ").trim() : "";
    setMenu({
      kind: "message",
      node,
      selectedText: selectedText.length >= 2 && selectedText.length <= 800 ? selectedText : "",
      x: event.clientX,
      y: event.clientY,
      openedAt: Date.now(),
    });
  };

  return (
    <section
      ref={shellRef}
      className={`cm-shell ${sidebarOpen ? "with-sidebar" : "sidebar-collapsed"}`}
      aria-label={tr("传统对话界面", "Traditional chat view")}
      onContextMenu={openShellSurfaceMenu}
    >
      {/* Mobile backdrop when sidebar slides over */}
      {sidebarOpen && <div className="cm-mobile-backdrop" onClick={() => setSidebarOpen(false)} aria-hidden="true" />}

      <aside className="cm-sidebar" aria-hidden={!sidebarOpen}>
        <div className="cm-sidebar-inner">
          <div className="cm-sidebar-top">
            <div className="cm-brand">
              <BrandMark size={24} />
              <span>Wendaflow</span>
            </div>
            <button
              type="button"
              className="cm-icon-ghost"
              aria-label={tr("收起侧栏", "Hide sidebar")}
              title={tr("收起侧栏", "Hide sidebar")}
              onClick={() => setSidebarOpen(false)}
            >
              <CmIcon name="sidebar" />
            </button>
          </div>

          <div className="cm-sidebar-actions">
            <button
              type="button"
              className="cm-nav-row"
              onClick={() => {
                setForkTarget(null);
                onNewChat();
                inputRef.current?.focus();
              }}
            >
              <CmIcon name="compose" />
              <span>{tr("新建对话", "New chat")}</span>
            </button>
            {onOpenSearch && (
              <button
                type="button"
                className="cm-nav-row"
                onClick={onOpenSearch}
              >
                <CmIcon name="search" />
                <span>{tr("搜索", "Search")}</span>
                <kbd>Ctrl K</kbd>
              </button>
            )}
          </div>

          {canvases.length > 1 && onSwitchCanvas && (
            <div ref={canvasStripThumb.containerRef} className="cm-canvas-strip" role="tablist" aria-label={tr("切换画布", "Switch canvas")}>
              <span className="wf-slide-thumb" style={canvasStripThumb.thumbStyle} aria-hidden="true" />
              {canvases.slice(0, 8).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={c.id === activeCanvasId}
                  className={`cm-canvas-chip ${c.id === activeCanvasId ? "active" : ""}`}
                  title={c.name}
                  onClick={() => {
                    if (c.id !== activeCanvasId) {
                      setForkTarget(null);
                      onSwitchCanvas(c.id);
                    }
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setMenu({ kind: "canvas", canvas: c, x: event.clientX, y: event.clientY, openedAt: Date.now() });
                  }}
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}

          <div className="cm-section-label">
            <span>{canvasName || tr("当前画布", "Current canvas")}</span>
            {threads.length > 0 && <small>{threads.length}</small>}
          </div>

          <div className="cm-thread-list">
            {isNewChat && (
              <div className="cm-thread-row active is-draft">
                <span className="cm-thread-title">{tr("新对话", "New chat")}</span>
              </div>
            )}
            {threads.length ? (
              threads.map((item) => {
                const isActive = !isNewChat && activeRoot?.id === item.rootId;
                const isRenaming = renamingId === item.rootId;
                if (isRenaming) {
                  return (
                    <div key={item.rootId} className="cm-thread-row active is-renaming">
                      <input
                        autoFocus
                        className="cm-thread-rename-input"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") { e.preventDefault(); commitRename(); }
                          if (e.key === "Escape") { e.preventDefault(); setRenamingId(null); }
                        }}
                      />
                    </div>
                  );
                }
                const leafNode = index.byId.get(item.leafId);
                const threadWaiting = leafNode?.type === "action" && leafNode.status === "running" && (leafNode.execution?.pending || []).length > 0;
                const threadRunning = Boolean(leafNode && threadMessage(leafNode).running);
                return (
                  <button
                    key={item.rootId}
                    type="button"
                    className={`cm-thread-row ${isActive ? "active" : ""}`}
                    title={item.title}
                    onClick={() => {
                      setForkTarget(null);
                      onSelectThread(item.leafId, item.leafId);
                    }}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setMenu({ kind: "thread", thread: item, x: event.clientX, y: event.clientY, openedAt: Date.now() });
                    }}
                  >
                    {(threadWaiting || threadRunning) && (
                      <span
                        className={`cm-thread-dot ${threadWaiting ? "waiting" : "running"}`}
                        aria-hidden="true"
                      />
                    )}
                    <span className="cm-thread-title">{item.title || tr("未命名对话", "Untitled chat")}</span>
                    <span className="cm-thread-meta">{item.count}</span>
                  </button>
                );
              })
            ) : !isNewChat ? (
              <p className="cm-sidebar-empty">{tr("还没有对话，开始提问即可。", "No conversations yet.")}</p>
            ) : null}
          </div>

          <div className="cm-sidebar-foot">
            <button type="button" className="cm-nav-row" onClick={onOpenSettings}>
              <CmIcon name="settings" />
              <span>{tr("设置", "Settings")}</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="cm-stage">
        <header className="cm-topbar">
          <div className="cm-topbar-left">
            {!sidebarOpen && (
              <>
                <button
                  type="button"
                  className="cm-icon-ghost"
                  aria-label={tr("展开侧栏", "Show sidebar")}
                  title={tr("展开侧栏", "Show sidebar")}
                  onClick={() => setSidebarOpen(true)}
                >
                  <CmIcon name="sidebar" />
                </button>
                <button
                  type="button"
                  className="cm-icon-ghost"
                  aria-label={tr("新建对话", "New chat")}
                  title={tr("新建对话", "New chat")}
                  onClick={() => {
                    setForkTarget(null);
                    onNewChat();
                    inputRef.current?.focus();
                  }}
                >
                  <CmIcon name="compose" />
                </button>
              </>
            )}
            {!isEmpty && activeRoot && (
              <span className="cm-topbar-topic">{shortTitle(activeRoot, tr)}</span>
            )}
          </div>

          <div className="cm-topbar-right">
            <span className="cm-topbar-switch-spacer" aria-hidden="true" />
          </div>
        </header>

        {isEmpty ? (
          <div className="cm-hero-stage">
            <div className="cm-hero-inner">
              <div className="cm-hero-brand">
                <BrandMark size={38} />
              </div>
              <h1 className="cm-hero-heading cm-hero-swap" key={isActionMode ? "hero-action" : "hero-chat"}>
                {isActionMode
                  ? tr("交给执行器完成什么任务？", "What should the agent build or run?")
                  : tr("今天想聊点什么？", "What would you like to explore?")}
              </h1>
              <div className="cm-hero-composer">
                {composerCard}
              </div>
            </div>
          </div>
        ) : (
          <>
            <div
              className="cm-stream"
              ref={scrollRef}
              onScroll={(event) => {
                const el = event.currentTarget;
                const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                stickRef.current = distFromBottom < 90;
                setShowScrollBottom(distFromBottom > 160);
              }}
            >
              <div className="cm-stream-col" key={effectiveLeafId || "stream"}>
                {entries.map((entry, idx) => (
                  <ChatTurn
                    key={entry.node.id}
                    entry={entry}
                    isLast={idx === entries.length - 1}
                    tr={tr}
                    systemText={systemText}
                    statusLabel={statusLabel}
                    language={language}
                    onPickBranch={pickBranch}
                    onForkFrom={(node) => {
                      setForkTarget(node);
                      inputRef.current?.focus();
                    }}
                    onLocateOnCanvas={(node) => {
                      onExitChatMode();
                      window.setTimeout(() => onLocateOnCanvas(node), 220);
                    }}
                    onCopy={onCopy}
                    onStop={onStop}
                    onRetry={onRetry}
                    onOpenCanvasLink={onOpenCanvasLink}
                    onContextMenu={openMessageMenu}
                    actionActions={actionActions}
                    actionArtifacts={actionArtifacts}
                    piModelChoices={piModelChoices}
                  />
                ))}
              </div>
            </div>

            <div className="cm-dock">
              {showScrollBottom && (
                <button
                  type="button"
                  className="cm-scroll-bottom"
                  aria-label={tr("回到底部", "Scroll to bottom")}
                  onClick={() => {
                    stickRef.current = true;
                    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
                  }}
                >
                  <CmIcon name="arrowDown" />
                </button>
              )}
              <div className="cm-dock-inner">
                {composerCard}
                <p className="cm-dock-note">
                  {tr("对话与画布思考树实时同步 · Enter 发送 · Shift+Enter 换行", "Synced live with your canvas graph · Enter to send · Shift+Enter for newline")}
                </p>
              </div>
            </div>
          </>
        )}
      </div>

      {menu && (() => {
        const openKey = `${menu.kind}:${menu.thread?.rootId || menu.canvas?.id || menu.node?.id || "bg"}:${menu.x}:${menu.y}:${menu.openedAt}`;
        if (menu.kind === "thread") {
          const item = menu.thread;
          const rootNode = index.byId.get(item.rootId);
          return (
            <ContextMenu
              x={menu.x}
              y={menu.y}
              openKey={openKey}
              ariaLabel={item.title || tr("未命名对话", "Untitled chat")}
              header={{
                badgeTone: "conversation",
                title: item.title || tr("未命名对话", "Untitled chat"),
                pill: tr(`${item.count} 轮`, `${item.count} turns`),
              }}
              sections={[
                [
                  {
                    id: "cm-thread-open",
                    icon: "chat",
                    label: tr("打开对话", "Open chat"),
                    onSelect: () => { setForkTarget(null); onSelectThread(item.leafId, item.leafId); },
                  },
                  onRenameNode && {
                    id: "cm-thread-rename",
                    icon: "edit",
                    label: tr("重命名对话", "Rename chat"),
                    onSelect: () => {
                      setRenamingId(item.rootId);
                      setRenameDraft(item.title || "");
                    },
                  },
                  rootNode && {
                    id: "cm-thread-locate",
                    icon: "locate",
                    label: tr("在画布查看", "View on canvas"),
                    onSelect: () => {
                      onExitChatMode();
                      window.setTimeout(() => onLocateOnCanvas(rootNode), 220);
                    },
                  },
                  rootNode && onCopyCanvasLink && {
                    id: "cm-thread-copy-link",
                    icon: "link",
                    label: tr("复制画布链接", "Copy canvas link"),
                    onSelect: () => onCopyCanvasLink(rootNode),
                  },
                ],
                [
                  onDeleteThread && {
                    id: "cm-thread-delete",
                    icon: "trash",
                    label: tr("删除对话", "Delete chat"),
                    danger: true,
                    onSelect: () => onDeleteThread(item.rootId),
                  },
                ],
              ]}
              onClose={() => setMenu(null)}
            />
          );
        }
        if (menu.kind === "canvas") {
          const targetCanvas = menu.canvas;
          return (
            <ContextMenu
              x={menu.x}
              y={menu.y}
              openKey={openKey}
              ariaLabel={targetCanvas.name || tr("未命名画布", "Untitled canvas")}
              header={{
                badgeTone: "group",
                title: targetCanvas.name || tr("未命名画布", "Untitled canvas"),
                pill: tr("画布", "Canvas"),
              }}
              sections={[
                [
                  {
                    id: "cm-canvas-switch",
                    icon: "chat",
                    label: tr("切换至此画布", "Switch to canvas"),
                    onSelect: () => { setForkTarget(null); onSwitchCanvas?.(targetCanvas.id); },
                  },
                  {
                    id: "cm-canvas-open-view",
                    icon: "locate",
                    label: tr("在画布视图打开", "Open in canvas view"),
                    onSelect: () => {
                      onSwitchCanvas?.(targetCanvas.id);
                      onExitChatMode();
                    },
                  },
                  onCopyCanvasNameLink && {
                    id: "cm-canvas-copy-link",
                    icon: "link",
                    label: tr("复制画布链接", "Copy canvas link"),
                    onSelect: () => onCopyCanvasNameLink(targetCanvas.name),
                  },
                ],
              ]}
              onClose={() => setMenu(null)}
            />
          );
        }
        if (menu.kind === "message") {
          const node = menu.node;
          const msg = threadMessage(node);
          return (
            <ContextMenu
              x={menu.x}
              y={menu.y}
              openKey={openKey}
              ariaLabel={shortTitle(node, tr)}
              header={{
                badgeTone: node.type || "conversation",
                title: shortTitle(node, tr),
                pill: node.model || (node.type === "thought" ? tr("想法卡片", "Idea card") : "AI"),
              }}
              sections={[
                menu.selectedText ? [
                  onBranchQuote && {
                    id: "cm-msg-quote-branch",
                    icon: "branch",
                    label: tr("就这段追问", "Ask about this"),
                    onSelect: () => onBranchQuote(node, menu.selectedText),
                  },
                  onExtractQuote && {
                    id: "cm-msg-quote-extract",
                    icon: "plus",
                    label: tr("拆成卡片", "Extract card"),
                    onSelect: () => onExtractQuote(node, menu.selectedText),
                  },
                  {
                    id: "cm-msg-quote-copy",
                    icon: "copy",
                    label: tr("复制选中内容", "Copy selection"),
                    onSelect: () => onCopy?.(menu.selectedText),
                  },
                ] : null,
                [
                  {
                    id: "cm-msg-fork",
                    icon: "branch",
                    label: tr("从这里开新分支", "Branch from here"),
                    onSelect: () => { setForkTarget(node); inputRef.current?.focus(); },
                  },
                  {
                    id: "cm-msg-locate",
                    icon: "locate",
                    label: tr("在画布查看", "View on canvas"),
                    onSelect: () => {
                      onExitChatMode();
                      window.setTimeout(() => onLocateOnCanvas(node), 220);
                    },
                  },
                  {
                    id: "cm-msg-copy",
                    icon: "copy",
                    label: tr("复制回复", "Copy message"),
                    onSelect: () => onCopy?.([msg.question, msg.answer].filter(Boolean).join("\n\n")),
                  },
                  onCopyCanvasLink && {
                    id: "cm-msg-copy-link",
                    icon: "link",
                    label: tr("复制画布链接", "Copy canvas link"),
                    onSelect: () => onCopyCanvasLink(node),
                  },
                  node.type === "conversation" && !msg.running && onRetry && {
                    id: "cm-msg-retry",
                    icon: "retry",
                    label: tr("重新生成", "Regenerate"),
                    onSelect: () => onRetry(node),
                  },
                ],
                [
                  onDeleteNode && {
                    id: "cm-msg-delete",
                    icon: "trash",
                    label: tr("删除此消息", "Delete message"),
                    danger: true,
                    onSelect: () => onDeleteNode(node.id),
                  },
                ],
              ].filter(Boolean)}
              onClose={() => setMenu(null)}
            />
          );
        }
        return (
          <ContextMenu
            x={menu.x}
            y={menu.y}
            openKey={openKey}
            ariaLabel={tr("传统对话界面", "Traditional chat view")}
            sections={[
              [
                {
                  id: "cm-bg-new",
                  icon: "plus",
                  label: tr("新建对话", "New chat"),
                  onSelect: () => { setForkTarget(null); onNewChat(); inputRef.current?.focus(); },
                },
                onOpenSearch && {
                  id: "cm-bg-search",
                  icon: "search",
                  label: tr("跨画布搜索", "Search all canvases"),
                  shortcut: "Ctrl+K",
                  onSelect: () => onOpenSearch(),
                },
                {
                  id: "cm-bg-canvas",
                  icon: "locate",
                  label: tr("切回画布视图", "Back to canvas"),
                  shortcut: "⇧T",
                  onSelect: () => onExitChatMode(),
                },
              ],
              [
                {
                  id: "cm-bg-settings",
                  icon: "settings",
                  label: tr("设置", "Settings"),
                  onSelect: () => onOpenSettings(),
                },
              ],
            ]}
            onClose={() => setMenu(null)}
          />
        );
      })()}
    </section>
  );
}
