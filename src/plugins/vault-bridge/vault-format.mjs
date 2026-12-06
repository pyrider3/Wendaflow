// Pure formatting & parsing helpers for Obsidian / local Markdown Vault Bridge.

export function normalizeVaultSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const vaultPath = String(src.vaultPath || '').trim();
  const exportFolder = String(src.exportFolder ?? 'Wendaflow')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .trim();
  const includeFrontmatter = src.includeFrontmatter !== false;
  return { vaultPath, exportFolder, includeFrontmatter };
}

export function sanitizeNoteFilename(name, fallback = 'Untitled') {
  const base = String(name || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^\.+|\.+$/g, '')
    .trim()
    .slice(0, 96);
  const safe = base || fallback;
  return safe.toLowerCase().endsWith('.md') ? safe : `${safe}.md`;
}

function unquoteYaml(value) {
  const trimmed = String(value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function parseMarkdownNote(raw, fallbackTitle = 'Untitled') {
  const text = String(raw || '').replace(/\r\n/g, '\n');
  let frontmatterRaw = '';
  let body = text;
  let fmTitle = '';
  const tags = [];

  const fmMatch = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (fmMatch) {
    frontmatterRaw = fmMatch[0];
    body = text.slice(fmMatch[0].length).replace(/^\n+/, '');
    const fmLines = fmMatch[1].split('\n');
    let inTagsList = false;
    for (const line of fmLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (inTagsList) {
        const listItem = trimmed.match(/^-\s+(.+)$/);
        if (listItem) {
          const t = unquoteYaml(listItem[1]).replace(/^#/, '');
          if (t) tags.push(t);
          continue;
        }
        inTagsList = false;
      }
      const titleMatch = line.match(/^title\s*:\s*(.+)$/i);
      if (titleMatch) {
        fmTitle = unquoteYaml(titleMatch[1]);
        continue;
      }
      const tagsMatch = line.match(/^tags\s*:\s*(.*)$/i);
      if (tagsMatch) {
        const rest = tagsMatch[1].trim();
        if (!rest) {
          inTagsList = true;
        } else if (rest.startsWith('[') && rest.endsWith(']')) {
          rest
            .slice(1, -1)
            .split(',')
            .map((part) => unquoteYaml(part).replace(/^#/, ''))
            .filter(Boolean)
            .forEach((t) => tags.push(t));
        } else {
          rest
            .split(/[,\s]+/)
            .map((part) => unquoteYaml(part).replace(/^#/, ''))
            .filter(Boolean)
            .forEach((t) => tags.push(t));
        }
      }
    }
  }

  let headingTitle = '';
  if (!fmTitle) {
    const h1 = body.match(/^#\s+(.+)$/m);
    if (h1) headingTitle = h1[1].trim();
  }

  const title = fmTitle || headingTitle || String(fallbackTitle || 'Untitled').replace(/\.md$/i, '');
  const uniqueTags = [...new Set(tags)].slice(0, 12);
  return { title, tags: uniqueTags, frontmatterRaw, body: body.trim() };
}

function escapeYaml(value) {
  const str = String(value || '').replace(/[\r\n]+/g, ' ').trim();
  if (/[:#\[\]{}&*!|>'"%@`]/.test(str) || str === '') {
    return JSON.stringify(str);
  }
  return str;
}

export function buildVaultNoteContent({
  title = '',
  content = '',
  tags = [],
  canvasId = '',
  canvasName = '',
  nodeId = '',
  existingFrontmatter = '',
  includeFrontmatter = true,
}) {
  const cleanBody = String(content || '').replace(/\r\n/g, '\n').trim();
  if (existingFrontmatter) {
    const fm = existingFrontmatter.endsWith('\n') ? existingFrontmatter : `${existingFrontmatter}\n`;
    return `${fm}\n${cleanBody}\n`;
  }
  if (!includeFrontmatter) {
    return `${cleanBody}\n`;
  }
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const fmLines = ['---'];
  if (title) fmLines.push(`title: ${escapeYaml(title)}`);
  fmLines.push('source: Wendaflow');
  if (canvasName) fmLines.push(`canvas: ${escapeYaml(canvasName)}`);
  if (canvasId) fmLines.push(`wendaflow_canvas_id: ${escapeYaml(canvasId)}`);
  if (nodeId) fmLines.push(`wendaflow_node_id: ${escapeYaml(nodeId)}`);
  fmLines.push(`updated: ${escapeYaml(now)}`);
  const cleanTags = [...new Set((tags || []).map((t) => String(t || '').trim().replace(/^#/, '')).filter(Boolean))];
  if (cleanTags.length) {
    fmLines.push(`tags: [${cleanTags.map(escapeYaml).join(', ')}]`);
  }
  fmLines.push('---', '');
  return `${fmLines.join('\n')}\n${cleanBody}\n`;
}

export function canvasToObsidianMarkdown({
  canvasName = 'Untitled Canvas',
  canvasId = '',
  nodes = [],
  selectedIds = null,
  includeFrontmatter = true,
}) {
  const all = Array.isArray(nodes) ? nodes.filter((n) => n && n.type !== 'group') : [];
  const filterSet =
    selectedIds && selectedIds.size > 0
      ? new Set([...selectedIds].filter((id) => all.some((n) => n.id === id)))
      : null;
  const scoped = filterSet ? all.filter((n) => filterSet.has(n.id)) : all;
  const byId = new Map(scoped.map((n) => [n.id, n]));
  const children = new Map();
  const roots = [];

  for (const node of scoped) {
    if (node.parentId && byId.has(node.parentId)) {
      if (!children.has(node.parentId)) children.set(node.parentId, []);
      children.get(node.parentId).push(node);
    } else {
      roots.push(node);
    }
  }

  const sortNodes = (list) =>
    [...list].sort((a, b) => (a.order || 0) - (b.order || 0) || (a.y || 0) - (b.y || 0));

  const lines = [];
  if (includeFrontmatter) {
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    lines.push('---');
    lines.push(`title: ${escapeYaml(canvasName)}`);
    lines.push('source: Wendaflow');
    if (canvasId) lines.push(`wendaflow_canvas_id: ${escapeYaml(canvasId)}`);
    lines.push(`updated: ${escapeYaml(now)}`);
    lines.push('tags: [wendaflow]');
    lines.push('---', '');
  }

  lines.push(`# ${canvasName}`, '');

  const visited = new Set();
  function renderNode(node, depth) {
    if (!node || visited.has(node.id)) return;
    visited.add(node.id);

    const headingLevel = Math.min(6, Math.max(2, depth + 2));
    const heading = '#'.repeat(headingLevel);
    const title = String(node.title || node.prompt || 'Untitled').replace(/[\r\n]+/g, ' ').trim();
    const metaBits = [];
    if (node.model) metaBits.push(node.model);
    if (Array.isArray(node.tags) && node.tags.length) {
      metaBits.push(node.tags.map((t) => `#${String(t).replace(/^#/, '')}`).join(' '));
    }

    lines.push(`${heading} ${title}`);
    if (metaBits.length) lines.push(`> *${metaBits.join(' · ')}*`);

    if (Array.isArray(node.extraParentIds) && node.extraParentIds.length) {
      const mergedNames = node.extraParentIds
        .map((id) => byId.get(id)?.title || all.find((n) => n.id === id)?.title)
        .filter(Boolean);
      if (mergedNames.length) {
        lines.push(`> [!info] Merged: ${mergedNames.map((name) => `[[${canvasName}#${name}]]`).join(', ')}`);
      }
    }

    if (node.prompt && String(node.prompt).trim() && String(node.prompt).trim() !== title) {
      const promptLines = String(node.prompt).trim().split('\n').map((l) => `> ${l}`);
      lines.push('', '> [!question] Prompt', ...promptLines);
    }

    if (node.content && String(node.content).trim()) {
      lines.push('', String(node.content).trim());
    }
    lines.push('');

    for (const child of sortNodes(children.get(node.id) || [])) {
      renderNode(child, depth + 1);
    }
  }

  for (const root of sortNodes(roots)) {
    renderNode(root, 0);
  }
  for (const node of sortNodes(scoped)) {
    if (!visited.has(node.id)) renderNode(node, 0);
  }

  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}
