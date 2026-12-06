// Plan A server bridge for the AI Control plugin: detects installed external AI
// clients (Claude Code, Claude Desktop, Codex, Cursor, Antigravity, Windsurf),
// safely installs/removes the Wendaflow MCP entry with automatic timestamped
// backups, and exposes live Agent API diagnostics & pause control.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const MCP_SERVER_NAME = 'wendaflow';

function exists(targetPath) {
  return fs.access(targetPath).then(() => true, () => false);
}

function claudeDesktopConfigPath(homeDir, platform, env) {
  if (platform === 'darwin') return path.join(homeDir, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  if (platform === 'win32') return path.join(env.APPDATA || path.join(homeDir, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  return path.join(env.XDG_CONFIG_HOME || path.join(homeDir, '.config'), 'Claude', 'claude_desktop_config.json');
}

export function mcpClientSpecs({ homeDir = os.homedir(), platform = process.platform, env = process.env } = {}) {
  return [
    {
      id: 'claude-code',
      name: 'Claude Code',
      format: 'json',
      detectPaths: [path.join(homeDir, '.claude.json'), path.join(homeDir, '.claude')],
      configPath: path.join(homeDir, '.claude.json'),
    },
    {
      id: 'claude-desktop',
      name: 'Claude Desktop',
      format: 'json',
      detectPaths: [path.dirname(claudeDesktopConfigPath(homeDir, platform, env))],
      configPath: claudeDesktopConfigPath(homeDir, platform, env),
    },
    {
      id: 'codex',
      name: 'Codex',
      format: 'toml',
      detectPaths: [path.join(homeDir, '.codex')],
      configPath: path.join(homeDir, '.codex', 'config.toml'),
    },
    {
      id: 'cursor',
      name: 'Cursor',
      format: 'json',
      detectPaths: [path.join(homeDir, '.cursor')],
      configPath: path.join(homeDir, '.cursor', 'mcp.json'),
    },
    {
      id: 'antigravity',
      name: 'Antigravity',
      format: 'json',
      detectPaths: [path.join(homeDir, '.gemini', 'config'), path.join(homeDir, '.gemini', 'antigravity')],
      configPath: path.join(homeDir, '.gemini', 'config', 'mcp_config.json'),
    },
    {
      id: 'windsurf',
      name: 'Windsurf',
      format: 'json',
      detectPaths: [path.join(homeDir, '.codeium', 'windsurf')],
      configPath: path.join(homeDir, '.codeium', 'windsurf', 'mcp_config.json'),
    },
  ];
}

export function buildMcpEntry({ mcpScript, nodePath = process.execPath } = {}) {
  return {
    command: nodePath || 'node',
    args: [mcpScript],
  };
}

function isEquivalentNodeCommand(cmd, expectedCmd) {
  const actual = String(cmd || '').trim();
  const expected = String(expectedCmd || '').trim();
  if (!actual) return false;
  if (actual === expected) return true;
  const base = path.basename(actual).toLowerCase();
  const expectedBase = path.basename(expected).toLowerCase();
  return (base === 'node' || base === 'node.exe') && (expectedBase === 'node' || expectedBase === 'node.exe');
}

// ---- JSON MCP config helpers (Claude Code, Claude Desktop, Cursor, Antigravity, Windsurf) ----

export function inspectJsonMcpConfig(rawText, expectedEntry) {
  if (!String(rawText || '').trim()) return { configured: false, outdated: false };
  try {
    const parsed = JSON.parse(rawText);
    const entry = parsed?.mcpServers?.[MCP_SERVER_NAME];
    if (!entry || typeof entry !== 'object') return { configured: false, outdated: false };
    const sameBin = path.basename(String(entry.command || '')).toLowerCase() === 'wendaflow-mcp';
    const sameNodeScript =
      isEquivalentNodeCommand(entry.command, expectedEntry.command) &&
      Array.isArray(entry.args) &&
      entry.args.length === expectedEntry.args.length &&
      entry.args.every((arg, i) => arg === expectedEntry.args[i]);
    return { configured: true, outdated: !(sameBin || sameNodeScript) };
  } catch {
    return { configured: false, outdated: false, invalid: true };
  }
}

export function upsertJsonMcpConfig(rawText, serverEntry) {
  let parsed = {};
  const trimmed = String(rawText || '').trim();
  if (trimmed) {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw Object.assign(new Error('现有配置文件不是有效的 JSON，已取消写入以免覆盖。'), { status: 400 });
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw Object.assign(new Error('现有配置文件根节点不是 JSON 对象，已取消写入。'), { status: 400 });
    }
  }
  const existingServers =
    parsed.mcpServers && typeof parsed.mcpServers === 'object' && !Array.isArray(parsed.mcpServers)
      ? parsed.mcpServers
      : {};
  const next = {
    ...parsed,
    mcpServers: {
      ...existingServers,
      [MCP_SERVER_NAME]: {
        command: serverEntry.command,
        args: [...serverEntry.args],
      },
    },
  };
  return `${JSON.stringify(next, null, 2)}\n`;
}

export function removeJsonMcpConfig(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return '{}\n';
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw Object.assign(new Error('现有配置文件不是有效的 JSON，无法安全移除。'), { status: 400 });
  }
  if (!parsed?.mcpServers || !(MCP_SERVER_NAME in parsed.mcpServers)) return `${JSON.stringify(parsed, null, 2)}\n`;
  const nextServers = { ...parsed.mcpServers };
  delete nextServers[MCP_SERVER_NAME];
  const next = { ...parsed, mcpServers: nextServers };
  return `${JSON.stringify(next, null, 2)}\n`;
}

// ---- TOML MCP config helpers (Codex ~/.codex/config.toml) ----

function tomlString(value) {
  return JSON.stringify(String(value ?? ''));
}

function findTomlSectionRange(lines, header) {
  const start = lines.findIndex((line) => line.trim() === header);
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\s*\[[^\]]+\]\s*(#.*)?$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return { start, end };
}

export function inspectTomlMcpConfig(rawText, expectedEntry) {
  const lines = String(rawText || '').split(/\r?\n/);
  const range = findTomlSectionRange(lines, `[mcp_servers.${MCP_SERVER_NAME}]`);
  if (!range) return { configured: false, outdated: false };
  const body = lines.slice(range.start + 1, range.end).join('\n');
  const cmdMatch = /^\s*command\s*=\s*"([^"]*)"/m.exec(body);
  const cmd = cmdMatch?.[1] || '';
  const sameBin = path.basename(cmd).toLowerCase() === 'wendaflow-mcp';
  const hasCommand = isEquivalentNodeCommand(cmd, expectedEntry.command);
  const hasArg = expectedEntry.args.every((arg) => body.includes(tomlString(arg)));
  return { configured: true, outdated: !(sameBin || (hasCommand && hasArg)) };
}

export function upsertTomlMcpConfig(rawText, serverEntry) {
  const block = [
    `[mcp_servers.${MCP_SERVER_NAME}]`,
    `command = ${tomlString(serverEntry.command)}`,
    `args = [${serverEntry.args.map(tomlString).join(', ')}]`,
  ];
  const raw = String(rawText || '');
  if (!raw.trim()) return `${block.join('\n')}\n`;
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const range = findTomlSectionRange(lines, `[mcp_servers.${MCP_SERVER_NAME}]`);
  if (range) {
    const trailingBlank = range.end < lines.length && lines[range.end - 1]?.trim() === '' ? [''] : [];
    const next = [...lines.slice(0, range.start), ...block, ...trailingBlank, ...lines.slice(range.end)];
    return `${next.join('\n').replace(/\n+$/, '')}\n`;
  }
  const clean = raw.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  return `${clean}\n\n${block.join('\n')}\n`;
}

export function removeTomlMcpConfig(rawText) {
  const raw = String(rawText || '');
  if (!raw.trim()) return '';
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const range = findTomlSectionRange(lines, `[mcp_servers.${MCP_SERVER_NAME}]`);
  if (!range) return raw;
  const before = lines.slice(0, range.start);
  while (before.length && before.at(-1).trim() === '') before.pop();
  const after = lines.slice(range.end);
  while (after.length && after[0].trim() === '') after.shift();
  const joined = before.length && after.length ? [...before, '', ...after] : [...before, ...after];
  return joined.length ? `${joined.join('\n').replace(/\n+$/, '')}\n` : '';
}

// ---- Filesystem detection & safe write with backup ----

async function readTextIfExists(filePath) {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

export async function detectMcpClients({ homeDir = os.homedir(), platform = process.platform, env = process.env, mcpScript, nodePath = process.execPath } = {}) {
  const entry = buildMcpEntry({ mcpScript, nodePath });
  const specs = mcpClientSpecs({ homeDir, platform, env });
  const results = [];
  for (const spec of specs) {
    const detectedList = await Promise.all(spec.detectPaths.map(exists));
    const installed = detectedList.some(Boolean);
    const raw = await readTextIfExists(spec.configPath);
    const state =
      raw == null
        ? { configured: false, outdated: false }
        : spec.format === 'toml'
          ? inspectTomlMcpConfig(raw, entry)
          : inspectJsonMcpConfig(raw, entry);
    results.push({
      id: spec.id,
      name: spec.name,
      format: spec.format,
      configPath: spec.configPath,
      installed,
      configured: state.configured,
      outdated: Boolean(state.outdated),
      invalid: Boolean(state.invalid),
    });
  }
  return results;
}

async function writeConfigSafely(configPath, nextContent) {
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  let originalMode = null;
  let backupPath = null;
  try {
    const st = await fs.stat(configPath);
    originalMode = st.mode & 0o777;
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    backupPath = `${configPath}.bak-${stamp}`;
    await fs.copyFile(configPath, backupPath);
    if (originalMode != null) await fs.chmod(backupPath, originalMode).catch(() => {});
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  const tmpPath = `${configPath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmpPath, nextContent, { encoding: 'utf8', ...(originalMode != null ? { mode: originalMode } : {}) });
  await fs.rename(tmpPath, configPath);
  if (originalMode != null) await fs.chmod(configPath, originalMode).catch(() => {});
  return { backupPath };
}

export async function installMcpClient(clientId, opts = {}) {
  const specs = mcpClientSpecs(opts);
  const spec = specs.find((item) => item.id === clientId);
  if (!spec) throw Object.assign(new Error(`未知客户端：${clientId}`), { status: 400 });
  const entry = buildMcpEntry(opts);
  const current = (await readTextIfExists(spec.configPath)) || '';
  const next = spec.format === 'toml' ? upsertTomlMcpConfig(current, entry) : upsertJsonMcpConfig(current, entry);
  const { backupPath } = await writeConfigSafely(spec.configPath, next);
  return { ok: true, clientId, configPath: spec.configPath, backupPath };
}

export async function uninstallMcpClient(clientId, opts = {}) {
  const specs = mcpClientSpecs(opts);
  const spec = specs.find((item) => item.id === clientId);
  if (!spec) throw Object.assign(new Error(`未知客户端：${clientId}`), { status: 400 });
  const current = await readTextIfExists(spec.configPath);
  if (current == null) return { ok: true, clientId, configPath: spec.configPath, backupPath: null };
  const next = spec.format === 'toml' ? removeTomlMcpConfig(current) : removeJsonMcpConfig(current);
  const { backupPath } = await writeConfigSafely(spec.configPath, next);
  return { ok: true, clientId, configPath: spec.configPath, backupPath };
}

// ---- Routes mounted by server.mjs under the 'ai-control' plugin gate ----

export function createAiControlRoutes({
  agentApi,
  rootDir,
  host = '127.0.0.1',
  port = 4318,
  nodePath = process.execPath,
  homeDir = os.homedir(),
  platform = process.platform,
  env = process.env,
  getExternalAllowed = () => true,
  setExternalAllowed = () => {},
} = {}) {
  const mcpScript = path.join(rootDir, 'scripts', 'wendaflow-mcp.mjs');
  const cliScript = path.join(rootDir, 'scripts', 'wendaflow.mjs');
  const entry = buildMcpEntry({ mcpScript, nodePath });
  const mcpJson = JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: entry } }, null, 2);
  const claudeAddCmd = `claude mcp add ${MCP_SERVER_NAME} -- ${JSON.stringify(entry.command)} ${JSON.stringify(mcpScript)}`;
  const cliExample = `${JSON.stringify(entry.command)} ${JSON.stringify(cliScript)} status`;

  async function buildStatus() {
    const clients = await detectMcpClients({ homeDir, platform, env, mcpScript, nodePath });
    let liveTabs = 0;
    let activeCanvasName = '';
    if (agentApi) {
      try {
        const s = await agentApi.service.status();
        liveTabs = Number(s?.browsers || 0);
        activeCanvasName = s?.activeCanvasName || '';
      } catch {
        /* best effort */
      }
    }
    return {
      ok: true,
      agentApiRunning: Boolean(agentApi),
      externalAllowed: Boolean(getExternalAllowed()),
      apiUrl: `http://${host}:${port}/agent-api/v1`,
      discoveryFile: agentApi?.discovery || '',
      liveTabs,
      activeCanvasName,
      nodePath: entry.command,
      mcpScript,
      cliScript,
      mcpJson,
      claudeAddCmd,
      cliExample,
      clients,
    };
  }

  return {
    '/ai-control/status': async () => buildStatus(),
    '/ai-control/access': async (body) => {
      setExternalAllowed(body?.allowExternal !== false);
      return buildStatus();
    },
    '/ai-control/install': async (body) => {
      const result = await installMcpClient(String(body?.clientId || ''), { homeDir, platform, env, mcpScript, nodePath });
      return { ...result, status: await buildStatus() };
    },
    '/ai-control/uninstall': async (body) => {
      const result = await uninstallMcpClient(String(body?.clientId || ''), { homeDir, platform, env, mcpScript, nodePath });
      return { ...result, status: await buildStatus() };
    },
    '/ai-control/test': async () => {
      if (!agentApi) throw Object.assign(new Error('本机 Agent API 未运行（可能以公开网页模式启动或设置了 WENDAFLOW_AGENT_API=0）'), { status: 503 });
      if (!getExternalAllowed()) throw Object.assign(new Error('外部 AI 操控已暂停，请先打开「允许外部 AI 操控」开关'), { status: 403 });
      const [status, list, hasDiscovery] = await Promise.all([
        agentApi.service.status(),
        agentApi.service.listCanvases(),
        exists(agentApi.discovery),
      ]);
      return {
        ok: true,
        apiUrl: `http://${host}:${port}/agent-api/v1`,
        discoveryReady: hasDiscovery,
        live: Number(status?.browsers || 0) > 0,
        liveTabs: Number(status?.browsers || 0),
        activeCanvas: status?.activeCanvasId ? { id: status.activeCanvasId, name: status.activeCanvasName || '' } : null,
        canvasCount: Array.isArray(list?.canvases) ? list.canvases.length : 0,
      };
    },
  };
}
