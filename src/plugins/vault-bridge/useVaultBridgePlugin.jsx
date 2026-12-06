// Obsidian / Local Markdown Vault Bridge plugin:
// Two-way bridge between a local Obsidian / Markdown knowledge base and Wendaflow canvases.
// Pull any Markdown note onto the canvas as a linked card, edit/refresh/write-back in 1 click,
// or export the entire canvas (or selected branch) as structured Obsidian Markdown.
import React, { useEffect, useRef, useState } from 'react';
import { LOCAL_PROXY_URL, PUBLIC_WEB } from '../../localProxy.js';
import { findBranchPosition } from '../../canvas/canvasDb.mjs';
import { Page, Group, Row, Fields, Field, Input, Switch, Button, Status } from '../../components/settings/ui.jsx';
import { ContextMenu } from '../../components/ContextMenu.jsx';
import { useExitAnimation } from '../../components/useExitAnimation.js';
import { syncPluginsToServer } from '../registry.js';
import {
  normalizeVaultSettings,
  sanitizeNoteFilename,
  buildVaultNoteContent,
  canvasToObsidianMarkdown,
} from './vault-format.mjs';
import './vault-bridge.css';

export const VAULT_PLUGIN_ID = 'vault-bridge';
const SETTINGS_KEY = 'wendaflow-vault-bridge-v1';

function VaultDrawerShell({
  norm,
  scanState,
  query,
  setQuery,
  onScan,
  onImport,
  onLocateExisting,
  existingByPath,
  onExportAll,
  onExportSelected,
  exporting,
  selectedCount,
  onOpenSettings,
  onClose,
  notify,
  tr,
}) {
  const drawerRef = useRef(null);
  const [menu, setMenu] = useState(null);
  useExitAnimation(drawerRef, { duration: 190, to: 'translateX(24px) scale(.985)', inPlace: true });

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') {
        if (menu) {
          event.preventDefault();
          setMenu(null);
          return;
        }
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menu, onClose]);

  return (
    <aside
      ref={drawerRef}
      className="vault-drawer"
      aria-label={tr('知识库桥接面板', 'Vault Bridge drawer')}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <header className="vault-drawer-head">
        <div className="vault-drawer-title">
          <div className="vault-drawer-title-row">
            <strong>{tr('Obsidian / 本地知识库', 'Obsidian / Local Vault')}</strong>
            {scanState.totalNotes > 0 && (
              <span className="vault-count-pill">{scanState.totalNotes}</span>
            )}
          </div>
          <small title={scanState.resolvedPath || norm.vaultPath}>
            {scanState.resolvedPath || norm.vaultPath || tr('尚未设置知识库路径', 'Vault path not set')}
          </small>
        </div>
        <button
          type="button"
          className="vault-drawer-close"
          aria-label={tr('关闭', 'Close')}
          onClick={onClose}
        >
          <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8" /></svg>
        </button>
      </header>

      <div className="vault-drawer-tools">
        <div className="vault-search-box">
          <svg className="vault-bar-svg" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="7" cy="7" r="4.6" />
            <path d="m10.8 10.8 3 3" />
          </svg>
          <input
            type="search"
            value={query}
            placeholder={tr('实时搜索笔记标题或正文…', 'Search notes live by title or body…')}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onScan(query);
            }}
          />
        </div>
        <Button className="small" disabled={scanState.loading} onClick={() => onScan(query)}>
          {tr('刷新', 'Refresh')}
        </Button>
      </div>

      <div className="vault-drawer-list">
        {!norm.vaultPath ? (
          <div className="vault-drawer-empty">
            <p>{tr('先指定本地 Obsidian 或 Markdown 文件夹路径，就可以双向导入与导出笔记。', 'Set your local Obsidian or Markdown folder path to import and export notes two-way.')}</p>
            <Button kind="primary" className="small" onClick={onOpenSettings}>
              {tr('前往配置知识库', 'Configure vault')}
            </Button>
          </div>
        ) : scanState.tone === 'error' ? (
          <div className="vault-drawer-empty">
            <Status tone="error">{scanState.text}</Status>
            <Button className="small" onClick={onOpenSettings}>
              {tr('修改路径', 'Change path')}
            </Button>
          </div>
        ) : scanState.notes.length ? (
          scanState.notes.map((note) => {
            const existingId = existingByPath.get(note.relativePath);
            return (
              <div
                key={note.relativePath}
                className="vault-note-row"
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setMenu({ note, existingId, x: event.clientX, y: event.clientY, openedAt: Date.now() });
                }}
              >
                <div className="vault-note-info">
                  <strong title={note.relativePath}>{note.title}</strong>
                  {note.folder && <small>{note.folder}</small>}
                  {note.excerpt && <span>{note.excerpt}</span>}
                </div>
                <div className="vault-note-btns">
                  {existingId && (
                    <Button className="small ghost" onClick={() => onLocateExisting(existingId)}>
                      {tr('定位', 'Locate')}
                    </Button>
                  )}
                  <Button
                    className="small"
                    onClick={() => onImport(note.relativePath)}
                  >
                    {tr('拉入画布', 'Import')}
                  </Button>
                </div>
              </div>
            );
          })
        ) : (
          <div className="vault-drawer-empty">
            <p>{scanState.loading ? tr('正在扫描知识库…', 'Scanning vault…') : tr('未找到匹配的 Markdown 笔记。', 'No matching Markdown notes found.')}</p>
          </div>
        )}
      </div>

      <footer className="vault-drawer-foot">
        <Button
          kind="primary"
          className="small"
          disabled={exporting || !norm.vaultPath}
          onClick={onExportAll}
        >
          {tr('导出当前画布', 'Export canvas')}
        </Button>
        {selectedCount > 0 && (
          <Button
            className="small"
            disabled={exporting || !norm.vaultPath}
            onClick={onExportSelected}
          >
            {tr('导出已选 ({0})', 'Export selected ({0})').replace('{0}', String(selectedCount))}
          </Button>
        )}
        <Button className="small ghost" onClick={onOpenSettings}>
          {tr('设置', 'Settings')}
        </Button>
      </footer>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          openKey={`vault:${menu.note.relativePath}:${menu.x}:${menu.y}:${menu.openedAt}`}
          ariaLabel={menu.note.title}
          header={{
            badgeTone: 'thought',
            title: menu.note.title,
            subtitle: menu.note.relativePath,
          }}
          sections={[
            [
              {
                id: 'vault-import',
                icon: 'plus',
                label: tr('拉入画布', 'Import'),
                onSelect: () => onImport(menu.note.relativePath),
              },
              menu.existingId && {
                id: 'vault-locate',
                icon: 'locate',
                label: tr('定位画布卡片', 'Locate on canvas'),
                onSelect: () => onLocateExisting(menu.existingId),
              },
              {
                id: 'vault-copy-wiki',
                icon: 'link',
                label: tr('复制双链', 'Copy wiki link'),
                onSelect: () => {
                  const link = `[[${menu.note.title}]]`;
                  navigator.clipboard?.writeText(link).then(
                    () => notify?.(tr('已复制。', 'Copied.')),
                    () => notify?.(tr('复制失败。', 'Copy failed.')),
                  );
                },
              },
              {
                id: 'vault-copy-path',
                icon: 'copy',
                label: tr('复制笔记路径', 'Copy note path'),
                onSelect: () => {
                  navigator.clipboard?.writeText(menu.note.relativePath).then(
                    () => notify?.(tr('已复制。', 'Copied.')),
                    () => notify?.(tr('复制失败。', 'Copy failed.')),
                  );
                },
              },
            ],
          ]}
          onClose={() => setMenu(null)}
        />
      )}
    </aside>
  );
}

function readSettings() {
  try {
    return normalizeVaultSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'));
  } catch {
    return normalizeVaultSettings(null);
  }
}

export function useVaultBridgePlugin(app) {
  const {
    enabled,
    settingsOpen,
    settingsSection,
    openSettingsSection,
    notify,
    tr,
    nodes,
    nodeSizes,
    selectedIds,
    selectedId,
    canvasRef,
    viewportRef,
    beginHistory,
    endHistory,
    setNodes,
    setSelectedIds,
    setSelectedId,
    setNewNodeId,
    activeCanvasIdRef,
    activeCanvasName,
    currentNodes,
    updateTaskNode,
    focusNodeById,
    enabledPluginState,
  } = app;

  const [settings, setSettings] = useState(readSettings);
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      /* storage blocked */
    }
  }, [settings]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scanState, setScanState] = useState({
    loading: false,
    tone: 'idle',
    text: '',
    isObsidianVault: false,
    totalNotes: 0,
    resolvedPath: '',
    notes: [],
  });
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!enabled && drawerOpen) setDrawerOpen(false);
  }, [enabled, drawerOpen]);

  async function vaultCall(path, body = {}, retried = false) {
    if (PUBLIC_WEB) {
      throw new Error(
        tr(
          '公开网页版无法访问本机 Obsidian 知识库，请使用本机版本。',
          'The public web version cannot access a local Obsidian vault. Use the local version.',
        ),
      );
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
      (await syncPluginsToServer(enabledPluginState || { [VAULT_PLUGIN_ID]: true }))
    ) {
      return vaultCall(path, body, true);
    }
    if (!response.ok) throw new Error(result?.error || `HTTP ${response.status}`);
    return result;
  }

  async function scanVault(searchText = query, pathOverride = null) {
    const norm = normalizeVaultSettings(settings);
    const targetPath = (pathOverride ?? norm.vaultPath).trim();
    if (!targetPath) {
      setScanState((cur) => ({
        ...cur,
        loading: false,
        tone: 'error',
        text: tr('请先输入本机 Obsidian 或 Markdown 知识库目录路径。', 'Enter a local Obsidian or Markdown vault directory path first.'),
      }));
      return null;
    }
    setScanState((cur) => ({
      ...cur,
      loading: true,
      tone: 'idle',
      text: tr('正在扫描知识库…', 'Scanning vault…'),
    }));
    try {
      const data = await vaultCall('/vault/scan', {
        vaultPath: targetPath,
        query: searchText,
        limit: 120,
      });
      const kind = data.isObsidianVault
        ? tr('Obsidian 知识库', 'Obsidian vault')
        : tr('Markdown 目录', 'Markdown folder');
      setScanState({
        loading: false,
        tone: 'ok',
        text: tr(
          '已连接 {0} · 共 {1} 篇笔记',
          'Connected to {0} · {1} notes',
        )
          .replace('{0}', kind)
          .replace('{1}', String(data.totalNotes)),
        isObsidianVault: Boolean(data.isObsidianVault),
        totalNotes: data.totalNotes || 0,
        resolvedPath: data.vaultPath || targetPath,
        notes: data.notes || [],
      });
      return data;
    } catch (error) {
      setScanState((cur) => ({
        ...cur,
        loading: false,
        tone: 'error',
        text: error.message,
      }));
      return null;
    }
  }

  // Auto-scan + debounced live search while drawer or settings is open
  useEffect(() => {
    if (!enabled || PUBLIC_WEB) return undefined;
    const norm = normalizeVaultSettings(settings);
    if (!norm.vaultPath) return undefined;
    if (!drawerOpen && !(settingsOpen && settingsSection === VAULT_PLUGIN_ID)) return undefined;
    const timer = window.setTimeout(() => {
      void scanVault(query);
    }, query ? 220 : 0);
    return () => window.clearTimeout(timer);
  }, [enabled, drawerOpen, settingsOpen, settingsSection, query]);

  async function importNoteToCanvas(relativePath) {
    const norm = normalizeVaultSettings(settings);
    if (!norm.vaultPath) {
      notify(tr('请先在设置中配置知识库路径。', 'Configure your vault path in Settings first.'));
      return false;
    }
    try {
      const note = await vaultCall('/vault/read', {
        vaultPath: norm.vaultPath,
        relativePath,
      });
      const liveNodes = currentNodes();
      const anchor = selectedId ? liveNodes.find((n) => n.id === selectedId && n.type !== 'group') : null;

      let pos;
      if (anchor) {
        pos = findBranchPosition(liveNodes, anchor, nodeSizes);
      } else if (canvasRef?.current && viewportRef?.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        const vp = viewportRef.current;
        const zoom = vp.zoom || 1;
        const offset = (liveNodes.length % 5) * 28;
        pos = {
          x: Math.round((rect.width * 0.45 - vp.x) / zoom) + offset,
          y: Math.round((rect.height * 0.38 - vp.y) / zoom) + offset,
        };
      } else {
        pos = { x: 220, y: 180 };
      }

      const maxOrder = liveNodes.reduce((acc, n) => Math.max(acc, Number(n.order || 0)), 0);
      const id = `vault-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const card = {
        id,
        type: 'thought',
        parentId: anchor ? anchor.id : null,
        title: note.title,
        content: note.body || '',
        tags: note.tags?.length ? note.tags : [tr('知识库', 'Vault')],
        color: '#eef6ff',
        x: pos.x,
        y: pos.y,
        width: 380,
        order: maxOrder + 1,
        status: 'done',
        vault: {
          vaultPath: note.vaultPath || norm.vaultPath,
          relativePath: note.relativePath,
          frontmatterRaw: note.frontmatterRaw || '',
          syncedAt: Date.now(),
        },
      };

      beginHistory();
      setNodes((items) => [...items, card]);
      setSelectedId(id);
      setSelectedIds(new Set([id]));
      setNewNodeId(id);
      endHistory();
      window.requestAnimationFrame(() => focusNodeById?.(id));

      notify(
        tr('已将「{0}」拉入画布', 'Imported "{0}" to canvas').replace('{0}', note.title),
      );
      return true;
    } catch (error) {
      notify(error.message);
      return false;
    }
  }

  async function refreshVaultCard(node) {
    if (!node?.vault?.relativePath) return false;
    const canvasId = activeCanvasIdRef.current;
    const vaultPath = node.vault.vaultPath || normalizeVaultSettings(settings).vaultPath;
    updateTaskNode(canvasId, node.id, (cur) => ({
      ...cur,
      vault: { ...(cur.vault || {}), syncing: true },
    }));
    try {
      const note = await vaultCall('/vault/read', {
        vaultPath,
        relativePath: node.vault.relativePath,
      });
      updateTaskNode(canvasId, node.id, (cur) => ({
        ...cur,
        title: note.title || cur.title,
        content: note.body || '',
        tags: note.tags?.length ? note.tags : cur.tags,
        vault: {
          ...(cur.vault || {}),
          vaultPath: note.vaultPath || vaultPath,
          relativePath: note.relativePath,
          frontmatterRaw: note.frontmatterRaw || '',
          syncedAt: Date.now(),
          syncing: false,
        },
      }));
      notify(tr('已从知识库刷新卡片内容', 'Refreshed card from vault'));
      return true;
    } catch (error) {
      updateTaskNode(canvasId, node.id, (cur) => ({
        ...cur,
        vault: { ...(cur.vault || {}), syncing: false },
      }));
      notify(error.message);
      return false;
    }
  }

  async function pushVaultCard(node) {
    if (!node?.vault?.relativePath) return false;
    const canvasId = activeCanvasIdRef.current;
    const norm = normalizeVaultSettings(settings);
    const vaultPath = node.vault.vaultPath || norm.vaultPath;
    updateTaskNode(canvasId, node.id, (cur) => ({
      ...cur,
      vault: { ...(cur.vault || {}), syncing: true },
    }));
    try {
      const content = buildVaultNoteContent({
        title: node.title,
        content: node.content,
        tags: node.tags,
        canvasId,
        canvasName: activeCanvasName,
        nodeId: node.id,
        existingFrontmatter: node.vault.frontmatterRaw || '',
        includeFrontmatter: norm.includeFrontmatter,
      });
      const res = await vaultCall('/vault/write', {
        vaultPath,
        relativePath: node.vault.relativePath,
        content,
      });
      updateTaskNode(canvasId, node.id, (cur) => ({
        ...cur,
        vault: {
          ...(cur.vault || {}),
          vaultPath: res.vaultPath || vaultPath,
          relativePath: res.relativePath,
          syncedAt: Date.now(),
          syncing: false,
        },
      }));
      notify(
        tr('已写回知识库：{0}', 'Written back to vault: {0}').replace('{0}', res.relativePath),
      );
      return true;
    } catch (error) {
      updateTaskNode(canvasId, node.id, (cur) => ({
        ...cur,
        vault: { ...(cur.vault || {}), syncing: false },
      }));
      notify(error.message);
      return false;
    }
  }

  async function exportCanvasToVault(selectedOnly = false) {
    const norm = normalizeVaultSettings(settings);
    if (!norm.vaultPath) {
      notify(tr('请先在设置中配置知识库路径。', 'Configure your vault path in Settings first.'));
      openSettingsSection?.(VAULT_PLUGIN_ID);
      return false;
    }
    const liveNodes = currentNodes();
    const useSelection = selectedOnly && selectedIds?.size > 0;
    const canvasTitle = activeCanvasName || tr('未命名画布', 'Untitled canvas');
    const filename = sanitizeNoteFilename(
      useSelection ? `${canvasTitle} - excerpt` : canvasTitle,
    );
    const relativePath = norm.exportFolder ? `${norm.exportFolder}/${filename}` : filename;
    const markdown = canvasToObsidianMarkdown({
      canvasName: canvasTitle,
      canvasId: activeCanvasIdRef.current,
      nodes: liveNodes,
      selectedIds: useSelection ? selectedIds : null,
      includeFrontmatter: norm.includeFrontmatter,
    });

    setExporting(true);
    try {
      const res = await vaultCall('/vault/write', {
        vaultPath: norm.vaultPath,
        relativePath,
        content: markdown,
      });
      notify(
        tr('已导出到知识库：{0}', 'Exported to vault: {0}').replace('{0}', res.relativePath),
      );
      void scanVault(query);
      return true;
    } catch (error) {
      notify(error.message);
      return false;
    } finally {
      setExporting(false);
    }
  }

  function renderDrawer() {
    if (!enabled || !drawerOpen || PUBLIC_WEB) return null;
    const norm = normalizeVaultSettings(settings);
    const selectedCount = selectedIds?.size || 0;
    const existingByPath = new Map();
    for (const n of nodes || []) {
      if (n?.vault?.relativePath && !existingByPath.has(n.vault.relativePath)) {
        existingByPath.set(n.vault.relativePath, n.id);
      }
    }
    return (
      <VaultDrawerShell
        norm={norm}
        scanState={scanState}
        query={query}
        setQuery={setQuery}
        onScan={(q) => void scanVault(q)}
        onImport={(rel) => void importNoteToCanvas(rel)}
        onLocateExisting={(id) => focusNodeById?.(id)}
        existingByPath={existingByPath}
        onExportAll={() => void exportCanvasToVault(false)}
        onExportSelected={() => void exportCanvasToVault(true)}
        exporting={exporting}
        selectedCount={selectedCount}
        onOpenSettings={() => openSettingsSection?.(VAULT_PLUGIN_ID)}
        onClose={() => setDrawerOpen(false)}
        notify={notify}
        tr={tr}
      />
    );
  }

  function renderSettings() {
    const norm = normalizeVaultSettings(settings);
    return (
      <Page
        title={tr('Obsidian / 本地知识库桥接', 'Obsidian / Markdown Vault Bridge')}
        description={tr(
          '双向连接本机 Obsidian Vault 或任意 Markdown 笔记文件夹：把笔记拉进画布讨论，再把画布结晶一键写回知识库。',
          'Connect a local Obsidian Vault or Markdown folder two-way: pull notes onto the canvas and write insights back as Markdown.',
        )}
      >
        <Group
          title={tr('知识库目录设置', 'Vault folder settings')}
          hint={tr(
            '所有文件读写严格限制在该目录内的 .md 文件，安全不越界。',
            'All reads and writes are strictly sandboxed to .md files inside this folder.',
          )}
        >
          <Fields>
            <Field label={tr('本机知识库路径', 'Local vault path')} span>
              <Input
                value={norm.vaultPath}
                placeholder={tr('例如：~/Documents/ObsidianVault', 'e.g. ~/Documents/ObsidianVault')}
                onChange={(e) =>
                  setSettings((cur) => normalizeVaultSettings({ ...cur, vaultPath: e.target.value }))
                }
              />
            </Field>
            <Field label={tr('画布导出子目录', 'Export subfolder')}>
              <Input
                value={norm.exportFolder}
                placeholder="Wendaflow"
                onChange={(e) =>
                  setSettings((cur) => normalizeVaultSettings({ ...cur, exportFolder: e.target.value }))
                }
              />
            </Field>
          </Fields>

          <Row
            title={tr('导出时附带 YAML 属性头', 'Include YAML frontmatter on export')}
            hint={tr('写入 title、source、canvas 与 tags 字段，方便 Obsidian Dataview 与双链检索。', 'Writes title, source, canvas, and tags metadata for Obsidian properties & Dataview.')}
          >
            <Switch
              checked={norm.includeFrontmatter}
              onChange={(checked) =>
                setSettings((cur) => normalizeVaultSettings({ ...cur, includeFrontmatter: checked }))
              }
              label={tr('导出时附带 YAML 属性头', 'Include YAML frontmatter on export')}
            />
          </Row>

          <div className="sx-actionbar">
            <Status tone={scanState.tone}>
              {scanState.text ||
                tr('填写目录后点击「扫描知识库」验证连接', 'Enter a folder path and click Scan vault to connect')}
            </Status>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button
                disabled={exporting || !norm.vaultPath}
                onClick={() => void exportCanvasToVault(false)}
              >
                {tr('导出当前画布', 'Export canvas')}
              </Button>
              <Button
                kind="primary"
                disabled={scanState.loading}
                onClick={() => void scanVault(query)}
              >
                {tr('扫描知识库', 'Scan vault')}
              </Button>
            </div>
          </div>
        </Group>

        <Group
          title={tr('知识库笔记预览', 'Vault notes preview')}
          hint={tr('点击「拉入画布」可直接把笔记变成画布上的联动卡片，支持后续刷新与写回。', 'Click Import to drop a note onto the canvas as a linked card with refresh & write-back.')}
        >
          <div style={{ display: 'flex', gap: 8 }}>
            <Input
              value={query}
              placeholder={tr('过滤笔记文件名或正文…', 'Filter notes by title or content…')}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void scanVault(query);
              }}
            />
            <Button disabled={scanState.loading} onClick={() => void scanVault(query)}>
              {tr('搜索', 'Search')}
            </Button>
          </div>
          {scanState.notes.length > 0 && (
            <div className="vault-settings-notes">
              {scanState.notes.slice(0, 30).map((note) => (
                <div key={note.relativePath} className="vault-note-row">
                  <div className="vault-note-info">
                    <strong>{note.title}</strong>
                    <small>{note.relativePath}</small>
                    {note.excerpt && <span>{note.excerpt}</span>}
                  </div>
                  <Button
                    className="small"
                    onClick={() => void importNoteToCanvas(note.relativePath)}
                  >
                    {tr('拉入画布', 'Import')}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Group>
      </Page>
    );
  }

  return {
    enabled,
    drawerOpen,
    setDrawerOpen,
    toggleDrawer: () => setDrawerOpen((v) => !v),
    settingsSection: enabled && !PUBLIC_WEB ? { id: VAULT_PLUGIN_ID, label: tr('知识库', 'Vault Bridge') } : null,
    cardActions: enabled ? { refreshVaultCard, pushVaultCard } : {},
    renderDrawer,
    renderSettings,
  };
}
