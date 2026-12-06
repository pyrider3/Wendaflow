import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buildThread, newestLeaf, threadMessage } from "../canvas/thread.mjs";
import { ContextMenu } from "./ContextMenu.jsx";
import { RichMarkdown } from "./RichMarkdown.jsx";
import { useExitAnimation } from "./useExitAnimation.js";
import "./thread-view.css";

function Icon({ d }) {
  return <svg viewBox="0 0 16 16" aria-hidden="true"><path d={d} /></svg>;
}
const ICONS = {
  branch: "M4.5 2.5v11M4.5 9c0-2.6 2.2-3.6 7-3.6M9.4 3.2l2.2 2.2-2.2 2.2",
  locate: "M8 1.8v2.4M8 11.8v2.4M1.8 8h2.4M11.8 8h2.4M8 11.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z",
  copy: "M5.5 5.5h7v8h-7zM3.5 10.5v-8h7",
  stop: "M4.5 4.5h7v7h-7z",
  close: "M4 4l8 8M12 4l-8 8",
  back: "M10 3 5 8l5 5",
  merge: "M3.5 2.5v4c0 2.5 4.5 2.5 4.5 5v2M12.5 2.5v4c0 2.5-4.5 2.5-4.5 5",
};

function shortTitle(node, tr) {
  const title = String(node.title || node.prompt || node.content || "").replace(/\s+/g, " ").trim();
  return title || tr("未命名卡片", "Untitled card");
}

function Attachments({ items }) {
  if (!items?.length) return null;
  return (
    <div className="tv-files">
      {items.map((item, index) => item.dataUrl?.startsWith("data:image/")
        ? <img key={item.id || index} src={item.dataUrl} alt={item.name || ""} />
        : <span key={item.id || index} className="tv-file">{item.name}</span>)}
    </div>
  );
}

const Entry = memo(function Entry({ entry, focused, branching, tr, statusLabel, language, onPick, onBranch, onLocate, onCopy, onStop, onOpenCanvasLink, onContextMenu, index }) {
  const { node, siblings, position, merged } = entry;
  const message = threadMessage(node);
  const who = node.type === "thought" ? tr("想法", "Idea") : node.type === "action" ? (node.model || tr("执行代理", "Agent")) : (node.model || "AI");
  const status = node.status && node.status !== "done" ? statusLabel(node.status, language) : "";
  const showTitle = node.type === "thought" && node.title && String(node.title).trim() !== message.answer;
  const chipsRef = useRef(null);
  // Keep the chosen branch chip in view when the row scrolls sideways.
  useLayoutEffect(() => {
    const row = chipsRef.current, active = row?.querySelector(".active");
    if (row && active) row.scrollLeft = Math.max(0, active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2);
  }, [node.id, siblings.length]);
  return (
    <article
      className={`tv-entry tv-${message.kind} ${focused ? "focused" : ""} ${branching ? "branching" : ""}`}
      data-thread-id={node.id}
      onContextMenu={(event) => onContextMenu?.(event, node)}
    >
      {siblings.length > 1 && (
        <nav className="tv-fork" aria-label={tr("同一处的分岔", "Branches at this point")}>
          <span className="tv-fork-label">{tr(`分岔 ${position + 1}/${siblings.length}`, `Branch ${position + 1}/${siblings.length}`)}</span>
          <div className="tv-chips" ref={chipsRef}>
            {siblings.map((item, i) => (
              <button key={item.id} className={item.id === node.id ? "active" : ""} aria-pressed={item.id === node.id} title={shortTitle(item, tr)} onClick={() => item.id !== node.id && onPick(item.id, false)}>
                <i className={`tv-dot ${item.type || "thought"}`} />{shortTitle(item, tr)}
              </button>
            ))}
          </div>
        </nav>
      )}
      {merged.length > 0 && (
        <div className="tv-merge">
          <Icon d={ICONS.merge} />
          <span>{tr("汇合了", "Merges")}</span>
          {merged.map((item) => <button key={item.id} title={tr("切换到这条线", "Switch to this line")} onClick={() => onPick(item.id, true)}>{shortTitle(item, tr)}</button>)}
        </div>
      )}
      {message.question && (
        <div className="tv-ask">
          <div className="tv-bubble">{message.question}</div>
        </div>
      )}
      <Attachments items={node.attachments} />
      <div className="tv-answer">
        <header className="tv-meta">
          <i className={`tv-dot ${node.type || "thought"}`} />
          <span className="tv-who">{who}</span>
          {index === 0 && <span className="tv-tag">{tr("起点", "Start")}</span>}
          {status && <span className={`tv-status ${message.running ? "live" : node.status}`}>{status}</span>}
        </header>
        {showTitle && <strong className="tv-note-title">{node.title}</strong>}
        {node.thinking && node.type === "conversation" && (
          <details className="tv-thinking"><summary>{tr("思考过程", "Thinking")}</summary><p>{node.thinking}</p></details>
        )}
        {message.answer
          ? <div className="tv-md"><RichMarkdown content={message.answer} onOpenCanvasLink={onOpenCanvasLink} tr={tr} /></div>
          : message.running ? <p className="tv-phase"><span className="tv-pulse" />{node.generationPhase || tr("正在生成…", "Generating…")}</p> : null}
        {node.error && message.answer !== node.error && <p className="tv-error">{node.error}</p>}
      </div>
      <footer className="tv-actions">
        <button onClick={() => onBranch(node)} title={tr("从这里分岔", "Branch from here")}><Icon d={ICONS.branch} /><span>{tr("从这里分岔", "Branch from here")}</span></button>
        <button onClick={() => onLocate(node)} title={tr("在画布上查看", "Show on canvas")}><Icon d={ICONS.locate} /><span>{tr("画布", "Canvas")}</span></button>
        <button onClick={() => onCopy([message.question, message.answer].filter(Boolean).join("\n\n"))} title={tr("复制", "Copy")}><Icon d={ICONS.copy} /><span>{tr("复制", "Copy")}</span></button>
        {message.running && <button className="danger" onClick={() => onStop(node)} title={tr("停止", "Stop")}><Icon d={ICONS.stop} /><span>{tr("停止", "Stop")}</span></button>}
      </footer>
    </article>
  );
});

// Reads one line of the canvas as a conversation. The canvas stays the source of truth:
// every action here (branch, locate, switch line) works on the same cards.
export function ThreadView({ index, leafId, focusId, composerFrom, canAsk, tr, statusLabel, language, onSelect, onBranch, onLocate, onCopy, onStop, onOpenCanvasLink, onCopyCanvasLink, onDeleteNode, onClose }) {
  const panelRef = useRef(null);
  const scrollRef = useRef(null);
  const stickRef = useRef(false);
  const [menu, setMenu] = useState(null);
  useExitAnimation(panelRef, { duration: 200, to: "translateX(24px) scale(.985)", inPlace: true });
  const entries = useMemo(() => buildThread(index, leafId), [index, leafId]);
  const leaf = entries[entries.length - 1]?.node;
  const root = entries[0]?.node;

  // Bring the card of interest into view whenever it changes.
  useEffect(() => {
    const box = scrollRef.current;
    if (!box || !focusId) return;
    const el = box.querySelector(`[data-thread-id="${CSS.escape(focusId)}"]`);
    if (!el) return;
    const atLeaf = focusId === leafId && entries.length > 1;
    stickRef.current = atLeaf;
    if (atLeaf) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
    else box.scrollTo({ top: Math.max(0, el.offsetTop - 12), behavior: "smooth" });
  }, [focusId, leafId]);

  // While an answer streams in at the bottom, stay with it unless the reader scrolled away.
  const leafLive = Boolean(leaf && threadMessage(leaf).running);
  const leafSize = `${leaf?.id}:${leaf?.content?.length || 0}`;
  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (box && leafLive && stickRef.current) box.scrollTop = box.scrollHeight;
  }, [leafSize]);

  // When the composer opens, lift the card it branches from above it.
  useEffect(() => {
    const box = scrollRef.current;
    if (!box || !composerFrom) return;
    stickRef.current = composerFrom === leafId;
    if (stickRef.current) { box.scrollTo({ top: box.scrollHeight, behavior: "smooth" }); return; }
    const el = box.querySelector(`[data-thread-id="${CSS.escape(composerFrom)}"]`);
    if (el) box.scrollTo({ top: Math.max(0, el.offsetTop - 12), behavior: "smooth" });
  }, [composerFrom]);

  const pick = (id, exact) => onSelect(exact ? id : newestLeaf(index, id) || id, id);
  const asking = Boolean(composerFrom);
  return (
    <aside ref={panelRef} className={`tv ${asking ? "asking" : ""}`} aria-label={tr("线程视图", "Thread view")}>
      <header className="tv-head">
        <button className="tv-back" onClick={onClose} aria-label={tr("返回画布", "Back to canvas")}><Icon d={ICONS.back} /><span>{tr("画布", "Canvas")}</span></button>
        <div className="tv-heading">
          <strong>{tr("线程", "Thread")}</strong>
          <span>{root ? tr(`${shortTitle(root, tr)} · ${entries.length} 张卡片`, `${shortTitle(root, tr)} · ${entries.length} cards`) : ""}</span>
        </div>
        <button className="tv-close" onClick={onClose} aria-label={tr("关闭线程视图", "Close thread view")} title={`${tr("关闭线程视图", "Close thread view")} (T)`}><Icon d={ICONS.close} /></button>
      </header>
      <div className="tv-scroll" ref={scrollRef} onScroll={(event) => { const el = event.currentTarget; stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {entries.length ? entries.map((entry, i) => (
          <Entry key={entry.node.id} index={i} entry={entry} focused={entry.node.id === focusId} branching={entry.node.id === composerFrom}
            tr={tr} statusLabel={statusLabel} language={language} onPick={pick} onBranch={onBranch} onLocate={onLocate} onCopy={onCopy} onStop={onStop} onOpenCanvasLink={onOpenCanvasLink}
            onContextMenu={(event, node) => {
              if (event.target.closest("input, textarea")) return;
              event.preventDefault();
              event.stopPropagation();
              setMenu({ node, x: event.clientX, y: event.clientY, openedAt: Date.now() });
            }} />
        )) : <p className="tv-empty">{tr("选一张卡片，就能在这里按对话顺序阅读它所在的那条线。", "Pick a card to read its line here as a conversation.")}</p>}
        <div className="tv-tail" />
      </div>
      {canAsk && leaf && !asking && (
        <button className="tv-ask-bar" onClick={() => onBranch(leaf)}>
          <span>{tr("继续追问…", "Ask a follow-up…")}</span><kbd>↵</kbd>
        </button>
      )}
      {menu && (() => {
        const node = menu.node;
        const msg = threadMessage(node);
        return (
          <ContextMenu
            x={menu.x}
            y={menu.y}
            openKey={`tv:${node.id}:${menu.x}:${menu.y}:${menu.openedAt}`}
            ariaLabel={shortTitle(node, tr)}
            header={{
              badgeTone: node.type || "conversation",
              title: shortTitle(node, tr),
              pill: node.model || (node.type === "thought" ? tr("想法", "Idea") : "AI"),
            }}
            sections={[
              [
                {
                  id: "tv-branch",
                  icon: "branch",
                  label: tr("从这里分岔", "Branch from here"),
                  onSelect: () => onBranch(node),
                },
                {
                  id: "tv-locate",
                  icon: "locate",
                  label: tr("在画布上查看", "Show on canvas"),
                  onSelect: () => onLocate(node),
                },
                {
                  id: "tv-copy",
                  icon: "copy",
                  label: tr("复制", "Copy"),
                  onSelect: () => onCopy([msg.question, msg.answer].filter(Boolean).join("\n\n")),
                },
                onCopyCanvasLink && {
                  id: "tv-copy-link",
                  icon: "link",
                  label: tr("复制画布链接", "Copy canvas link"),
                  onSelect: () => onCopyCanvasLink(node),
                },
              ],
              onDeleteNode ? [
                {
                  id: "tv-delete",
                  icon: "trash",
                  label: tr("删除节点", "Delete node"),
                  danger: true,
                  onSelect: () => onDeleteNode(node.id),
                },
              ] : null,
            ].filter(Boolean)}
            onClose={() => setMenu(null)}
          />
        );
      })()}
    </aside>
  );
}
