// Server-side Obsidian / local Markdown Vault Bridge routes.
// All file reads & writes are strictly sandboxed inside the user-configured vault root,
// restricted to .md files, and gated behind the 'vault-bridge' plugin switch.
import path from 'node:path';
import os from 'node:os';
import { mkdir, readdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { parseMarkdownNote } from './vault-format.mjs';

const SKIP_DIRS = new Set(['.obsidian', '.git', '.trash', '.stfolder', 'node_modules', '.venv', 'dist']);
const MAX_SCAN_FILES = 2000;
const MAX_NOTE_BYTES = 2 * 1024 * 1024; // 2 MB safety cap

function expandHome(inputPath) {
  const raw = String(inputPath || '').trim();
  if (!raw) return '';
  if (raw === '~') return os.homedir();
  if (raw.startsWith('~/') || raw.startsWith('~\\')) {
    return path.join(os.homedir(), raw.slice(2));
  }
  return raw;
}

function makeError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

export async function resolveVaultRoot(vaultPath) {
  const expanded = expandHome(vaultPath);
  if (!expanded) throw makeError('请先填写知识库目录路径。', 400);
  if (expanded.includes('\0')) throw makeError('知识库路径无效。', 400);
  let info;
  try {
    info = await stat(expanded);
  } catch {
    throw makeError(`找不到知识库目录：${expanded}`, 404);
  }
  if (!info.isDirectory()) {
    throw makeError(`该路径不是文件夹：${expanded}`, 400);
  }
  return realpath(expanded);
}

function isInsideRoot(rootReal, targetPath) {
  const rel = path.relative(rootReal, targetPath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export async function resolveVaultFile(vaultPath, relativePath, { mustExist = true } = {}) {
  const rootReal = await resolveVaultRoot(vaultPath);
  const cleanRel = String(relativePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim();
  if (!cleanRel || cleanRel.includes('\0')) {
    throw makeError('笔记路径无效。', 400);
  }
  if (!cleanRel.toLowerCase().endsWith('.md')) {
    throw makeError('出于安全限制，仅允许读写 .md Markdown 笔记文件。', 400);
  }

  const candidate = path.resolve(rootReal, cleanRel);
  if (!isInsideRoot(rootReal, candidate)) {
    throw makeError('禁止访问知识库目录以外的文件路径。', 403);
  }

  if (mustExist) {
    let realTarget;
    try {
      realTarget = await realpath(candidate);
    } catch {
      throw makeError(`找不到笔记文件：${cleanRel}`, 404);
    }
    if (!isInsideRoot(rootReal, realTarget)) {
      throw makeError('禁止读取指向知识库目录外部的符号链接。', 403);
    }
    const info = await stat(realTarget);
    if (!info.isFile()) throw makeError(`该路径不是文件：${cleanRel}`, 400);
    if (info.size > MAX_NOTE_BYTES) {
      throw makeError('该笔记文件超过 2 MB 大小限制。', 413);
    }
    return {
      rootReal,
      fullPath: realTarget,
      relativePath: path.relative(rootReal, realTarget).replace(/\\/g, '/'),
      info,
    };
  }

  // For write: validate existing ancestor directory doesn't escape via symlink
  const parentDir = path.dirname(candidate);
  let checkDir = parentDir;
  while (checkDir && checkDir !== rootReal && checkDir !== path.dirname(checkDir)) {
    try {
      const realAncestor = await realpath(checkDir);
      if (realAncestor !== rootReal && !isInsideRoot(rootReal, realAncestor)) {
        throw makeError('目标目录超出知识库范围。', 403);
      }
      break;
    } catch (err) {
      if (err?.status === 403) throw err;
      checkDir = path.dirname(checkDir);
    }
  }

  return {
    rootReal,
    fullPath: candidate,
    relativePath: path.relative(rootReal, candidate).replace(/\\/g, '/'),
  };
}

function makeExcerpt(raw) {
  const { body } = parseMarkdownNote(raw);
  return body
    .replace(/^#+\s+/gm, '')
    .replace(/[`*_>#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

export async function vaultScan({ vaultPath, query = '', limit = 120 }) {
  const rootReal = await resolveVaultRoot(vaultPath);
  let isObsidianVault = false;
  try {
    isObsidianVault = (await stat(path.join(rootReal, '.obsidian'))).isDirectory();
  } catch {
    isObsidianVault = false;
  }

  const found = [];
  async function walk(dir) {
    if (found.length >= MAX_SCAN_FILES) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (found.length >= MAX_SCAN_FILES) break;
      if (entry.name.startsWith('.') && SKIP_DIRS.has(entry.name)) continue;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await walk(path.join(dir, entry.name));
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        const fullPath = path.join(dir, entry.name);
        try {
          const info = await stat(fullPath);
          const relPath = path.relative(rootReal, fullPath).replace(/\\/g, '/');
          const folder = path.dirname(relPath) === '.' ? '' : path.dirname(relPath);
          const title = entry.name.replace(/\.md$/i, '');
          found.push({
            relativePath: relPath,
            title,
            folder,
            updatedAt: info.mtimeMs,
            size: info.size,
            fullPath,
          });
        } catch {
          /* skip unreadable file */
        }
      }
    }
  }

  await walk(rootReal);
  found.sort((a, b) => b.updatedAt - a.updatedAt);

  const term = String(query || '').trim().toLowerCase();
  const maxItems = Math.max(1, Math.min(300, Number(limit) || 120));
  const filtered = [];

  for (const item of found) {
    if (filtered.length >= maxItems) break;
    const pathHit =
      !term ||
      item.title.toLowerCase().includes(term) ||
      item.relativePath.toLowerCase().includes(term);

    let excerpt = '';
    if (pathHit) {
      try {
        const head = (await readFile(item.fullPath, 'utf8')).slice(0, 1200);
        excerpt = makeExcerpt(head);
      } catch {
        excerpt = '';
      }
      filtered.push({
        relativePath: item.relativePath,
        title: item.title,
        folder: item.folder,
        excerpt,
        updatedAt: item.updatedAt,
        size: item.size,
      });
    } else if (term && item.size <= 160 * 1024) {
      // Also search inside smaller markdown bodies when query is specified
      try {
        const raw = await readFile(item.fullPath, 'utf8');
        if (raw.toLowerCase().includes(term)) {
          filtered.push({
            relativePath: item.relativePath,
            title: item.title,
            folder: item.folder,
            excerpt: makeExcerpt(raw),
            updatedAt: item.updatedAt,
            size: item.size,
          });
        }
      } catch {
        /* ignore unreadable */
      }
    }
  }

  return {
    ok: true,
    vaultPath: rootReal,
    isObsidianVault,
    totalNotes: found.length,
    notes: filtered,
  };
}

export async function vaultRead({ vaultPath, relativePath }) {
  const target = await resolveVaultFile(vaultPath, relativePath, { mustExist: true });
  const raw = await readFile(target.fullPath, 'utf8');
  const parsed = parseMarkdownNote(raw, path.basename(target.relativePath, '.md'));
  return {
    ok: true,
    vaultPath: target.rootReal,
    relativePath: target.relativePath,
    fullPath: target.fullPath,
    title: parsed.title,
    tags: parsed.tags,
    body: parsed.body,
    frontmatterRaw: parsed.frontmatterRaw,
    raw,
    updatedAt: target.info.mtimeMs,
    size: target.info.size,
  };
}

export async function vaultWrite({ vaultPath, relativePath, content }) {
  const target = await resolveVaultFile(vaultPath, relativePath, { mustExist: false });
  const text = String(content ?? '');
  if (Buffer.byteLength(text, 'utf8') > MAX_NOTE_BYTES) {
    throw makeError('写入内容超过 2 MB 限制。', 413);
  }
  const parentDir = path.dirname(target.fullPath);
  await mkdir(parentDir, { recursive: true });
  const realParent = await realpath(parentDir);
  if (realParent !== target.rootReal && !isInsideRoot(target.rootReal, realParent)) {
    throw makeError('目标写入目录超出知识库范围。', 403);
  }
  const tmpPath = `${target.fullPath}.wf-tmp-${Date.now()}`;
  await writeFile(tmpPath, text, 'utf8');
  await rename(tmpPath, target.fullPath);
  const info = await stat(target.fullPath);
  return {
    ok: true,
    vaultPath: target.rootReal,
    relativePath: target.relativePath,
    fullPath: target.fullPath,
    updatedAt: info.mtimeMs,
    size: info.size,
  };
}

export const vaultRoutes = {
  '/vault/scan': vaultScan,
  '/vault/read': vaultRead,
  '/vault/write': vaultWrite,
};
