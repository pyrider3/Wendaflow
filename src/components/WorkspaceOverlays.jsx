import React, { useEffect, useRef, useState } from "react";
import { isGroupNode, sortNodesForRender, visualGroupRect } from "../canvas/groups.mjs";
import { formatCanvasLink } from "../canvas/canvasLinks.mjs";
import { ContextMenu } from "./ContextMenu.jsx";
import { useExitAnimation } from "./useExitAnimation.js";
import "./search-global.css";

function HighlightText({ text: raw, query }) {
  const source = String(raw || "");
  const term = String(query || "").trim();
  if (!term || !source) return source;
  const idx = source.toLowerCase().indexOf(term.toLowerCase());
  if (idx < 0) return source;
  return (
    <>
      {source.slice(0, idx)}
      <mark className="search-hl">{source.slice(idx, idx + term.length)}</mark>
      {source.slice(idx + term.length)}
    </>
  );
}

export function SearchPanel({
  searchQuery,
  setSearchQuery,
  searchScope = "all",
  setSearchScope,
  searchResults,
  globalSearchResults = [],
  searchedCanvasCount = 1,
  focusSearchResult,
  onOpenGlobalResult,
  onCopyText,
  activeCanvasName = "",
  onClose,
  copy,
  tr,
  text,
}) {
  const panelRef = useRef(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  useExitAnimation(panelRef, { duration: 170, to: "translateY(-8px) scale(.975)", inPlace: true });

  const isAll = searchScope === "all" && Boolean(setSearchScope);
  const items = isAll ? globalSearchResults : searchResults;
  const [activeIdx, setActiveIdx] = useState(0);
  const [menu, setMenu] = useState(null);

  useEffect(() => {
    setActiveIdx(0);
  }, [searchQuery, searchScope]);

  useEffect(() => {
    if (activeIdx >= items.length && items.length > 0) setActiveIdx(items.length - 1);
  }, [items.length, activeIdx]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector('[data-active="true"]');
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIdx]);

  const openItem = (index) => {
    const item = items[index];
    if (!item) return;
    if (isAll) onOpenGlobalResult?.(item);
    else focusSearchResult?.(item);
  };

  const handleKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (items.length) setActiveIdx((i) => (i + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length) setActiveIdx((i) => (i - 1 + items.length) % items.length);
    } else if (event.key === "Enter" && !event.nativeEvent?.isComposing) {
      if (items.length) {
        event.preventDefault();
        openItem(activeIdx);
      }
    } else if (event.key === "Tab" && setSearchScope) {
      event.preventDefault();
      setSearchScope(searchScope === "all" ? "current" : "all");
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose?.();
    }
  };

  return (
    <section ref={panelRef} className="search-panel" onKeyDown={handleKeyDown}>
      <div className="search-input">
        <svg className="search-input-icon" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="4.8" />
          <path d="m10.8 10.8 3 3" />
        </svg>
        <input
          ref={inputRef}
          autoFocus
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder={
            isAll && tr
              ? tr("跨全部画布搜索标题、正文、标签…", "Search titles, content, and tags across all canvases…")
              : text("searchPlaceholder")
          }
        />
        {searchQuery && (
          <button
            type="button"
            className="search-clear-btn"
            aria-label={tr ? tr("清空搜索", "Clear search") : "Clear"}
            onClick={() => {
              setSearchQuery("");
              inputRef.current?.focus();
            }}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
          </button>
        )}
        <small>{"Esc"}</small>
        <button type="button" className="search-close-mobile" aria-label={text("close")} onClick={onClose}>{"×"}</button>
      </div>
      {setSearchScope && tr && (
        <div className="search-scope-bar">
          <div
            className="search-scope-tabs"
            role="tablist"
            aria-label={tr("搜索范围", "Search scope")}
            style={{ "--scope-i": searchScope === "all" ? 1 : 0 }}
          >
            <i className="search-scope-thumb" aria-hidden="true" />
            <button
              type="button"
              role="tab"
              aria-selected={searchScope === "current"}
              className={`search-scope-tab ${searchScope === "current" ? "active" : ""}`}
              onClick={() => setSearchScope("current")}
            >
              {tr("当前画布", "Current canvas")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={searchScope === "all"}
              className={`search-scope-tab ${searchScope === "all" ? "active" : ""}`}
              onClick={() => setSearchScope("all")}
            >
              {tr("全部画布", "All canvases")}
            </button>
          </div>
          {isAll && (
            <span className="search-scope-meta">
              {tr("{0} 个画布", "{0} canvases").replace("{0}", String(searchedCanvasCount))}
            </span>
          )}
        </div>
      )}
      <div className="search-results" ref={listRef}>
        {isAll ? (
          items.length ? items.map((hit, idx) => (
            <button
              key={hit.key}
              type="button"
              className={idx === activeIdx ? "active" : ""}
              data-active={idx === activeIdx ? "true" : undefined}
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => onOpenGlobalResult?.(hit)}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setMenu({ kind: "global", hit, x: event.clientX, y: event.clientY, openedAt: Date.now() });
              }}
            >
              <span className={`result-dot ${hit.nodeType}`} />
              <div>
                <span className="search-result-head">
                  <strong><HighlightText text={hit.title} query={searchQuery} /></strong>
                  <span className={`search-canvas-pill ${hit.isCurrentCanvas ? "current" : ""}`}>
                    {hit.canvasName || (tr ? tr("未命名画布", "Untitled canvas") : "Canvas")}
                  </span>
                </span>
                <small><HighlightText text={hit.snippet} query={searchQuery} /></small>
              </div>
              <em>{hit.model || copy.idea}</em>
            </button>
          )) : <p>{text("noResults")}</p>
        ) : (
          items.length ? items.map((node, idx) => (
            <button
              key={node.id}
              type="button"
              className={idx === activeIdx ? "active" : ""}
              data-active={idx === activeIdx ? "true" : undefined}
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => focusSearchResult(node)}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setMenu({ kind: "local", node, x: event.clientX, y: event.clientY, openedAt: Date.now() });
              }}
            >
              <span className={`result-dot ${node.type}`} />
              <div>
                <strong><HighlightText text={node.title} query={searchQuery} /></strong>
                <small><HighlightText text={node.prompt || node.content} query={searchQuery} /></small>
              </div>
              <em>{node.model || copy.idea}</em>
            </button>
          )) : <p>{text("noResults")}</p>
        )}
      </div>
      <footer className="search-footer-row">
        <span>{items.length} {text("results")}</span>
        <span className="search-kbd-legend">
          <span><kbd>↑↓</kbd> {tr ? tr("选择", "Navigate") : "Navigate"}</span>
          <span><kbd>↵</kbd> {tr ? tr("跳转", "Open") : "Open"}</span>
          {setSearchScope && <span><kbd>Tab</kbd> {tr ? tr("范围", "Scope") : "Scope"}</span>}
        </span>
      </footer>
      {menu && tr && (() => {
        const isGlobalHit = menu.kind === "global";
        const title = isGlobalHit ? menu.hit.title : menu.node.title;
        const cName = isGlobalHit ? menu.hit.canvasName : activeCanvasName;
        const link = formatCanvasLink(cName, title);
        return (
          <ContextMenu
            x={menu.x}
            y={menu.y}
            openKey={`sr:${isGlobalHit ? menu.hit.key : menu.node.id}:${menu.x}:${menu.y}:${menu.openedAt}`}
            ariaLabel={title || tr("搜索结果", "Search result")}
            header={{
              badgeTone: (isGlobalHit ? menu.hit.nodeType : menu.node.type) || "thought",
              title: title || tr("未命名卡片", "Untitled card"),
              pill: cName || undefined,
            }}
            sections={[
              [
                {
                  id: "sr-open",
                  icon: "locate",
                  label: tr("打开并定位", "Open and locate"),
                  onSelect: () => {
                    if (isGlobalHit) onOpenGlobalResult?.(menu.hit);
                    else focusSearchResult?.(menu.node);
                  },
                },
                link && onCopyText && {
                  id: "sr-copy-link",
                  icon: "link",
                  label: tr("复制画布链接", "Copy canvas link"),
                  onSelect: () => onCopyText(link),
                },
                onCopyText && {
                  id: "sr-copy-title",
                  icon: "copy",
                  label: tr("复制标题", "Copy title"),
                  onSelect: () => onCopyText(title || ""),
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

export function LibraryPanel({
  libraryItems,
  libraryUploadRef,
  nodes,
  branchSource,
  addAttachments,
  setRootComposerOpen,
  openLibraryItem,
  focusSearchResult,
  addLibraryItemToInput,
  removeLibraryItem,
  onClose,
  tr,
  text,
}) {
  const [menu, setMenu] = useState(null);
  return (
    <section className="library-panel">
      <header>
        <div>
          <span>{text("currentCanvas")}</span>
          <h2>{text("library")}</h2>
        </div>
        <button aria-label={text("close")} onClick={onClose}>{"×"}</button>
      </header>
      <div className="library-upload">
        <button onClick={() => libraryUploadRef.current?.click()}>{text("uploadCurrent")}</button>
        <input
          ref={libraryUploadRef}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            addAttachments(event);
            if (nodes.length && !branchSource) setRootComposerOpen(true);
          }}
        />
        <span>{tr("图片、PDF、文本、代码及常见文件", "Images, PDFs, text, code, and common files")}</span>
      </div>
      <div className="library-list">
        {libraryItems.length ? libraryItems.map((item) => (
          <article
            key={`${item.nodeId || "draft"}-${item.id}`}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setMenu({ item, x: event.clientX, y: event.clientY, openedAt: Date.now() });
            }}
          >
            <button className="library-preview" onClick={() => openLibraryItem(item)}>
              {item.dataUrl?.startsWith("data:image/")
                ? <img src={item.dataUrl} alt="" />
                : <span>{item.name.split(".").pop()?.slice(0, 5).toUpperCase() || "FILE"}</span>}
            </button>
            <div>
              <strong>{item.name}</strong>
              <small>{item.nodeTitle} · {Math.max(1, Math.ceil((item.size || item.text?.length || 0) / 1024))} {"KB"}</small>
            </div>
            <div className="library-actions">
              {item.nodeId && (
                <button onClick={() => { focusSearchResult(nodes.find((node) => node.id === item.nodeId)); onClose(); }}>
                  {tr("定位", "Locate")}
                </button>
              )}
              <button onClick={() => addLibraryItemToInput(item)}>{tr("使用", "Use")}</button>
              <button className="remove" onClick={() => removeLibraryItem(item)}>{tr("移除", "Remove")}</button>
            </div>
          </article>
        )) : <p>{text("libraryEmpty")}</p>}
      </div>
      <footer>
        {libraryItems.length} {tr("项资料", "items")} · {tr("文件随当前画布保存", "Files are saved with the current canvas")}
      </footer>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          openKey={`lib:${menu.item.id}:${menu.x}:${menu.y}:${menu.openedAt}`}
          ariaLabel={menu.item.name}
          header={{
            badgeTone: "thought",
            title: menu.item.name,
            pill: menu.item.nodeTitle || undefined,
          }}
          sections={[
            [
              {
                id: "lib-open",
                icon: "inspector",
                label: tr("打开", "Open"),
                onSelect: () => openLibraryItem(menu.item),
              },
              {
                id: "lib-use",
                icon: "plus",
                label: tr("加入当前输入", "Add to composer"),
                onSelect: () => addLibraryItemToInput(menu.item),
              },
              menu.item.nodeId && {
                id: "lib-locate",
                icon: "locate",
                label: tr("定位来源卡片", "Locate source card"),
                onSelect: () => {
                  const found = nodes.find((node) => node.id === menu.item.nodeId);
                  if (found) focusSearchResult(found);
                  onClose();
                },
              },
            ],
            [
              {
                id: "lib-remove",
                icon: "trash",
                label: tr("移除", "Remove"),
                danger: true,
                onSelect: () => removeLibraryItem(menu.item),
              },
            ],
          ]}
          onClose={() => setMenu(null)}
        />
      )}
    </section>
  );
}

export function CanvasMiniMap({
  visibleNodes,
  nodeSizes,
  selectedIds,
  miniBounds,
  withInspector,
  onNavigate,
  text,
}) {
  return (
    <section className={`minimap ${withInspector ? "with-inspector" : ""}`} onPointerDown={onNavigate} aria-label={text("minimap")}>
      <div className="minimap-stage">
        {sortNodesForRender(visibleNodes, nodeSizes).map((node) => {
          const box = visualGroupRect(node, nodeSizes);
          return (
            <i
              key={node.id}
              className={`${isGroupNode(node) ? "group" : ""} ${node.collapsed ? "collapsed" : ""} ${selectedIds.has(node.id) ? "selected" : ""}`}
              style={{
                left: `${((box.x - miniBounds.minX) / miniBounds.width) * 100}%`,
                top: `${((box.y - miniBounds.minY) / miniBounds.height) * 100}%`,
                width: `${Math.max(3, (box.width / miniBounds.width) * 100)}%`,
                height: `${Math.max(3, (box.height / miniBounds.height) * 100)}%`,
              }}
            />
          );
        })}
      </div>
      <span>{text("navigate")}</span>
    </section>
  );
}

export function MergeWorkbench({
  selectedIds,
  selectedId,
  nodes,
  mergeGoal,
  setMergeGoal,
  mergeGoalLabel,
  onClose,
  onCreateMergedBranch,
  tr,
}) {
  return (
    <section className="merge-workbench">
      <header>
        <div>
          <small>{tr("合并工作台", "Merge workspace")}</small>
          <strong>{tr(`${selectedIds.size} 个节点将作为显式上下文`, `${selectedIds.size} nodes will be explicit context`)}</strong>
        </div>
        <button onClick={onClose}>{"×"}</button>
      </header>
      <div className="merge-goals">
        {["综合结论", "并列比较", "找出冲突", "制定行动"].map((goal) => (
          <button key={goal} className={mergeGoal === goal ? "active" : ""} onClick={() => setMergeGoal(goal)}>
            {mergeGoalLabel(goal)}
          </button>
        ))}
      </div>
      <div className="merge-items">
        {[...selectedIds].map((id, index) => {
          const node = nodes.find((item) => item.id === id);
          return node && <span key={id}><i>{index + 1}</i>{node.title}</span>;
        })}
      </div>
      <footer>
        <small>{tr("第一个选中节点为起点；其余节点只会附加到这一次新分支的上下文，不会改写原节点关系。", "The first node is the starting point. Other nodes add context to this branch only; existing links stay unchanged.")}</small>
        <button onClick={() => onCreateMergedBranch(selectedId)}>{tr("创建合并分支", "Create merged branch")}</button>
      </footer>
    </section>
  );
}

export function RelationEditorPopover({
  editingRelation,
  closing,
  onChangeType,
  onRemove,
  onDone,
  tr,
}) {
  return (
    <div className={`relation-editor-popover ${closing ? "closing" : ""}`}>
      <span>
        {tr("正在编辑", "Editing ")}
        {editingRelation.type === "merge" ? tr("合并", "merge") : tr("引用", "reference")}
        {tr("连线", " link")}
      </span>
      <div>
        {[["reference", tr("引用", "Reference")], ["merge", tr("合并", "Merge")]].map(([type, label]) => (
          <button key={type} className={editingRelation.type === type ? "active" : ""} onClick={() => onChangeType(type)}>
            {label}
          </button>
        ))}
        <button className="remove" onClick={onRemove}>{tr("删除", "Delete")}</button>
      </div>
      <button className="relation-cancel" onClick={onDone}>{tr("完成", "Done")}</button>
    </div>
  );
}
