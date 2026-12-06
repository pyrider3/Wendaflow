import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  FOLDER_COLORS,
  queryLibrary,
  folderParentId,
  folderChildren,
  folderBreadcrumb,
  countFolderItems,
  folderPathLabel,
  canMoveFolder,
  flattenFolders,
  computeDragAutoScrollDelta,
} from '../canvas/library.mjs';
import './canvas-workspace.css';
import { CanvasPicker } from './CanvasPicker.jsx';
import { ContextMenu } from './ContextMenu.jsx';

const EXPANDED_FOLDERS_KEY = 'wendaflow-expanded-folders-v1';

const labels = (say) => [
  ['recent', say('最近使用', 'Recent')],
  ['all', say('全部画布', 'All canvases')],
  ['starred', say('收藏', 'Starred')],
  ['trash', say('回收站', 'Trash')],
];

const folderColorLabel = (color, say) =>
  ({
    default: say('默认绿', 'Sage'),
    blue: say('海蓝', 'Blue'),
    amber: say('暖琥珀', 'Amber'),
    coral: say('珊瑚红', 'Coral'),
    purple: say('紫罗兰', 'Purple'),
    slate: say('石墨灰', 'Slate'),
  }[color] || say('默认绿', 'Sage'));

function readExpandedFolders() {
  try {
    const raw = JSON.parse(localStorage.getItem(EXPANDED_FOLDERS_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && id) : []);
  } catch {
    return new Set();
  }
}

function writeExpandedFolders(set) {
  try {
    localStorage.setItem(EXPANDED_FOLDERS_KEY, JSON.stringify([...set]));
  } catch {}
}

function FolderGlyph({ open = false }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {open ? (
        <path d="M3.5 6.5A2 2 0 0 1 5.5 4.5h4.2l1.8 2h7a2 2 0 0 1 2 2v1.2H6.4a2 2 0 0 0-1.9 1.4L3.5 14V6.5Zm2.9 4.7h14.1l-1.7 6.8a2 2 0 0 1-1.9 1.5H5.2a1.7 1.7 0 0 1-1.6-2.2l1.3-4.7a2 2 0 0 1 1.5-1.4Z" />
      ) : (
        <path d="M3.5 6.5A2 2 0 0 1 5.5 4.5h4.2l1.8 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11Z" />
      )}
    </svg>
  );
}

function FolderPlusGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.5 6.5A2 2 0 0 1 5.5 4.5h4.2l1.8 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11Z" />
      <path className="folder-plus-mark" d="M12 10.2v5.6M9.2 13h5.6" />
    </svg>
  );
}

function parseCanvasDrop(dataTransfer) {
  const raw = dataTransfer.getData('application/x-wendaflow-canvas');
  if (!raw) return [];
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string' && id) : [];
    } catch {
      return [];
    }
  }
  return [raw];
}

export function CanvasPreview({ summary }) {
  const nodes = summary?.nodes || [];
  if (!nodes.length) {
    return (
      <div className="canvas-preview-empty" aria-hidden="true">
        <svg viewBox="0 0 60 40">
          <rect x="12" y="6" width="36" height="28" rx="3" />
          <path d="M25 20h10M30 15v10" />
        </svg>
      </div>
    );
  }
  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  const spanX = Math.max(...nodes.map((n) => n.x + 180)) - minX;
  const spanY = Math.max(...nodes.map((n) => n.y + 90)) - minY;
  const scale = Math.min(270 / Math.max(spanX, 1), 124 / Math.max(spanY, 1));
  const point = (n) => ({
    x: 25 + (270 - spanX * scale) / 2 + (n.x - minX) * scale,
    y: 18 + (124 - spanY * scale) / 2 + (n.y - minY) * scale,
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return (
    <svg className="canvas-miniature" viewBox="0 0 320 160" aria-hidden="true">
      {nodes.map((n) => {
        const parent = byId.get(n.parentId);
        if (!parent) return null;
        const a = point(parent);
        const b = point(n);
        return (
          <path
            key={'e' + n.id}
            d={`M${a.x + 140 * scale} ${a.y + 30 * scale}C${(a.x + b.x) / 2 + 70 * scale} ${a.y + 30 * scale} ${(a.x + b.x) / 2} ${b.y + 30 * scale} ${b.x} ${b.y + 30 * scale}`}
          />
        );
      })}
      {nodes.map((n) => {
        const p = point(n);
        const w = Math.max(10, 140 * scale);
        const h = Math.max(7, 60 * scale);
        const font = Math.min(9, Math.max(5, 20 * scale));
        return (
          <g key={n.id}>
            <rect className={'mini-' + n.type} x={p.x} y={p.y} width={w} height={h} rx={Math.min(4, 8 * scale)} />
            {w > 20 && (
              <text className={'mini-label-' + n.type} x={p.x + 3} y={p.y + h / 2} fontSize={font} dominantBaseline="middle">
                {(n.label || '').slice(0, Math.max(1, Math.floor((w - 6) / font)))}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function CanvasSidebar({
  items,
  groups,
  filter,
  onFilter,
  onOpen,
  onHome,
  onCollapse,
  onCreate,
  onGroup,
  onMove,
  onSwitch,
  activeId,
  homeActive,
  say,
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const recent = queryLibrary(items).slice(0, 9);
  const flatGroups = flattenFolders(groups);
  const drop = (e, id) => {
    e.preventDefault();
    const ids = parseCanvasDrop(e.dataTransfer);
    if (ids.length) onMove(ids, id);
  };
  return (
    <aside className="canvas-sidebar" aria-label={say('画布侧栏', 'Canvas sidebar')}>
      <header>
        <button type="button" className="sidebar-home" onClick={onHome}>
          {say('我的画布', 'My canvases')}
        </button>
        <button type="button" className="workspace-icon" aria-label={say('收起画布侧栏', 'Collapse canvas sidebar')} onClick={onCollapse}>
          ‹
        </button>
      </header>
      <button type="button" className="workspace-search" onClick={onSwitch}>
        <span>⌕　{say('快速切换画布', 'Switch canvas')}</span>
        <kbd>Ctrl P</kbd>
      </button>
      <button type="button" className={`workspace-primary sidebar-create ${homeActive ? 'home-secondary' : ''}`} onClick={onCreate}>
        ＋ {say('新建画布', 'New canvas')}
      </button>
      <nav className="workspace-categories">
        {labels(say).map(([id, label]) => (
          <button type="button" key={id} aria-label={label} className={filter === id ? 'active' : ''} onClick={() => onFilter(id)}>
            <span>{id === 'starred' ? '☆' : id === 'trash' ? '▱' : id === 'recent' ? '◷' : '▦'}</span>
            {label}
            {id === 'trash' && <small>{items.filter((c) => c.trashedAt).length || ''}</small>}
          </button>
        ))}
      </nav>
      <div className="workspace-sidebar-section">
        <div className="sidebar-section-heading">
          <span>{say('文件夹', 'Folders')}</span>
          <button type="button" className="workspace-icon" aria-label={say('新建文件夹', 'New folder')} onClick={() => setAdding(!adding)}>
            ＋
          </button>
        </div>
        {adding && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) {
                onGroup(name.trim());
                setName('');
                setAdding(false);
              }
            }}
          >
            <input
              autoFocus
              aria-label={say('文件夹名称', 'Folder name')}
              placeholder={say('文件夹名称，Enter 创建', 'Folder name, Enter to create')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setAdding(false);
                }
              }}
            />
          </form>
        )}
        {flatGroups.map(({ folder: g, depth }) => (
          <button
            type="button"
            key={g.id}
            style={{ '--folder-depth': depth }}
            className={`workspace-group ${filter === 'group:' + g.id ? 'active' : ''}`}
            onClick={() => onFilter('group:' + g.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => drop(e, g.id)}
          >
            <span className="workspace-group-icon" data-folder-color={g.color || 'default'}>
              <FolderGlyph open={filter === 'group:' + g.id} />
            </span>
            <span className="workspace-group-name" title={g.name}>
              {g.name}
            </span>
            <small>{countFolderItems(items, groups, g.id)}</small>
          </button>
        ))}
        {!groups.length && !adding && <p className="sidebar-empty">{say('用文件夹把相关画布归类整理', 'Organize related canvases in folders')}</p>}
      </div>
      <div className="workspace-sidebar-section sidebar-recents">
        <div className="sidebar-section-heading">
          <span>{say('最近打开', 'Recently opened')}</span>
        </div>
        {recent.map((c) => (
          <button
            type="button"
            key={c.id}
            className={`sidebar-canvas ${c.id === activeId ? 'active' : ''}`}
            draggable
            onDragStart={(e) => e.dataTransfer.setData('application/x-wendaflow-canvas', c.id)}
            onClick={() => onSwitch(c.id)}
            title={c.name}
          >
            <span className="sidebar-document">▧</span>
            <span>{c.name}</span>
            {c.starred && <i>★</i>}
          </button>
        ))}
      </div>
      <footer>
        <span className="browser-storage-dot" />
        {say('保存在此浏览器', 'Stored in this browser')}
      </footer>
    </aside>
  );
}

export function CanvasHome(props) {
  const manage = () => {
    props.setFilter('all');
    props.onManagementChange(true);
  };
  const back = () => {
    props.setFilter('recent');
    props.onManagementChange(false);
  };
  return props.managementOpen ? <CanvasManager {...props} onBack={back} /> : <CanvasPicker {...props} onManage={manage} />;
}

function CanvasManager({
  items,
  meta,
  summaries,
  filter,
  setFilter,
  onOpen,
  onCreate,
  onImport,
  onStar,
  onRename,
  onMove,
  onTrash,
  onRestore,
  onDuplicate,
  onExport,
  onClose,
  onGroupRename,
  onGroupDelete,
  onGroupCreate,
  onGroupMove,
  onGroupColor,
  cloudUser = null,
  onOpenCloud = null,
  activeId,
  autosaveEnabled = false,
  canReturn = true,
  publicWeb = false,
  archives = [],
  archiveTrash = [],
  onArchiveOpen,
  onArchiveTrash,
  onArchiveRestore,
  say,
  time,
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('recent');
  const [selection, setSelection] = useState(new Set());
  const [expandedFolders, setExpandedFolders] = useState(readExpandedFolders);
  const [editing, setEditing] = useState(null);
  const [createParentId, setCreateParentId] = useState('');
  const [folderColor, setFolderColor] = useState('default');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [draggingKind, setDraggingKind] = useState(null);
  const [draggingFromFolder, setDraggingFromFolder] = useState(false);
  const [listScrolled, setListScrolled] = useState(false);
  const [actionMenu, setActionMenu] = useState(null);
  const [surfaceMenu, setSurfaceMenu] = useState(null);
  const [menuPos, setMenuPos] = useState(null);
  const dialog = useRef(null);
  const filters = useRef(null);
  const listRef = useRef(null);
  const menuPanelRef = useRef(null);
  const dragPointerYRef = useRef(null);
  const draggingFolderIdRef = useRef(null);

  const groups = meta.groups || [];
  const trash = filter === 'trash';
  const trimmedQuery = query.trim();
  const needle = trimmedQuery.toLocaleLowerCase();
  const flatFolders = flattenFolders(groups);
  const foldersById = new Map(groups.map((g) => [g.id, g]));

  const updateExpanded = (updater) => {
    setExpandedFolders((prev) => {
      const next = updater(new Set(prev));
      writeExpandedFolders(next);
      return next;
    });
  };

  const toggleFolder = (folderId) => {
    updateExpanded((next) => {
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const expandFolderPath = (folderId) => {
    const trail = folderBreadcrumb(groups, folderId);
    if (!trail.length) return;
    updateExpanded((next) => {
      for (const crumb of trail) next.add(crumb.id);
      return next;
    });
  };

  const revealFolder = (folderId) => {
    expandFolderPath(folderId);
    setQuery('');
    if (filter !== 'all') setFilter('all');
    window.requestAnimationFrame(() => {
      dialog.current?.querySelector(`[data-folder-id="${CSS.escape(folderId)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  };

  // Convert any legacy 'group:<id>' filter straight into inline expanded tree under 'all'.
  useEffect(() => {
    if (filter.startsWith('group:')) {
      const targetId = filter.slice(6);
      if (targetId && groups.some((g) => g.id === targetId)) {
        expandFolderPath(targetId);
      }
      setFilter('all');
    }
  }, [filter, groups, setFilter]);

  const activeTabKey = filter.startsWith('group:') ? 'all' : filter;
  useLayoutEffect(() => {
    const nav = filters.current;
    const active = nav?.querySelector('button.active');
    if (active) {
      nav.style.setProperty('--filter-x', active.offsetLeft + 'px');
      nav.style.setProperty('--filter-w', active.offsetWidth + 'px');
    } else if (nav) {
      nav.style.setProperty('--filter-w', '0px');
    }
  }, [activeTabKey]);

  useLayoutEffect(() => {
    document.querySelectorAll('.manager-exit-shell,.canvas-picker-exit').forEach((el) => el.remove());
    const el = dialog.current;
    return () => {
      if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const rect = el.getBoundingClientRect();
      const appearance = getComputedStyle(el);
      const copy = el.cloneNode(true);
      copy.classList.add('manager-exit');
      copy.setAttribute('aria-hidden', 'true');
      copy.inert = true;
      Object.assign(copy.style, {
        position: 'fixed',
        left: rect.left + 'px',
        top: rect.top + 'px',
        width: rect.width + 'px',
        height: rect.height + 'px',
        margin: '0',
        zIndex: '120',
        pointerEvents: 'none',
      });
      const shell = document.createElement('div');
      shell.className = 'canvas-home-backdrop manager-exit-shell';
      Object.assign(shell.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '120' });
      shell.appendChild(copy);
      document.body.appendChild(shell);
      copy
        .animate(
          [
            { opacity: appearance.opacity, transform: appearance.transform },
            { opacity: 0, transform: 'translateX(-10px) scale(.985)' },
          ],
          { duration: 110, easing: 'ease-in' },
        )
        .finished.then(
          () => shell.remove(),
          () => shell.remove(),
        );
    };
  }, []);

  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.querySelector('.workspace-home-search input')?.focus();
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    setSelection(new Set());
    setQuery('');
    setEditing(null);
    setDetail(null);
    setDropTarget(null);
    setActionMenu(null);
    setListScrolled(false);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [activeTabKey]);

  // Viewport-aware positioning for the floating folder/canvas action popover (never clipped by overflow:auto).
  useLayoutEffect(() => {
    if (!actionMenu || !menuPanelRef.current) {
      setMenuPos(null);
      return;
    }
    const panel = menuPanelRef.current.getBoundingClientRect();
    const { anchorRect } = actionMenu;
    const vw = window.visualViewport?.width || window.innerWidth;
    const vh = window.visualViewport?.height || window.innerHeight;
    const pad = 10;
    const width = panel.width || 210;
    const height = panel.height || 180;
    const left = actionMenu.fromPointer
      ? Math.max(pad, Math.min(anchorRect.left, vw - width - pad))
      : Math.max(pad, Math.min(anchorRect.right - width, vw - width - pad));
    let top;
    const offset = actionMenu.fromPointer ? 2 : 6;
    if (anchorRect.bottom + offset + height <= vh - pad) {
      top = anchorRect.bottom + offset;
    } else if (anchorRect.top - offset - height >= pad) {
      top = anchorRect.top - offset - height;
    } else {
      top = Math.max(pad, Math.min(anchorRect.bottom + offset, vh - height - pad));
    }
    setMenuPos({ left, top, maxHeight: Math.max(120, vh - pad * 2) });
  }, [actionMenu, groups.length]);

  useEffect(() => {
    if (!actionMenu) return undefined;
    const onPointerDown = (event) => {
      if (menuPanelRef.current?.contains(event.target)) return;
      if (event.target.closest?.('.workspace-menu-trigger')) return;
      setActionMenu(null);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setActionMenu(null);
      }
    };
    const onResize = () => setActionMenu(null);
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
    };
  }, [actionMenu]);

  // Smooth 60fps edge auto-scroll + wheel-while-dragging when moving canvases or folders.
  useEffect(() => {
    if (!draggingKind) return undefined;
    let frameId = 0;
    const step = () => {
      const list = listRef.current;
      const y = dragPointerYRef.current;
      if (list && y != null && list.scrollHeight > list.clientHeight) {
        const delta = computeDragAutoScrollDelta(y, list.getBoundingClientRect());
        if (delta !== 0) {
          list.scrollTop += delta;
          setListScrolled(list.scrollTop > 36);
        }
      }
      frameId = requestAnimationFrame(step);
    };
    frameId = requestAnimationFrame(step);

    const onWindowDragOver = (event) => {
      if (Number.isFinite(event.clientY)) dragPointerYRef.current = event.clientY;
    };
    const onWindowWheel = (event) => {
      const list = listRef.current;
      if (!list || !event.deltaY) return;
      list.scrollTop += event.deltaY;
      setListScrolled(list.scrollTop > 36);
    };
    const finishDrag = () => {
      dragPointerYRef.current = null;
      draggingFolderIdRef.current = null;
      setDraggingKind(null);
      setDraggingFromFolder(false);
      setDropTarget(null);
    };
    window.addEventListener('dragover', onWindowDragOver, true);
    window.addEventListener('wheel', onWindowWheel, { passive: true, capture: true });
    window.addEventListener('dragend', finishDrag, true);
    window.addEventListener('drop', finishDrag, true);
    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('dragover', onWindowDragOver, true);
      window.removeEventListener('wheel', onWindowWheel, { capture: true });
      window.removeEventListener('dragend', finishDrag, true);
      window.removeEventListener('drop', finishDrag, true);
    };
  }, [draggingKind]);

  const sortFolders = (list) => (sort === 'name' ? [...list].sort((a, b) => a.name.localeCompare(b.name)) : list);

  const isTreeMode = activeTabKey === 'all' && !needle;

  // Root-level folders in tree mode, or matching folders when searching.
  const topFolders = (() => {
    if (trash || activeTabKey === 'starred') return [];
    if (needle) {
      return groups
        .filter((g) => g.name.toLocaleLowerCase().includes(needle))
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    if (isTreeMode) return sortFolders(folderChildren(groups, ''));
    return [];
  })();

  // Direct canvases by folder ID (sorted consistently) for fast inline tree rendering.
  const canvasesByFolder = (() => {
    const map = new Map();
    if (!isTreeMode) return map;
    const allSorted = queryLibrary(items, { filter: 'all', sort, groups });
    for (const canvas of allSorted) {
      if (!canvas.groupId || !foldersById.has(canvas.groupId)) continue;
      if (!map.has(canvas.groupId)) map.set(canvas.groupId, []);
      map.get(canvas.groupId).push(canvas);
    }
    return map;
  })();

  // Root/unfiled canvases in tree mode, or flat matching canvases in Recent/Starred/Trash/Search.
  const shown = queryLibrary(items, {
    filter: activeTabKey,
    query,
    sort,
    groups,
    rootOnly: isTreeMode && groups.length > 0,
  });

  // All visible canvases (root + inside every currently expanded folder) so batch selection works everywhere.
  const visibleCanvasIds = (() => {
    const ids = new Set(shown.map((c) => c.id));
    if (isTreeMode) {
      const visit = (folder) => {
        if (!expandedFolders.has(folder.id)) return;
        for (const c of canvasesByFolder.get(folder.id) || []) ids.add(c.id);
        for (const sub of folderChildren(groups, folder.id)) visit(sub);
      };
      for (const root of topFolders) visit(root);
    }
    return ids;
  })();

  const totalCount = (() => {
    if (trash || activeTabKey === 'starred' || activeTabKey === 'recent' || needle) return shown.length;
    return items.filter((c) => !c.trashedAt).length;
  })();

  const toggle = (id) =>
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const activate = (c, event) => {
    if (!c.fromCloud && (event?.shiftKey || event?.ctrlKey || event?.metaKey || selection.size)) {
      toggle(c.id);
      return;
    }
    if (trash) setDetail(c.id);
    else void onOpen(c.id, c);
  };

  const run = async (fn) => {
    setBusy(true);
    try {
      const result = await fn();
      if (result !== false) setSelection(new Set());
    } finally {
      setBusy(false);
    }
  };

  const startNewFolder = (parentId = '') => {
    setCreateParentId(parentId || '');
    setFolderColor('default');
    setName('');
    setEditing('newfolder');
  };

  const handleFolderDrop = (event, targetFolderId) => {
    event.preventDefault();
    event.stopPropagation();
    dragPointerYRef.current = null;
    draggingFolderIdRef.current = null;
    setDraggingKind(null);
    setDraggingFromFolder(false);
    setDropTarget(null);
    const draggedFolderId = event.dataTransfer.getData('application/x-wendaflow-folder');
    if (draggedFolderId) {
      if (canMoveFolder(groups, draggedFolderId, targetFolderId)) {
        onGroupMove?.(draggedFolderId, targetFolderId);
        if (targetFolderId) expandFolderPath(targetFolderId);
      }
      return;
    }
    const canvasIds = parseCanvasDrop(event.dataTransfer);
    if (canvasIds.length) {
      if (onMove(canvasIds, targetFolderId) !== false) {
        setSelection(new Set());
      }
    }
  };

  const handleFolderDragOver = (event, targetKey) => {
    if (Number.isFinite(event.clientY)) dragPointerYRef.current = event.clientY;
    const types = [...(event.dataTransfer?.types || [])];
    if (
      draggingKind ||
      types.includes('application/x-wendaflow-canvas') ||
      types.includes('application/x-wendaflow-folder')
    ) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      if (dropTarget !== targetKey) setDropTarget(targetKey);
    }
  };

  const toggleActionMenu = (event, kind, id) => {
    event.preventDefault();
    event.stopPropagation();
    setSurfaceMenu(null);
    if (actionMenu?.kind === kind && actionMenu?.id === id && !actionMenu.fromPointer) {
      setActionMenu(null);
      return;
    }
    const r = event.currentTarget.getBoundingClientRect();
    setMenuPos(null);
    setActionMenu({
      kind,
      id,
      fromPointer: false,
      anchorRect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height },
    });
  };

  const openContextActionMenu = (event, kind, id) => {
    if (event.shiftKey || event.target?.closest?.('input, textarea, [contenteditable="true"]')) return;
    event.preventDefault();
    event.stopPropagation();
    setSurfaceMenu(null);
    setMenuPos(null);
    setActionMenu({
      kind,
      id,
      fromPointer: true,
      anchorRect: { top: event.clientY, bottom: event.clientY, left: event.clientX, right: event.clientX, width: 0, height: 0 },
    });
  };

  const selected = [...selection].filter((id) => visibleCanvasIds.has(id));
  const createParentFolder = createParentId ? foldersById.get(createParentId) : null;
  const hasAnyContent = topFolders.length > 0 || shown.length > 0;
  const allRootFiled = isTreeMode && topFolders.length > 0 && shown.length === 0;

  const quickDropTargets = (() => {
    if (!draggingKind || trash) return [];
    const draggedFolder = draggingFolderIdRef.current;
    const list = [];
    if (draggingFromFolder) {
      list.push({
        id: '',
        key: 'dock-root',
        name: say('移出到未归类', 'Unfiled'),
        color: 'slate',
        isUp: true,
      });
    }
    for (const folder of folderChildren(groups, '')) {
      if (draggedFolder && !canMoveFolder(groups, draggedFolder, folder.id)) continue;
      list.push({ id: folder.id, key: `dock:${folder.id}`, name: folder.name, color: folder.color || 'default', isUp: false });
    }
    return list;
  })();

  const renderCanvasCard = (c, { inFolderTree = false } = {}) => {
    const canvasFolder = c.groupId ? foldersById.get(c.groupId) : null;
    const folderLabel = canvasFolder ? (needle ? folderPathLabel(groups, canvasFolder.id) : canvasFolder.name) : '';
    const showFolderPill = Boolean(canvasFolder && !inFolderTree);
    return (
      <article
        data-canvas-id={c.id}
        className={`workspace-card ${inFolderTree ? 'is-in-folder' : ''} ${selection.has(c.id) ? 'is-selected' : ''} ${activeId === c.id && !trash ? 'is-current' : ''}`}
        key={c.id}
        onContextMenu={(e) => openContextActionMenu(e, 'canvas', c.id)}
        onClick={(e) => {
          if (editing === c.id || e.target.closest('button,a,input,select,summary,details,form,label')) return;
          activate(c, e);
        }}
        draggable={!editing && !trash}
        onDragStart={(e) => {
          e.stopPropagation();
          const dragIds = selection.has(c.id) && selected.length > 1 ? selected : [c.id];
          e.dataTransfer.setData('application/x-wendaflow-canvas', dragIds.length > 1 ? JSON.stringify(dragIds) : dragIds[0]);
          e.dataTransfer.effectAllowed = 'move';
          dragPointerYRef.current = e.clientY;
          setDraggingFromFolder(Boolean(c.groupId && foldersById.has(c.groupId)));
          setDraggingKind('canvas');
        }}
        onDragEnd={() => {
          dragPointerYRef.current = null;
          setDraggingKind(null);
          setDraggingFromFolder(false);
          setDropTarget(null);
        }}
      >
        <div className="workspace-card-preview">
          <button
            type="button"
            className="preview-open"
            aria-label={
              (trash
                ? say('查看已删除画布 ', 'View deleted canvas ')
                : selection.size && !c.fromCloud
                  ? say('选择画布 ', 'Select canvas ')
                  : say('打开画布 ', 'Open canvas ')) + c.name
            }
            onClick={(event) => activate(c, event)}
          >
            <CanvasPreview summary={summaries[c.id]} />
          </button>
          {!c.fromCloud && (
            <input
              className="workspace-check"
              type="checkbox"
              aria-label={say('选择画布 ', 'Select canvas ') + c.name}
              checked={selection.has(c.id)}
              onChange={(e) =>
                setSelection((prev) => {
                  const next = new Set(prev);
                  if (e.target.checked) next.add(c.id);
                  else next.delete(c.id);
                  return next;
                })
              }
            />
          )}
          {!trash && !c.fromCloud && (
            <button
              type="button"
              className={`workspace-star ${c.starred ? 'is-starred' : ''}`}
              aria-label={(c.starred ? say('取消收藏 ', 'Unstar ') : say('收藏 ', 'Star ')) + c.name}
              onClick={() => onStar(c.id)}
            >
              {c.starred ? '★' : '☆'}
            </button>
          )}
        </div>
        <div className="workspace-card-info">
          {editing === c.id ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim() && onRename(c.id, name) !== false) setEditing(null);
              }}
            >
              <input
                autoFocus
                aria-label={say('画布名称', 'Canvas name')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setEditing(null);
                  }
                }}
              />
              <button type="submit" aria-label={say('保存名称', 'Save name')}>
                ✓
              </button>
            </form>
          ) : (
            <button type="button" className="workspace-card-name" title={c.name} onClick={(event) => activate(c, event)}>
              {c.name}
            </button>
          )}
          <div className="workspace-card-meta">
            <span>
              {c.fromCloud
                ? say('☁ 云端画布 · 点击打开', '☁ Cloud canvas · click to open')
                : summaries[c.id]?.unsaved
                  ? say('尚未手动保存', 'Not saved yet')
                  : summaries[c.id]?.unavailable
                    ? say('暂时无法读取', 'Unavailable')
                    : summaries[c.id]
                      ? `${summaries[c.id].count} ${say('个节点', 'nodes')}`
                      : say('读取中…', 'Loading…')}
            </span>
            <span>{time(c.lastOpenedAt || c.updatedAt)}</span>
          </div>
          <div className="workspace-card-bottom">
            <span className="workspace-card-tags">
              {showFolderPill && (
                <button
                  type="button"
                  className="workspace-folder-pill"
                  data-folder-color={canvasFolder.color || 'default'}
                  onClick={(e) => {
                    e.stopPropagation();
                    revealFolder(canvasFolder.id);
                  }}
                >
                  <FolderGlyph />
                  <span>{folderLabel}</span>
                </button>
              )}
              {c.cloudSync?.hasUpdate && <i>{say('☁ 有更新', '☁ Update')}</i>}
              {!c.cloudSync?.hasUpdate && c.cloudSync?.synced && !c.fromCloud && <i>{say('☁ 已同步', '☁ Synced')}</i>}
              {activeId === c.id && !trash && <i>{say('当前画布', 'Current')}</i>}
            </span>
            <button
              type="button"
              className={`workspace-menu-trigger ${actionMenu?.kind === 'canvas' && actionMenu?.id === c.id ? 'is-open' : ''}`}
              aria-label={say('画布操作 ', 'Canvas actions ') + c.name}
              aria-expanded={actionMenu?.kind === 'canvas' && actionMenu?.id === c.id}
              onClick={(e) => toggleActionMenu(e, 'canvas', c.id)}
            >
              ···
            </button>
          </div>
        </div>
        {trash && detail === c.id && (
          <div className="workspace-trash-detail">
            <p>{say('此画布在回收站中，恢复后可重新打开。', 'This canvas is in Trash. Restore it to open it again.')}</p>
            <button type="button" className="workspace-primary" disabled={busy} onClick={() => run(() => onRestore([c.id]))}>
              {say('恢复画布', 'Restore canvas')}
            </button>
            <button type="button" className="workspace-secondary" onClick={() => setDetail(null)}>
              {say('收起', 'Close details')}
            </button>
          </div>
        )}
      </article>
    );
  };

  const renderFolderTree = (folder, depth = 0) => {
    const folderEditKey = `folder:${folder.id}`;
    const childFolders = sortFolders(folderChildren(groups, folder.id));
    const directCanvases = canvasesByFolder.get(folder.id) || [];
    const subCount = childFolders.length;
    const canvasCount = countFolderItems(items, groups, folder.id);
    const parentPath = needle && folderParentId(folder) ? folderPathLabel(groups, folderParentId(folder)) : '';
    const metaLabel =
      subCount > 0
        ? say(`${subCount} 个子文件夹 · ${canvasCount} 张画布`, `${subCount} subfolders · ${canvasCount} canvases`)
        : canvasCount > 0
          ? say(`${canvasCount} 张画布`, `${canvasCount} canvases`)
          : say('空文件夹', 'Empty folder');
    const isExpanded = isTreeMode && expandedFolders.has(folder.id);
    const isDropHere = dropTarget === `folder:${folder.id}`;
    const moveTargets = flattenFolders(groups, { excludeId: folder.id });
    const bodyId = `folder-body-${folder.id}`;

    const handleHeaderClick = () => {
      if (needle) revealFolder(folder.id);
      else toggleFolder(folder.id);
    };

    return (
      <div className={`workspace-folder-node ${isExpanded ? 'is-expanded' : ''}`} key={folder.id} style={{ '--folder-depth': depth }}>
        <article
          data-folder-id={folder.id}
          data-expanded={isExpanded ? 'true' : 'false'}
          className={`workspace-folder-card ${isExpanded ? 'is-expanded' : ''} ${isDropHere ? 'is-drop-target' : ''}`}
          draggable={editing !== folderEditKey}
          onContextMenu={(e) => openContextActionMenu(e, 'folder', folder.id)}
          onDragStart={(e) => {
            e.stopPropagation();
            e.dataTransfer.setData('application/x-wendaflow-folder', folder.id);
            e.dataTransfer.effectAllowed = 'move';
            draggingFolderIdRef.current = folder.id;
            dragPointerYRef.current = e.clientY;
            setDraggingFromFolder(Boolean(folderParentId(folder)));
            setDraggingKind('folder');
          }}
          onDragEnd={() => {
            dragPointerYRef.current = null;
            draggingFolderIdRef.current = null;
            setDraggingKind(null);
            setDraggingFromFolder(false);
            setDropTarget(null);
          }}
          onDragOver={(e) => handleFolderDragOver(e, `folder:${folder.id}`)}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              setDropTarget((t) => (t === `folder:${folder.id}` ? null : t));
            }
          }}
          onDrop={(e) => handleFolderDrop(e, folder.id)}
          onClick={(e) => {
            if (editing === folderEditKey || e.target.closest('button,input,select,summary,details,form,label')) return;
            handleHeaderClick();
          }}
        >
          <span className={`workspace-folder-chevron ${isExpanded ? 'is-open' : ''}`} aria-hidden="true">
            ›
          </span>
          <div className="workspace-folder-icon" data-folder-color={folder.color || 'default'}>
            <FolderGlyph open={isExpanded} />
          </div>
          <div className="workspace-folder-info">
            {editing === folderEditKey ? (
              <form
                className="workspace-folder-rename"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (name.trim() && onGroupRename(folder.id, name) !== false) setEditing(null);
                }}
              >
                <input
                  autoFocus
                  aria-label={say('文件夹名称', 'Folder name')}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setEditing(null);
                    }
                  }}
                />
                <button type="submit" aria-label={say('保存名称', 'Save name')}>
                  ✓
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="workspace-folder-open"
                aria-expanded={isTreeMode ? isExpanded : undefined}
                aria-controls={isTreeMode ? bodyId : undefined}
                aria-label={(isExpanded ? say('收起文件夹 ', 'Collapse folder ') : say('展开文件夹 ', 'Expand folder ')) + folder.name}
                onClick={handleHeaderClick}
              >
                <strong className="workspace-folder-name">{folder.name}</strong>
                <small className="workspace-folder-meta">{parentPath ? `${parentPath} · ${metaLabel}` : metaLabel}</small>
              </button>
            )}
          </div>
          <button
            type="button"
            className={`workspace-menu-trigger workspace-folder-menu-trigger ${actionMenu?.kind === 'folder' && actionMenu?.id === folder.id ? 'is-open' : ''}`}
            aria-label={say('文件夹操作 ', 'Folder actions ') + folder.name}
            aria-expanded={actionMenu?.kind === 'folder' && actionMenu?.id === folder.id}
            onClick={(e) => toggleActionMenu(e, 'folder', folder.id)}
          >
            ···
          </button>
        </article>

        {isExpanded && (
          <div
            id={bodyId}
            className={`workspace-folder-children ${dropTarget === `folder-body:${folder.id}` ? 'is-drop-target' : ''}`}
            data-folder-color={folder.color || 'default'}
            onDragOver={(e) => {
              if (e.target === e.currentTarget || e.target.closest('.workspace-folder-empty-inline')) {
                handleFolderDragOver(e, `folder-body:${folder.id}`);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) {
                setDropTarget((t) => (t === `folder-body:${folder.id}` ? null : t));
              }
            }}
            onDrop={(e) => {
              if (e.target === e.currentTarget || e.target.closest('.workspace-folder-empty-inline')) {
                handleFolderDrop(e, folder.id);
              }
            }}
          >
            {childFolders.map((sub) => renderFolderTree(sub, depth + 1))}
            {directCanvases.map((canvas) => renderCanvasCard(canvas, { inFolderTree: true }))}
            {childFolders.length === 0 && directCanvases.length === 0 && (
              <div className="workspace-folder-empty-inline">
                <span>{say('空文件夹，可拖入画布或直接创建', 'Empty folder — drag canvases here or create one')}</span>
                <div className="workspace-folder-empty-btns">
                  <button type="button" onClick={() => void onCreate(folder.id)}>
                    ＋ {say('新建画布', 'New canvas')}
                  </button>
                  <button type="button" onClick={() => startNewFolder(folder.id)}>
                    ＋ {say('子文件夹', 'Subfolder')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="canvas-home-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        ref={dialog}
        className={`canvas-home canvas-manager canvas-manager-detail ${draggingKind ? 'is-dragging' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={say('管理画布', 'Manage canvases')}
        onContextMenu={(e) => {
          if (e.defaultPrevented || e.shiftKey) return;
          if (e.target?.closest?.('input, textarea, [contenteditable="true"], a[href]')) return;
          e.preventDefault();
          e.stopPropagation();
          setActionMenu(null);
          setSurfaceMenu({ x: e.clientX, y: e.clientY, openedAt: Date.now() });
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (surfaceMenu) setSurfaceMenu(null);
            else if (editing) setEditing(null);
            else if (detail) setDetail(null);
            else if (selection.size) setSelection(new Set());
            else if (query) setQuery('');
            else if (canReturn) onClose();
          }
          if (e.key === 'Tab') {
            const controls = [...dialog.current.querySelectorAll('button,input,select,summary,a[href]')].filter(
              (el) => !el.disabled && el.getClientRects().length,
            );
            const first = controls[0];
            const last = controls.at(-1);
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <header className="canvas-home-heading">
          <div>
            <h1>
              <span className="manager-heading-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <rect x="3" y="3" width="7" height="7" rx="2" />
                  <rect x="14" y="3" width="7" height="7" rx="2" />
                  <rect x="3" y="14" width="7" height="7" rx="2" />
                  <rect x="14" y="14" width="7" height="7" rx="2" />
                </svg>
              </span>
              <span className="workspace-title">{say('管理画布', 'Manage canvases')}</span>
              <span>{totalCount}</span>
            </h1>
          </div>
          <div className="workspace-heading-actions">
            <button type="button" className="workspace-secondary" onClick={onImport}>
              {say('导入 WDF', 'Import WDF')}
            </button>
            <button type="button" className="workspace-primary" onClick={() => void onCreate('')}>
              ＋ {say('新建画布', 'New canvas')}
            </button>
            <button
              type="button"
              className="workspace-icon"
              aria-label={say('返回画布', 'Back to canvas')}
              disabled={!canReturn}
              title={canReturn ? '' : say('请先打开或新建一个画布', 'Open or create a canvas first')}
              onClick={onClose}
            >
              ×
            </button>
          </div>
        </header>

        <nav ref={filters} className="workspace-filters" aria-label={say('画布分类', 'Canvas categories')}>
          {labels(say).map(([id, label]) => (
            <button
              type="button"
              key={id}
              className={activeTabKey === id ? 'active' : ''}
              onClick={() => setFilter(id)}
              onDragOver={id === 'all' ? (e) => handleFolderDragOver(e, 'tab-root') : undefined}
              onDragLeave={id === 'all' ? () => setDropTarget((t) => (t === 'tab-root' ? null : t)) : undefined}
              onDrop={id === 'all' ? (e) => handleFolderDrop(e, '') : undefined}
            >
              {label}
            </button>
          ))}
          {!trash && (
            <button
              type="button"
              className="manager-new-folder-btn"
              aria-label={say('新建文件夹', 'New folder')}
              onClick={() => startNewFolder('')}
            >
              <FolderPlusGlyph />
              <span>{say('新建文件夹', 'New folder')}</span>
            </button>
          )}
          <i className="manager-filter-indicator" aria-hidden="true" />
        </nav>

        {editing === 'newfolder' && (
          <form
            className="workspace-folder-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              const created = onGroupCreate?.(name.trim(), createParentId, folderColor);
              if (created !== false) {
                setEditing(null);
                setName('');
                if (createParentId) expandFolderPath(createParentId);
                if (activeTabKey !== 'all') setFilter('all');
              }
            }}
          >
            <div className="workspace-folder-form-row">
              <span className="workspace-folder-icon is-compact" data-folder-color={folderColor}>
                <FolderGlyph />
              </span>
              <input
                autoFocus
                aria-label={say('文件夹名称', 'Folder name')}
                placeholder={
                  createParentFolder
                    ? say(`在「${createParentFolder.name}」内新建子文件夹…`, `New subfolder in “${createParentFolder.name}”…`)
                    : say('输入文件夹名称…', 'Folder name…')
                }
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <button type="submit" className="workspace-primary">
                {say('创建', 'Create')}
              </button>
              <button type="button" className="workspace-secondary-inline" onClick={() => setEditing(null)}>
                {say('取消', 'Cancel')}
              </button>
            </div>
            <div className="workspace-folder-swatches is-inline" role="group" aria-label={say('选择文件夹颜色', 'Choose folder color')}>
              {FOLDER_COLORS.map((color) => (
                <button
                  type="button"
                  key={color}
                  className={`folder-color-dot ${folderColor === color ? 'is-active' : ''}`}
                  data-folder-color={color}
                  aria-label={folderColorLabel(color, say)}
                  aria-pressed={folderColor === color}
                  onClick={() => setFolderColor(color)}
                />
              ))}
            </div>
          </form>
        )}

        <div className="workspace-toolbar">
          <label className="workspace-home-search">
            <span aria-hidden="true">⌕</span>
            <input
              aria-label={say('搜索画布', 'Search canvases')}
              placeholder={say('搜索画布或文件夹…', 'Search canvases or folders…')}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelection(new Set());
              }}
            />
            {query && (
              <button type="button" className="workspace-icon" aria-label={say('清空搜索', 'Clear search')} onClick={() => setQuery('')}>
                ×
              </button>
            )}
          </label>
          <select aria-label={say('画布排序', 'Sort canvases')} value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="recent">{say('最近使用优先', 'Recently used')}</option>
            <option value="name">{say('按名称排序', 'By name')}</option>
          </select>
        </div>

        {!!selected.length && (
          <div className="workspace-batchbar">
            <span>
              {say('已选', 'Selected')} {selected.length}
            </span>
            <button type="button" disabled={busy} onClick={() => setSelection(new Set())}>
              {say('取消选择', 'Clear selection')}
            </button>
            {!trash && (
              <>
                <select
                  aria-label={say('批量移动到文件夹', 'Move selected to folder')}
                  value=""
                  onChange={(e) => {
                    if (onMove(selected, e.target.value === 'none' ? '' : e.target.value) !== false) setSelection(new Set());
                  }}
                >
                  <option value="" disabled>
                    {say('移到文件夹…', 'Move to folder…')}
                  </option>
                  <option value="none">{say('根目录（未归类）', 'Root (no folder)')}</option>
                  {flatFolders.map(({ folder: g, depth }) => (
                    <option key={g.id} value={g.id}>
                      {`${'　'.repeat(depth)}${depth > 0 ? '↳ ' : ''}${g.name}`}
                    </option>
                  ))}
                </select>
                <button type="button" disabled={busy} onClick={() => run(() => onExport(selected))}>
                  {busy ? say('正在导出…', 'Exporting…') : selected.length > 1 ? say('导出 ZIP', 'Export ZIP') : say('导出 WDF', 'Export WDF')}
                </button>
              </>
            )}
            <button type="button" disabled={busy} onClick={() => run(() => (trash ? onRestore(selected) : onTrash(selected)))}>
              {trash ? say('恢复画布', 'Restore canvases') : say('移入回收站', 'Move to trash')}
            </button>
          </div>
        )}

        {!hasAnyContent ? (
          <div className="workspace-empty">
            <span aria-hidden="true">{trash ? '▱' : query ? '⌕' : '▧'}</span>
            <h2>
              {query
                ? say('没有找到匹配的画布或文件夹', 'No matching canvases or folders')
                : trash
                  ? say('回收站是空的', 'Trash is empty')
                  : activeTabKey === 'starred'
                    ? say('把常用的画布收藏在这里', 'Keep your favorites here')
                    : say('给下一个想法一张画布', 'A canvas for your next idea')}
            </h2>
            <p>
              {query
                ? say('试试其他关键词，或清空搜索。', 'Try another keyword or clear the search.')
                : trash
                  ? say('删除的画布可以在这里恢复。', 'Deleted canvases can be restored here.')
                  : say('新建一个画布，或用文件夹归类整理现有画布。', 'Create a canvas or organize existing ones with folders.')}
            </p>
            {!trash && !query && (
              <div className="workspace-empty-actions">
                <button type="button" className="workspace-primary" onClick={() => void onCreate('')}>
                  ＋ {say('新建画布', 'New canvas')}
                </button>
                <button type="button" className="workspace-secondary-inline" onClick={() => startNewFolder('')}>
                  ＋ {say('新建文件夹', 'New folder')}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="workspace-list-stage">
            {draggingKind && listScrolled && quickDropTargets.length > 0 && (
              <div className="workspace-drag-dock" aria-label={say('快捷拖放文件夹', 'Quick drop folders')}>
                <span className="workspace-drag-dock-label">{say('松手移入：', 'Drop into:')}</span>
                <div className="workspace-drag-dock-pills">
                  {quickDropTargets.map((target) => (
                    <div
                      key={target.key}
                      data-drop-folder-id={target.id}
                      data-folder-color={target.color}
                      className={`workspace-drag-pill ${target.isUp ? 'is-up' : ''} ${dropTarget === target.key ? 'is-drop-target' : ''}`}
                      onDragOver={(e) => handleFolderDragOver(e, target.key)}
                      onDragLeave={() => setDropTarget((t) => (t === target.key ? null : t))}
                      onDrop={(e) => handleFolderDrop(e, target.id)}
                    >
                      {!target.isUp && <FolderGlyph />}
                      <span>{target.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div
              ref={listRef}
              className="canvas-home-grid manager-list"
              onScroll={(e) => {
                setListScrolled(e.currentTarget.scrollTop > 36);
                if (actionMenu) setActionMenu(null);
              }}
              onDragOver={(e) => {
                if (Number.isFinite(e.clientY)) dragPointerYRef.current = e.clientY;
                if (draggingKind) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                }
              }}
            >
              {topFolders.length > 0 && (
                <div className="workspace-list-section-label">
                  <span>{say('文件夹', 'Folders')}</span>
                  <small>{topFolders.length}</small>
                </div>
              )}

              {topFolders.map((folder) => renderFolderTree(folder, 0))}

              {topFolders.length > 0 && (shown.length > 0 || draggingFromFolder) && (
                <div
                  className={`workspace-list-section-label workspace-root-dropzone ${dropTarget === 'root-unfiled' ? 'is-drop-target' : ''}`}
                  data-drop-folder-id=""
                  onDragOver={(e) => handleFolderDragOver(e, 'root-unfiled')}
                  onDragLeave={() => setDropTarget((t) => (t === 'root-unfiled' ? null : t))}
                  onDrop={(e) => handleFolderDrop(e, '')}
                >
                  <span>
                    {draggingFromFolder
                      ? say('拖到此处移出文件夹（未归类）', 'Drop here to move out of folder')
                      : say('未归类画布', 'Unfiled canvases')}
                  </span>
                  <small>{shown.length}</small>
                </div>
              )}

              {allRootFiled && !draggingFromFolder && (
                <p className="workspace-folders-note">
                  {say('全部画布已归类到上方文件夹中 · 点击文件夹原地展开', 'All canvases are organized in the folders above. Click any folder to expand inline.')}
                </p>
              )}

              {shown.map((c) => renderCanvasCard(c, { inFolderTree: false }))}
            </div>
          </div>
        )}

        {(archives.length > 0 || archiveTrash.length > 0) && (
          <details className="workspace-local-archives">
            <summary>
              {say('本机 WDF 文件存档', 'Local WDF file archives')} · {archives.length}
            </summary>
            <p>{say('这些是本机后端保存的独立文件，浏览器画布副本不会随文件移除。', 'Separate files saved by the local backend. Removing a file keeps its browser copy.')}</p>
            {archives.map((c) => (
              <div key={c.id}>
                <button type="button" onClick={() => onArchiveOpen(c.id)}>
                  {c.name}
                </button>
                <small>{time(c.updatedAt)}</small>
                <button type="button" onClick={() => onArchiveTrash(c.id)}>
                  {say('移入文件回收站', 'Trash file')}
                </button>
              </div>
            ))}
            {archiveTrash.map((c) => (
              <div key={c.token}>
                <span>{c.name}</span>
                <button type="button" onClick={() => onArchiveRestore(c.token)}>
                  {say('恢复文件', 'Restore file')}
                </button>
              </div>
            ))}
          </details>
        )}

        <footer className="workspace-home-footer">
          <span className="browser-storage-dot" />
          <span className="workspace-footer-status">
            {autosaveEnabled ? say('此画布已开启自动保存', 'Autosave is on for this canvas') : say('此画布尚未保存', 'This canvas is not saved yet')}
          </span>
          <button type="button" className="manager-import" onClick={onImport}>
            {say('导入 WDF', 'Import WDF')}
          </button>
          {onOpenCloud && (
            <button
              type="button"
              className={`manager-cloud-link ${cloudUser ? 'is-signed-in' : ''}`}
              onClick={onOpenCloud}
              title={cloudUser ? say('打开个人云空间', 'Open Personal Cloud') : say('登录个人云端', 'Sign in to Cloud')}
            >
              <span aria-hidden="true">☁</span>
              <span>{cloudUser ? cloudUser.username : say('云空间', 'Cloud')}</span>
            </button>
          )}
          <span className="manager-key-hint">{say('Ctrl P 快速切换', 'Ctrl P to switch')}</span>
          {publicWeb && <a href="/source.tar.gz">{say('源码', 'Source')}</a>}
        </footer>
      </section>
      {(() => {
        if (!actionMenu) return null;
        const menuFolder = actionMenu.kind === 'folder' ? foldersById.get(actionMenu.id) : null;
        const menuCanvas = actionMenu.kind === 'canvas' ? items.find((item) => item.id === actionMenu.id) : null;
        if (!menuFolder && !menuCanvas) return null;
        const moveTargets = menuFolder ? flattenFolders(groups, { excludeId: menuFolder.id }) : [];
        const portalHost = typeof document !== 'undefined' ? document.querySelector('.app-shell') || document.body : null;
        if (!portalHost) return null;
        return createPortal(
          <div
            ref={menuPanelRef}
            className="workspace-floating-menu"
            data-menu-kind={actionMenu.kind}
            style={
              menuPos
                ? { left: `${menuPos.left}px`, top: `${menuPos.top}px`, maxHeight: `${menuPos.maxHeight}px` }
                : { left: `${actionMenu.anchorRect.right - 210}px`, top: `${actionMenu.anchorRect.bottom + 6}px`, visibility: 'hidden' }
            }
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
          >
            {menuFolder ? (
              <>
                <div className="workspace-floating-menu-header">
                  <span className="workspace-crumb-dot" data-folder-color={menuFolder.color || 'default'} aria-hidden="true" />
                  <strong>{menuFolder.name}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActionMenu(null);
                    expandFolderPath(menuFolder.id);
                    void onCreate(menuFolder.id);
                  }}
                >
                  {say('在此新建画布', 'New canvas here')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionMenu(null);
                    expandFolderPath(menuFolder.id);
                    startNewFolder(menuFolder.id);
                  }}
                >
                  {say('新建子文件夹', 'New subfolder')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionMenu(null);
                    setName(menuFolder.name);
                    setEditing(`folder:${menuFolder.id}`);
                  }}
                >
                  {say('重命名', 'Rename')}
                </button>
                <div className="workspace-folder-swatches" role="group" aria-label={say('文件夹颜色', 'Folder color')}>
                  {FOLDER_COLORS.map((color) => (
                    <button
                      type="button"
                      key={color}
                      className={`folder-color-dot ${(menuFolder.color || 'default') === color ? 'is-active' : ''}`}
                      data-folder-color={color}
                      aria-label={folderColorLabel(color, say)}
                      aria-pressed={(menuFolder.color || 'default') === color}
                      onClick={() => onGroupColor?.(menuFolder.id, color)}
                    />
                  ))}
                </div>
                <select
                  aria-label={say('移动文件夹到 ', 'Move folder to ') + menuFolder.name}
                  value={folderParentId(menuFolder)}
                  onChange={(e) => {
                    onGroupMove?.(menuFolder.id, e.target.value);
                    setActionMenu(null);
                  }}
                >
                  <option value="">{say('移到：根目录', 'Move to: Root')}</option>
                  {moveTargets.map(({ folder: target, depth: targetDepth }) => (
                    <option key={target.id} value={target.id}>
                      {`${'　'.repeat(targetDepth)}${targetDepth > 0 ? '↳ ' : ''}${target.name}`}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="workspace-danger"
                  onClick={() => {
                    setActionMenu(null);
                    onGroupDelete(menuFolder.id);
                  }}
                >
                  {say('删除文件夹（保留画布）', 'Delete folder (keep canvases)')}
                </button>
              </>
            ) : trash ? (
              <button
                type="button"
                onClick={() => {
                  setActionMenu(null);
                  onRestore([menuCanvas.id]);
                }}
              >
                {say('恢复画布', 'Restore canvas')}
              </button>
            ) : menuCanvas.fromCloud ? (
              <select
                aria-label={say('移动画布到文件夹 ', 'Move canvas to folder ') + menuCanvas.name}
                value={menuCanvas.groupId || ''}
                onChange={(e) => {
                  onMove([menuCanvas.id], e.target.value);
                  setActionMenu(null);
                }}
              >
                <option value="">{say('根目录（未归类）', 'Root (no folder)')}</option>
                {flatFolders.map(({ folder: g, depth }) => (
                  <option key={g.id} value={g.id}>
                    {`${'　'.repeat(depth)}${depth > 0 ? '↳ ' : ''}${g.name}`}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActionMenu(null);
                    void onOpen(menuCanvas.id, menuCanvas);
                  }}
                >
                  {say('打开画布', 'Open canvas')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionMenu(null);
                    onStar(menuCanvas.id);
                  }}
                >
                  {menuCanvas.starred ? say('取消收藏', 'Unstar') : say('收藏', 'Star')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionMenu(null);
                    setName(menuCanvas.name);
                    setEditing(menuCanvas.id);
                  }}
                >
                  {say('重命名', 'Rename')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionMenu(null);
                    void run(() => onDuplicate(menuCanvas.id));
                  }}
                >
                  {say('复制画布', 'Duplicate canvas')}
                </button>
                <select
                  aria-label={say('移动画布到文件夹 ', 'Move canvas to folder ') + menuCanvas.name}
                  value={menuCanvas.groupId || ''}
                  onChange={(e) => {
                    onMove([menuCanvas.id], e.target.value);
                    setActionMenu(null);
                  }}
                >
                  <option value="">{say('根目录（未归类）', 'Root (no folder)')}</option>
                  {flatFolders.map(({ folder: g, depth }) => (
                    <option key={g.id} value={g.id}>
                      {`${'　'.repeat(depth)}${depth > 0 ? '↳ ' : ''}${g.name}`}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="workspace-danger"
                  onClick={() => {
                    setActionMenu(null);
                    void run(() => onTrash([menuCanvas.id]));
                  }}
                >
                  {say('移入回收站', 'Move to trash')}
                </button>
              </>
            )}
          </div>,
          portalHost,
        );
      })()}
      {surfaceMenu && (
        <ContextMenu
          x={surfaceMenu.x}
          y={surfaceMenu.y}
          openKey={`workspace-surface:${surfaceMenu.x}:${surfaceMenu.y}:${surfaceMenu.openedAt}`}
          ariaLabel={say('管理画布', 'Manage canvases')}
          sections={[
            [
              {
                id: 'ws-new-canvas',
                icon: 'plus',
                label: say('新建画布', 'New canvas'),
                onSelect: () => { void onCreate(''); },
              },
              !trash && {
                id: 'ws-new-folder',
                icon: 'folder',
                label: say('新建文件夹', 'New folder'),
                onSelect: () => startNewFolder(''),
              },
              onImport && {
                id: 'ws-import',
                icon: 'branch',
                label: say('导入 WDF', 'Import WDF'),
                onSelect: () => onImport(),
              },
            ],
          ]}
          onClose={() => setSurfaceMenu(null)}
        />
      )}
    </div>
  );
}

export function CanvasSwitcher({ items, onOpen, onClose, say }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [menu, setMenu] = useState(null);
  const list = queryLibrary(items, { query }).slice(0, 12);
  const input = useRef(null);
  const dialog = useRef(null);
  useEffect(() => setIndex(0), [query]);
  useEffect(() => {
    const previous = document.activeElement;
    input.current?.focus();
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    dialog.current?.querySelector('.canvas-switcher-results .active')?.scrollIntoView({ block: 'nearest' });
  }, [index]);
  return (
    <div
      className="canvas-switcher-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        ref={dialog}
        className="canvas-switcher"
        role="dialog"
        aria-modal="true"
        aria-label={say('快速切换画布', 'Switch canvas')}
        onKeyDown={(e) => {
          if (e.key === 'Tab') {
            const controls = [...dialog.current.querySelectorAll('input,button')];
            const first = controls[0];
            const last = controls.at(-1);
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setIndex((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + Math.max(1, list.length)) % Math.max(1, list.length));
          }
          if (e.key === 'Enter' && list.length) {
            e.preventDefault();
            void Promise.resolve(onOpen(list[Math.min(index, list.length - 1)].id)).then((result) => {
              if (result !== false) onClose();
            });
          }
        }}
      >
        <header>
          <span aria-hidden="true">⌕</span>
          <input ref={input} aria-label={say('输入画布名称', 'Type a canvas name')} placeholder={say('输入画布名称…', 'Type a canvas name…')} value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" onClick={onClose}>
            Esc
          </button>
        </header>
        <small>{query ? say('搜索结果', 'Results') : say('最近使用', 'Recent canvases')}</small>
        <div className="canvas-switcher-results">
          {list.map((c, i) => (
            <button
              type="button"
              key={c.id}
              className={i === index ? 'active' : ''}
              onClick={() => {
                void Promise.resolve(onOpen(c.id)).then((result) => {
                  if (result !== false) onClose();
                });
              }}
              onContextMenu={(e) => {
                if (e.shiftKey) return;
                e.preventDefault();
                e.stopPropagation();
                setMenu({ canvas: c, x: e.clientX, y: e.clientY, openedAt: Date.now() });
              }}
            >
              <span>▧</span>
              <strong>{c.name}</strong>
              {c.starred && <i>★</i>}
              {i === index && <kbd>↵</kbd>}
            </button>
          ))}
          {!list.length && <p>{say('没有匹配的画布', 'No matching canvases')}</p>}
        </div>
        <footer>{say('↑ ↓ 选择 · Enter 打开', '↑ ↓ navigate · Enter open')}</footer>
        {menu && (
          <ContextMenu
            x={menu.x}
            y={menu.y}
            openKey={`switcher:${menu.canvas.id}:${menu.x}:${menu.y}:${menu.openedAt}`}
            ariaLabel={menu.canvas.name}
            header={{ badgeTone: 'canvas', title: menu.canvas.name }}
            sections={[
              [
                {
                  id: 'sw-open',
                  icon: 'locate',
                  label: say('打开画布', 'Open canvas'),
                  onSelect: () => {
                    void Promise.resolve(onOpen(menu.canvas.id)).then((result) => {
                      if (result !== false) onClose();
                    });
                  },
                },
                {
                  id: 'sw-copy-link',
                  icon: 'link',
                  label: say('复制画布链接', 'Copy canvas link'),
                  onSelect: () => {
                    navigator.clipboard?.writeText?.(`[[${menu.canvas.name}]]`).catch?.(() => {});
                  },
                },
              ],
            ]}
            onClose={() => setMenu(null)}
          />
        )}
      </section>
    </div>
  );
}
