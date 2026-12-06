import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import {
  normalizeVaultSettings,
  sanitizeNoteFilename,
  parseMarkdownNote,
  buildVaultNoteContent,
  canvasToObsidianMarkdown,
} from './vault-format.mjs';
import { vaultScan, vaultRead, vaultWrite } from './vault-server.mjs';

test('parseMarkdownNote extracts YAML frontmatter title, tags, and body', () => {
  const raw = `---
title: "Architecture Decision"
tags: [design, backend]
---

# Ignored H1
Actual note body here.`;
  const parsed = parseMarkdownNote(raw, 'fallback');
  assert.equal(parsed.title, 'Architecture Decision');
  assert.deepEqual(parsed.tags, ['design', 'backend']);
  assert.ok(parsed.body.includes('Actual note body here.'));
  assert.ok(parsed.frontmatterRaw.startsWith('---'));
});

test('canvasToObsidianMarkdown exports tree structure, prompts, and merged links', () => {
  const nodes = [
    { id: 'n1', type: 'conversation', title: '选题', prompt: '分析架构', content: '结论 A', model: 'gpt-5', order: 1 },
    { id: 'n2', type: 'conversation', parentId: 'n1', title: '补充视角', prompt: '风险是什么', content: '风险 B', order: 2 },
    { id: 'n3', type: 'conversation', parentId: 'n1', extraParentIds: ['n2'], title: '综合结论', content: '最终落地', order: 3 },
    { id: 'g1', type: 'group', title: '分组' },
  ];
  const md = canvasToObsidianMarkdown({
    canvasName: '系统设计',
    canvasId: 'c-1',
    nodes,
  });
  assert.ok(md.includes('source: Wendaflow'));
  assert.ok(md.includes('# 系统设计'));
  assert.ok(md.includes('## 选题'));
  assert.ok(md.includes('### 补充视角'));
  assert.ok(md.includes('[[系统设计#补充视角]]'));
  assert.ok(!md.includes('## 分组'));
});

test('sanitizeNoteFilename and normalizeVaultSettings clean paths cleanly', () => {
  assert.equal(sanitizeNoteFilename('产品/设计:2026?'), '产品-设计-2026-.md');
  assert.equal(sanitizeNoteFilename('notes.md'), 'notes.md');
  const norm = normalizeVaultSettings({ vaultPath: '  ~/Vault  ', exportFolder: '/Wendaflow/Exports/' });
  assert.equal(norm.vaultPath, '~/Vault');
  assert.equal(norm.exportFolder, 'Wendaflow/Exports');
});

test('vaultScan, vaultRead, vaultWrite work end-to-end and block traversal/symlinks', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'wf-vault-test-'));
  const outsideFile = path.join(os.tmpdir(), `wf-secret-${Date.now()}.md`);
  try {
    await mkdir(path.join(tmpDir, '.obsidian'), { recursive: true });
    await mkdir(path.join(tmpDir, 'Notes'), { recursive: true });
    await writeFile(path.join(tmpDir, 'Notes', 'Design.md'), '---\ntitle: Design Doc\ntags:\n  - core\n---\nHello Obsidian!', 'utf8');
    await writeFile(path.join(tmpDir, 'Notes', 'Ignore.txt'), 'not markdown', 'utf8');
    await writeFile(outsideFile, 'top secret', 'utf8');
    await symlink(outsideFile, path.join(tmpDir, 'escape.md'));

    const scanned = await vaultScan({ vaultPath: tmpDir, query: 'Design' });
    assert.equal(scanned.isObsidianVault, true);
    assert.equal(scanned.notes.length, 1);
    assert.equal(scanned.notes[0].relativePath, 'Notes/Design.md');

    const read = await vaultRead({ vaultPath: tmpDir, relativePath: 'Notes/Design.md' });
    assert.equal(read.title, 'Design Doc');
    assert.deepEqual(read.tags, ['core']);
    assert.equal(read.body, 'Hello Obsidian!');

    const writtenContent = buildVaultNoteContent({
      title: 'Exported',
      content: 'Canvas conclusion',
      canvasName: 'Main',
    });
    const written = await vaultWrite({
      vaultPath: tmpDir,
      relativePath: 'Wendaflow/Exported.md',
      content: writtenContent,
    });
    assert.equal(written.ok, true);
    assert.equal(written.relativePath, 'Wendaflow/Exported.md');

    const roundTrip = await vaultRead({ vaultPath: tmpDir, relativePath: 'Wendaflow/Exported.md' });
    assert.equal(roundTrip.title, 'Exported');
    assert.equal(roundTrip.body, 'Canvas conclusion');

    // Security checks: traversal, non-md, symlink escape
    await assert.rejects(() => vaultRead({ vaultPath: tmpDir, relativePath: '../etc/passwd.md' }), /禁止访问/);
    await assert.rejects(() => vaultRead({ vaultPath: tmpDir, relativePath: 'Notes/Ignore.txt' }), /仅允许读写 \.md/);
    await assert.rejects(() => vaultRead({ vaultPath: tmpDir, relativePath: 'escape.md' }), /符号链接/);
    await assert.rejects(() => vaultWrite({ vaultPath: tmpDir, relativePath: '../evil.md', content: 'x' }), /禁止访问/);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
    await rm(outsideFile, { force: true });
  }
});
