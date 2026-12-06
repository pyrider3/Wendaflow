import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useExitAnimation } from "../components/useExitAnimation.js";
import "./selection-branch.css";

function PopoverBar({ pop, node, onBranchQuote, onExtractQuote, onCopyQuote, clearSelection, tr }) {
  const barRef = useRef(null);
  useExitAnimation(barRef, { duration: 130, to: "translateY(4px) scale(.95)", inPlace: true });

  return (
    <div
      ref={barRef}
      className="sel-branch-pop"
      role="toolbar"
      aria-label={tr("划词快捷操作", "Selection quick actions")}
      style={{ left: `${pop.x}px`, top: `${pop.y}px` }}
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <button
        type="button"
        className="sel-branch-primary"
        onClick={(event) => {
          event.stopPropagation();
          const quote = pop.text;
          clearSelection();
          onBranchQuote?.(node, quote);
        }}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4.5 2.5v11M4.5 9c0-2.6 2.2-3.6 7-3.6M9.4 3.2l2.2 2.2-2.2 2.2" />
        </svg>
        <span>{tr("就这段追问", "Ask about this")}</span>
      </button>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          const quote = pop.text;
          clearSelection();
          onExtractQuote?.(node, quote);
        }}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <rect x="2.5" y="3" width="11" height="10" rx="2" />
          <path d="M8 6v4M6 8h4" />
        </svg>
        <span>{tr("拆成卡片", "Extract card")}</span>
      </button>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          const quote = pop.text;
          clearSelection();
          onCopyQuote?.(quote);
        }}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <rect x="5.5" y="5.5" width="7" height="8" rx="1.4" />
          <path d="M3.5 10.5v-7a1 1 0 0 1 1-1h6" />
        </svg>
        <span>{tr("复制", "Copy")}</span>
      </button>
    </div>
  );
}

// Floating micro-toolbar when the user highlights text inside any canvas card or chat message:
// lets them branch a follow-up question about that exact quote, extract it as a child card, or copy it.
export function SelectionBranchPopover({
  disabled = false,
  nodes,
  onBranchQuote,
  onExtractQuote,
  onCopyQuote,
  tr,
}) {
  const [pop, setPop] = useState(null);

  useEffect(() => {
    if (disabled) {
      setPop(null);
      return undefined;
    }

    let timer = 0;
    const inspectSelection = () => {
      const sel = window.getSelection?.();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setPop(null);
        return;
      }
      const text = String(sel.toString() || "").replace(/\s+/g, " ").trim();
      if (text.length < 2 || text.length > 800) {
        setPop(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const container = range.commonAncestorContainer;
      const el = container?.nodeType === 1 ? container : container?.parentElement;
      if (!el || el.closest("input, textarea, [contenteditable='true'], .inline-node-editor, .quick-thought-editor, .composer, .sx")) {
        setPop(null);
        return;
      }
      const cardEl = el.closest("[data-node-id], [data-thread-id]");
      if (!cardEl) {
        setPop(null);
        return;
      }
      if (!el.closest(".markdown-content, .node-body, .card-prompt, .tv-md, .tv-bubble, .cm-md, .cm-bubble")) {
        setPop(null);
        return;
      }
      const nodeId = cardEl.getAttribute("data-node-id") || cardEl.getAttribute("data-thread-id");
      if (!nodeId) {
        setPop(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) {
        setPop(null);
        return;
      }
      const width = 324;
      const inChat = Boolean(el.closest(".cm-shell"));
      const minLeft = !inChat && window.innerWidth > 700 ? 78 : 12;
      const minTop = inChat ? 64 : 62;
      const x = Math.max(minLeft, Math.min(window.innerWidth - width - 12, rect.left + rect.width / 2 - width / 2));
      const preferAbove = rect.top > minTop + 44 && rect.top < window.innerHeight - 40;
      const rawY = preferAbove ? rect.top - 46 : rect.bottom + 10;
      const y = Math.max(minTop, Math.min(window.innerHeight - 52, rawY));
      setPop({ nodeId, text, x: Math.round(x), y: Math.round(y) });
    };

    const scheduleCheck = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(inspectSelection, 85);
    };
    const clearOnKey = (event) => {
      if (event.key === "Escape") setPop(null);
    };
    const clearOnScroll = () => setPop(null);

    document.addEventListener("mouseup", scheduleCheck);
    document.addEventListener("keyup", scheduleCheck);
    document.addEventListener("selectionchange", scheduleCheck);
    document.addEventListener("keydown", clearOnKey);
    window.addEventListener("wheel", clearOnScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mouseup", scheduleCheck);
      document.removeEventListener("keyup", scheduleCheck);
      document.removeEventListener("selectionchange", scheduleCheck);
      document.removeEventListener("keydown", clearOnKey);
      window.removeEventListener("wheel", clearOnScroll);
    };
  }, [disabled]);

  if (!pop || disabled) return null;
  const node = nodes.find((item) => item.id === pop.nodeId);
  if (!node) return null;

  const clearSelection = () => {
    setPop(null);
    try {
      window.getSelection?.()?.removeAllRanges();
    } catch {
      /* ignore */
    }
  };

  const portalHost =
    (typeof document !== "undefined" && document.querySelector(".app-shell")) || document.body;

  return createPortal(
    <PopoverBar
      pop={pop}
      node={node}
      onBranchQuote={onBranchQuote}
      onExtractQuote={onExtractQuote}
      onCopyQuote={onCopyQuote}
      clearSelection={clearSelection}
      tr={tr}
    />,
    portalHost,
  );
}
