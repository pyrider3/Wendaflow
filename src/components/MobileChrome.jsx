import React from "react";
import { AppIcon } from "./icons.jsx";
import { QuickThoughtSwitch } from "../quick-thought/QuickThoughtSwitch.jsx";
import { isGroupNode } from "../canvas/groups.mjs";

export function MobileMoreMenu({
  saveUi,
  exportMenuOpen,
  setExportMenuOpen,
  exportFormats,
  exportShareable,
  canUndo,
  canRedo,
  undoDelete,
  applyCanvasHistory,
  fitView,
  focusPhoneCanvas,
  nodesCount,
  createGroupFrame,
  minimapOpen,
  setMinimapOpen,
  focusMode,
  setFocusMode,
  quickThought,
  toggleQuickThought,
  quickCopy,
  libraryOpen,
  setLibraryOpen,
  libraryCount,
  toggleFloatingPanel,
  setSearchOpen,
  setCanvasMenuOpen,
  notificationsOpen,
  setNotificationsOpen,
  unreadNotificationCount,
  closeTransientPopovers,
  openSettings,
  onOpenCloud = null,
  saveCanvas,
  autoLayout,
  mobileSelectMode = false,
  onToggleSelectMode = null,
  onClose,
  tr,
  say,
  text,
}) {
  const close = () => {
    onClose();
    setExportMenuOpen(false);
  };
  return (
    <div className="mobile-more-menu" role="menu" aria-label={tr("更多", "More")} onPointerDown={(event) => event.stopPropagation()}>
      <div className="mobile-more-strip">
        <button
          type="button"
          className={saveUi.settled ? "active" : saveUi.unsaved ? "unsaved" : ""}
          disabled={saveUi.state === "saving"}
          onClick={() => { close(); void saveCanvas(); }}
        >
          {saveUi.settled
            ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
            : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h11l3 3v13H5zM8 4v5h8V4M8 20v-6h8v6" /></svg>}
          <span>{saveUi.shortLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            close();
            setCanvasMenuOpen(false);
            setSearchOpen(false);
            setLibraryOpen(false);
            if (onOpenCloud) onOpenCloud();
            else document.querySelector(".cloud-account-button")?.click();
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.2 8.7 3.8 3.8 0 0 0 7 18Z" /></svg>
          <span>{tr("云端", "Cloud")}</span>
        </button>
        <button
          type="button"
          className={exportMenuOpen ? "active" : ""}
          aria-expanded={exportMenuOpen}
          onClick={() => setExportMenuOpen((open) => !open)}
        >
          <AppIcon name="export" />
          <span>{tr("导出", "Export")}</span>
        </button>
        <button type="button" onClick={() => { close(); autoLayout(); }}>
          <AppIcon name="arrange" />
          <span>{tr("整理", "Arrange")}</span>
        </button>
      </div>
      {exportMenuOpen && (
        <div className="mobile-more-export" role="group" aria-label={say("导出与分享", "Export and share")}>
          {exportFormats.map(([kind, label, hint]) => (
            <button key={kind} type="button" role="menuitem" onClick={() => { close(); void exportShareable(kind); }}>
              <strong>{label}</strong>
              <small>{hint}</small>
            </button>
          ))}
        </div>
      )}
      <div className="mobile-more-history">
        <button type="button" disabled={!canUndo} onClick={() => { close(); undoDelete(); }}>
          <AppIcon name="undo" />
          <span>{say("撤销", "Undo")}</span>
        </button>
        <button type="button" disabled={!canRedo} onClick={() => { close(); applyCanvasHistory(true); }}>
          <AppIcon name="redo" />
          <span>{say("重做", "Redo")}</span>
        </button>
      </div>
      <div className="mobile-more-group">
        <button type="button" role="menuitem" onClick={() => { close(); fitView(); }}>
          <AppIcon name="fit" />
          <span>{text("fitCanvas")}</span>
        </button>
        {nodesCount > 0 && (
          <button type="button" role="menuitem" onClick={() => { close(); focusPhoneCanvas(); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /></svg>
            <span>{tr("聚焦", "Focus")}</span>
          </button>
        )}
        <button type="button" role="menuitem" onClick={() => { close(); createGroupFrame(); }}>
          <AppIcon name="group" />
          <span>{tr("新建分组框", "New group frame")}</span>
        </button>
        {nodesCount > 0 && onToggleSelectMode && (
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={mobileSelectMode}
            className={mobileSelectMode ? "checked" : ""}
            onClick={() => { close(); onToggleSelectMode(); }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3" strokeDasharray="4 3" /></svg>
            <span>{say("框选卡片", "Box select")}</span>
            {mobileSelectMode && <svg className="menu-check" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-6.5" /></svg>}
          </button>
        )}
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={minimapOpen}
          className={minimapOpen ? "checked" : ""}
          onClick={() => { setMinimapOpen((value) => !value); close(); }}
        >
          <AppIcon name="map" />
          <span>{text("minimap")}</span>
          {minimapOpen && <svg className="menu-check" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-6.5" /></svg>}
        </button>
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={focusMode}
          className={focusMode ? "checked" : ""}
          onClick={() => { setFocusMode((value) => !value); close(); }}
        >
          <AppIcon name="focus" />
          <span>{text("focusPath")}</span>
          {focusMode && <svg className="menu-check" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-6.5" /></svg>}
        </button>
      </div>
      <div className="mobile-more-group">
        <div className="mobile-more-quick">
          <svg className="quick-row-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3 5 14h6l-1 7 9-11h-6l0-7Z" /></svg>
          <QuickThoughtSwitch enabled={quickThought} onToggle={() => { toggleQuickThought(); close(); }} labels={quickCopy} />
        </div>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            close();
            toggleFloatingPanel("library", libraryOpen, setLibraryOpen);
            setSearchOpen(false);
            setCanvasMenuOpen(false);
          }}
        >
          <AppIcon name="library" />
          <span>{text("library")}</span>
          {libraryCount > 0 && <em className="menu-count">{libraryCount}</em>}
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            close();
            setNotificationsOpen((value) => {
              if (!value) {
                closeTransientPopovers({ keep: "notifications" });
                setCanvasMenuOpen(false);
                setSearchOpen(false);
                setLibraryOpen(false);
              }
              return !value;
            });
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
          <span>{tr("通知", "Notifications")}</span>
          {unreadNotificationCount > 0 && <em className="menu-badge">{Math.min(99, unreadNotificationCount)}</em>}
        </button>
        <button type="button" role="menuitem" onClick={() => { close(); openSettings(); }}>
          <AppIcon name="settings" />
          <span>{text("settings")}</span>
          <svg className="menu-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>
        </button>
      </div>
    </div>
  );
}

export function MobileDock({
  selected,
  selectedIds,
  selectedCount,
  nodesCount,
  quickThought,
  quickCopy,
  mobileSelectMode = false,
  onToggleSelectMode,
  onExitSelectMode,
  onGroupSelection,
  onMergeSelection,
  toggleGroupCollapse,
  zoomToGroup,
  openInspector,
  openThread,
  toggleThread,
  createRelativeIdea,
  startBranch,
  openQuickMenu,
  setContextMenu,
  onStartNew,
  onToggleSearch,
  tr,
  say,
  text,
}) {
  const anchorFromEvent = (event) => {
    const rect = event.currentTarget?.getBoundingClientRect?.();
    if (rect) return { x: Math.round(rect.right), y: Math.round(rect.top - 8) };
    return { x: Math.round(window.innerWidth - 24), y: Math.round(window.innerHeight - 96) };
  };

  if (mobileSelectMode || selectedCount > 1) {
    const ids = [...(selectedIds || [])];
    const primaryId = selected?.id || ids.at(-1) || null;
    return (
      <div className="mobile-dock dock-multi" role="toolbar" aria-label={say("框选操作", "Selection actions")} onPointerDown={(event) => event.stopPropagation()}>
        {selectedCount > 0 ? (
          <>
            <span className="dock-count">{say(`已选 ${selectedCount}`, `${selectedCount} selected`)}</span>
            <button type="button" className="dock-btn" onClick={() => onGroupSelection?.()}>
              <AppIcon name="group" />
              <span>{say("成组", "Group")}</span>
            </button>
            {selectedCount > 1 && !quickThought && (
              <button type="button" className="dock-btn dock-primary" onClick={() => onMergeSelection?.()}>
                <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="4" cy="4" r="1.5" /><circle cx="4" cy="12" r="1.5" /><circle cx="12" cy="8" r="1.5" /><path d="M5.4 4.7 10.6 7.3M5.4 11.3 10.6 8.7" /></svg>
                <span>{tr("合并", "Merge")}</span>
              </button>
            )}
            {primaryId && (
              <button
                type="button"
                className="dock-btn dock-circle"
                aria-label={tr("更多", "More")}
                onClick={(event) => {
                  const pos = anchorFromEvent(event);
                  if (quickThought) openQuickMenu({ clientX: pos.x, clientY: pos.y }, primaryId);
                  else setContextMenu({ kind: "node", nodeId: primaryId, ids, x: pos.x, y: pos.y, openedAt: Date.now() });
                }}
              >
                <svg className="ellipsis-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="18" cy="12" r="1.5" /></svg>
              </button>
            )}
            <button type="button" className="dock-btn dock-circle" aria-label={say("完成选择", "Done selecting")} onClick={() => onExitSelectMode?.()}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" /></svg>
            </button>
          </>
        ) : (
          <>
            <span className="dock-hint">{say("拖动框选或轻点卡片", "Drag to box-select or tap cards")}</span>
            <button type="button" className="dock-btn dock-primary" onClick={() => onExitSelectMode?.()}>
              <span>{say("完成", "Done")}</span>
            </button>
          </>
        )}
      </div>
    );
  }

  if (selected && selectedCount === 1) {
    return (
      <div className="mobile-dock dock-selected" role="toolbar" aria-label={selected.title || text("currentNode")} onPointerDown={(event) => event.stopPropagation()}>
        {isGroupNode(selected) ? (
          <>
            <button type="button" className="dock-btn" onClick={() => toggleGroupCollapse(selected.id)}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.6" y="3" width="10.8" height="10" rx="2" /><path d={selected.collapsed ? "M5.4 8h5.2M8 5.4v5.2" : "M5.4 8h5.2"} /></svg>
              <span>{selected.collapsed ? tr("展开", "Expand") : tr("折叠", "Collapse")}</span>
            </button>
            <button type="button" className="dock-btn" onClick={() => zoomToGroup(selected.id)}>
              <AppIcon name="fit" />
              <span>{tr("聚焦", "Focus")}</span>
            </button>
            <button type="button" className="dock-btn" onClick={openInspector}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.2" y="2.8" width="11.6" height="10.4" rx="2" /><path d="M9.6 2.8v10.4" /></svg>
              <span>{tr("详情", "Details")}</span>
            </button>
            <button
              type="button"
              className="dock-btn dock-circle"
              aria-label={tr("更多", "More")}
              onClick={(event) => {
                const pos = anchorFromEvent(event);
                setContextMenu({ kind: "node", nodeId: selected.id, ids: [selected.id], x: pos.x, y: pos.y, openedAt: Date.now() });
              }}
            >
              <svg className="ellipsis-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="18" cy="12" r="1.5" /></svg>
            </button>
          </>
        ) : (
          <>
            <button type="button" className="dock-btn" onClick={() => openThread(selected)}>
              <AppIcon name="thread" />
              <span>{tr("线程", "Thread")}</span>
            </button>
            <button type="button" className="dock-btn dock-primary" onClick={() => quickThought ? createRelativeIdea("child", selected) : startBranch(selected)}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="4.2" cy="3.8" r="1.5" /><circle cx="4.2" cy="12.2" r="1.5" /><circle cx="11.8" cy="6.2" r="1.5" /><path d="M4.2 5.3v5.4M4.2 9.2c0-2 3-1.8 6-2.8" /></svg>
              <span>{tr("追问", "Branch")}</span>
            </button>
            <button type="button" className="dock-btn" onClick={openInspector}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.2" y="2.8" width="11.6" height="10.4" rx="2" /><path d="M9.6 2.8v10.4" /></svg>
              <span>{tr("详情", "Details")}</span>
            </button>
            <button
              type="button"
              className="dock-btn dock-circle"
              aria-label={tr("更多", "More")}
              onClick={(event) => {
                const pos = anchorFromEvent(event);
                if (quickThought) openQuickMenu({ clientX: pos.x, clientY: pos.y }, selected.id);
                else setContextMenu({ kind: "node", nodeId: selected.id, ids: [selected.id], x: pos.x, y: pos.y, openedAt: Date.now() });
              }}
            >
              <svg className="ellipsis-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="18" cy="12" r="1.5" /></svg>
            </button>
          </>
        )}
      </div>
    );
  }

  if (nodesCount > 0 || quickThought) {
    return (
      <div className="mobile-dock dock-idle" role="toolbar" aria-label={tr("主导航", "Main navigation")} onPointerDown={(event) => event.stopPropagation()}>
        <button type="button" className="dock-btn" aria-label={tr("线程视图", "Thread view")} onClick={() => toggleThread()}>
          <AppIcon name="thread" />
          <span>{tr("线程", "Thread")}</span>
        </button>
        <button type="button" className="dock-btn dock-primary dock-add" aria-label={quickThought ? quickCopy.create : tr("新起点", "New start")} onClick={onStartNew}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
        {nodesCount > 0 && onToggleSelectMode && (
          <button type="button" className="dock-btn" aria-label={say("框选卡片", "Box select")} onClick={() => onToggleSelectMode()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3.2" strokeDasharray="4 3" /></svg>
            <span>{say("框选", "Select")}</span>
          </button>
        )}
        <button type="button" className="dock-btn dock-circle" aria-label={text("search")} onClick={onToggleSearch}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 4 4" /></svg>
        </button>
      </div>
    );
  }

  return null;
}
