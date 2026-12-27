import {cloudApi} from './cloud/http.mjs';
import {cloudRelay, isLocalOrigin} from './cloud/relay.mjs';
import { desktopRequestAllowed } from './src/desktop-guard.mjs';
import { desktopBrowser } from './src/desktop-browser.mjs';
import {validatePublicEndpoint,publicRequestAllowed} from './deployment/public-policy.mjs';
import { matchesRule, suggestRule, sameRule } from './src/agents/allow-rules.mjs';
import { expandMentions, listWorkspaceFiles } from './src/agents/mentions.mjs';
import { listPiSessions, readPiSession, piUsage, findPiSessionFile, piModelCatalog, summarizePiTree } from './src/agents/pi-sessions.mjs';
import { approvalPreview, diffStat } from './src/agents/approval-preview.mjs';
import { probeModelConnection } from './src/agents/model-probe.mjs';
import { comfyRoutes } from './src/plugins/comfyui/comfy-proxy.mjs';
import { createAiControlRoutes } from './src/plugins/ai-control/mcp-setup.mjs';
import { vaultRoutes } from './src/plugins/vault-bridge/vault-server.mjs';
import { withToolDirs, antigravityAppInstalled } from './src/agents/tool-path.mjs';
import { createPluginGate } from './src/plugins/server-gate.mjs';
import { takeSnapshot, diffSnapshot, fileDiff, rollbackFiles, removeSnapshot, copyWorkspace, applyChanges } from './src/agents/snapshot.mjs';
import http from 'node:http';
import {canvasStorage} from './canvas-storage.mjs';
import { createAgentApi, agentApiEnabled, ConflictError } from './src/agent-api/index.mjs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { piProvidersFromProfiles, fallbackPiModel } from './src/agents/pi-models.mjs';
import { createPiLogin } from './src/agents/pi-login.mjs';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, writeFile, readFile, readdir, mkdir, unlink, rm, stat, copyFile, realpath } from 'node:fs/promises';

const PUBLIC_WEB = process.env.WENDAFLOW_PUBLIC === '1';
// Set by the desktop app (desktop/), which starts this file with its own Node.js.
const DESKTOP = process.env.WENDAFLOW_DESKTOP === '1';
if (DESKTOP && process.platform !== 'win32') process.env.PATH = withToolDirs(process.env.PATH, os.homedir());
const HOST = '127.0.0.1';
const PORT = Number(process.env.WONDERFUL_PORT || 4318);
const APP_ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_ROOT = process.env.WONDERFUL_DATA_DIR || process.cwd();
const CANVAS_DIR = path.join(DATA_ROOT, 'data', 'canvases');
const canvasFiles = canvasStorage(DATA_ROOT);
// Where an action runs when its card names no folder. Kept on the server, so it holds in every browser.
const AGENT_CONFIG_FILE = path.join(DATA_ROOT, 'agents-config.json');
let defaultWorkspace = '';
let externalAiControlAllowed = true;
// "Always allow" rules per working folder; the file also holds the default folder.
const allowRules = new Map();
try {
  const stored = JSON.parse(await readFile(AGENT_CONFIG_FILE, 'utf8'));
  defaultWorkspace = String(stored.defaultWorkspace || '');
  if (typeof stored.externalAiControlAllowed === 'boolean') externalAiControlAllowed = stored.externalAiControlAllowed;
  for (const [folder, rules] of Object.entries(stored.allowRules || {})) if (Array.isArray(rules) && rules.length) allowRules.set(folder, rules);
} catch {}
const saveAgentConfig = () => writeFile(AGENT_CONFIG_FILE, `${JSON.stringify({ defaultWorkspace, externalAiControlAllowed, allowRules: Object.fromEntries(allowRules) }, null, 2)}\n`, 'utf8');
// External agents (MCP, CLI) edit canvases through this; off on public deployments.
const agentApi = agentApiEnabled({ publicWeb: PUBLIC_WEB })
  ? createAgentApi({ canvasDir: CANVAS_DIR, save: (payload) => canvasFiles.save(payload), isExternalAllowed: () => externalAiControlAllowed })
  : null;
const aiControlRoutes = createAiControlRoutes({
  agentApi,
  rootDir: APP_ROOT,
  host: HOST,
  port: PORT,
  getExternalAllowed: () => externalAiControlAllowed,
  setExternalAllowed: (allowed) => {
    externalAiControlAllowed = allowed !== false;
    void saveAgentConfig().catch(() => {});
  },
});
const plugins = createPluginGate({ comfyui: comfyRoutes, 'ai-control': aiControlRoutes, 'vault-bridge': vaultRoutes });
const DSH_BIN = process.env.DSH_CLI || path.join(os.homedir(), 'Documents', 'Codex', '2026-08-21', 'new-chat', 'work', 'deepseek-harness', 'apps', 'cli', 'lib', 'bin.js');
const agentJobs = new Map();
// The desktop app loads its UI from file://, while the browser build uses Vite.
// This server is loopback-only, so either local client may access it safely.
const allowedHeaders = PUBLIC_WEB ? {} : { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };

function reply(res, status, body) {
  res.writeHead(status, { ...allowedHeaders, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function firstExistingPath(candidates) {
  for (const candidate of candidates.filter(Boolean)) {
    try { if ((await stat(candidate)).isFile()) return candidate; } catch {}
  }
  return null;
}

async function findCommand(names) {
  if (process.platform !== 'win32') {
    for (const name of names) {
      const found = await new Promise((resolve) => {
        const child = spawn('which', [name], { shell: false }); let output = '';
        child.stdout.on('data', (chunk) => { output += chunk; });
        child.on('error', () => resolve(null));
        child.on('close', (code) => resolve(code === 0 ? output.trim().split(/\r?\n/)[0] || null : null));
      });
      if (found) return found;
    }
    return null;
  }
  for (const name of names) {
    const found = await new Promise((resolve) => {
      const child = spawn('where.exe', [name], { windowsHide: true, shell: false });
      let output = '';
      child.stdout.on('data', (chunk) => { output += chunk; });
      child.on('error', () => resolve(null));
      child.on('close', (code) => resolve(code === 0 ? output.split(/\r?\n/).find(Boolean)?.trim() || null : null));
    });
    if (found) return found;
  }
  return null;
}

// Opens a terminal window on this computer running `program`. Returns the terminal's name, or '' if none was found.
async function openTerminalWith(program) {
  const detach = (cmd, args) => { const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false }); child.on('error', () => {}); child.unref(); };
  if (process.platform === 'win32') { detach('cmd.exe', ['/c', 'start', '"Pi"', 'cmd', '/k', program]); return 'cmd'; }
  if (process.platform === 'darwin') {
    const script = `tell application "Terminal" to do script ${JSON.stringify(`'${program.replace(/'/g, `'\\''`)}'`)}\ntell application "Terminal" to activate`;
    detach('osascript', ['-e', script]); return 'Terminal';
  }
  const candidates = [process.env.TERMINAL, 'x-terminal-emulator', 'kitty', 'alacritty', 'foot', 'wezterm', 'ghostty', 'gnome-terminal', 'konsole', 'xfce4-terminal', 'xterm'].filter(Boolean);
  for (const name of candidates) {
    const found = await findCommand([name]);
    if (!found) continue;
    const base = path.basename(found);
    const args = base === 'gnome-terminal' ? ['--', program] : base === 'wezterm' ? ['start', '--', program] : base === 'konsole' || base === 'xfce4-terminal' || base === 'xterm' || base === 'x-terminal-emulator' || base === 'alacritty' || base === 'ghostty' ? ['-e', program] : [program];
    detach(found, args); return base;
  }
  return '';
}

function openWithSystemApplication(target, { reveal = false } = {}) {
  if (process.platform === 'win32') {
    spawn('explorer.exe', [target], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    return;
  }
  if (process.platform === 'darwin') {
    spawn('open', reveal ? ['-R', target] : [target], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  spawn('xdg-open', [target], { detached: true, stdio: 'ignore' }).unref();
}

async function resolveHarnessBin() {
  // A global npm install (`npm i -g @deepseek-ai/dsh`) puts a `dsh` launcher on PATH
  // that points at lib/bin.js; resolve it so the file can be run with node directly.
  let onPath = null;
  try { const launcher = await findCommand(['dsh']); onPath = launcher && await realpath(launcher); } catch {}
  const roots = [process.env.DSH_CLI, DSH_BIN, onPath,
    path.join(os.homedir(), '.npm-global', 'lib', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'),
    '/usr/lib/node_modules/@deepseek-ai/dsh/lib/bin.js', '/usr/local/lib/node_modules/@deepseek-ai/dsh/lib/bin.js',
    path.join(os.homedir(), 'Documents', 'deepseek-harness', 'apps', 'cli', 'lib', 'bin.js'),
    path.join(process.cwd(), 'node_modules', 'deepseek-harness', 'apps', 'cli', 'lib', 'bin.js')];
  const found = await firstExistingPath(roots);
  if (!found) throw new Error('找不到 DeepSeek Harness CLI。请在行动配置中确认已安装，或设置 DSH_CLI 到 bin.js 的完整路径。');
  return found;
}

function validateEndpoint(value) {
  if(PUBLIC_WEB)return validatePublicEndpoint(value);
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('仅允许 HTTP(S) 模型接口');
  if (url.protocol === 'http:' && !['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error('非本机接口必须使用 HTTPS');
  return url;
}

function eventText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(eventText).filter(Boolean).join('\n');
  if (typeof value === 'object') {
    const picked = value.text || value.summary || value.content || value.output || value.aggregated_output || value.command || value.cmd || value.path || value.file || '';
    return typeof picked === 'string' ? picked : eventText(picked);
  }
  return String(value);
}

// One-line description of a Claude tool call: the command or target it was given.
function toolUseText(block) {
  const input = block?.input || {};
  return eventText(input.command || input.file_path || input.path || input.pattern || input.url || input.query) || block?.name || '工具调用';
}

function emitAgentTerminalEvents(text, hooks = {}) {
  for (const line of String(text || '').split(/\r?\n/).filter(Boolean)) {
    try {
      const event = JSON.parse(line);
      // Silently drop noisy telemetry / rate-limit / lifecycle housekeeping frames.
      if (event.type === 'rate_limit_event') continue;
      // Antigravity (`agy --output-format stream-json`) NDJSON frames.
      if (event.event === 'init') {
        hooks.onEvent?.('status', 'Antigravity 已就绪');
        continue;
      }
      if (event.event === 'step_update' && event.step_update) {
        const step = event.step_update;
        const st = String(step.step_type || '');
        if (st === 'user_input') continue;
        if (st === 'agent_response') {
          if (step.text_delta) hooks.onEvent?.('message', String(step.text_delta));
        } else if (/think|reason/i.test(st)) {
          const t = eventText(step.text_delta || step.thinking || step);
          if (t) hooks.onEvent?.('thinking', t);
        } else if (/write|edit|replace|file|view_file|read/i.test(st)) {
          const isRead = /view|read/i.test(st);
          const target = eventText(step.path || step.file_path || step.text_delta || st);
          hooks.onEvent?.('file', target, { tool: isRead ? 'read' : /write/i.test(st) ? 'write' : 'edit', target, state: step.state === 'ERROR' ? 'error' : step.state === 'DONE' ? 'done' : 'running' });
        } else if (/grep|find|search|list_dir/i.test(st)) {
          const target = eventText(step.query || step.pattern || step.path || step.text_delta || st);
          hooks.onEvent?.('command', target, { tool: /list_dir/i.test(st) ? 'ls' : /find/i.test(st) ? 'find' : 'grep', target, state: step.state === 'ERROR' ? 'error' : step.state === 'DONE' ? 'done' : 'running' });
        } else {
          const target = eventText(step.command || step.tool || step.text_delta || st);
          hooks.onEvent?.('command', target, { tool: 'bash', target, state: step.state === 'ERROR' ? 'error' : step.state === 'DONE' ? 'done' : 'running' });
        }
        continue;
      }
      if (event.event === 'result' && event.result) {
        if (event.result.response) hooks.onEvent?.('message', String(event.result.response));
        continue;
      }
      if (event.type === 'error') {
        const msg = eventText(event.message || event.error || event);
        if (msg) hooks.onEvent?.('status', msg);
        continue;
      }
      const item = event.item || event;
      const type = item.type || event.type || '';
      if (type === 'reasoning' || type === 'reasoning_summary' || type === 'thinking') {
        hooks.onEvent?.('thinking', eventText(item) || '正在分析下一步');
      } else if (type === 'command_execution' || type === 'command') {
        const command = eventText(item.command || item.cmd || item.text) || '运行命令';
        const output = eventText(item.aggregated_output || item.output);
        const state = item.status === 'failed' || (typeof item.exit_code === 'number' && item.exit_code !== 0) ? 'error' : event.type === 'item.started' ? 'running' : 'done';
        hooks.onEvent?.('command', output ? `${command}\n${output}` : command, { tool: 'bash', target: command, state, result: output || '' });
      } else if (type === 'file_change' || type === 'file_update') {
        const target = eventText(item.path || item.file || item.changes || item.text) || '修改文件';
        hooks.onEvent?.('file', target, { tool: 'edit', target, state: 'done' });
      } else if (type === 'agent_message') {
        hooks.onEvent?.('message', eventText(item) || eventText(event.text) || '正在生成说明');
      } else if (event.type === 'system') {
        const label = event.subtype === 'init' ? '执行代理已就绪' : event.subtype === 'status' ? '执行代理状态已更新' : eventText(event) || '执行代理系统事件';
        hooks.onEvent?.('status', label);
      } else if (event.type === 'tool_call') {
        const toolName = event.tool_call ? Object.keys(event.tool_call)[0] : event.name || 'tool';
        const payload = event.tool_call?.[toolName]?.args || event.tool_call?.[toolName] || event.args || event;
        const lower = String(toolName).toLowerCase();
        const mapped = /read|view/.test(lower) ? 'read' : /write/.test(lower) ? 'write' : /edit|patch|replace/.test(lower) ? 'edit' : /grep|search/.test(lower) ? 'grep' : /find|glob/.test(lower) ? 'find' : /ls|list/.test(lower) ? 'ls' : 'bash';
        const target = eventText(payload) || toolName;
        hooks.onEvent?.(mapped === 'bash' ? 'command' : 'file', target, { tool: mapped, target, state: 'done' });
      } else if (event.type === 'assistant' && Array.isArray(event.message?.content)) {
        for (const block of event.message.content) {
          if (block?.type === 'thinking' && (block.thinking || block.text)) {
            hooks.onEvent?.('thinking', String(block.thinking || block.text));
          } else if (block?.type === 'tool_use') {
            const name = String(block.name || '').toLowerCase();
            const mapped = name === 'read' ? 'read' : name === 'edit' || name === 'multiedit' ? 'edit' : name === 'write' ? 'write' : name === 'grep' || name === 'websearch' ? 'grep' : name === 'glob' ? 'find' : name === 'ls' ? 'ls' : 'bash';
            const target = toolUseText(block);
            hooks.onEvent?.(mapped === 'bash' ? 'command' : 'file', target, { tool: mapped, target, state: 'done' });
          } else {
            const text = eventText(block);
            if (text) hooks.onEvent?.('message', text);
          }
        }
      } else if (event.type === 'stream_event') {
        const deltaType = event.event?.delta?.type;
        if (deltaType === 'thinking_delta' && event.event?.delta?.thinking) {
          hooks.onEvent?.('thinking', String(event.event.delta.thinking));
        } else {
          const delta = event.event?.delta?.text || event.delta?.text || '';
          if (delta) hooks.onEvent?.('message', delta);
        }
      } else if (event.type === 'tool_use' || event.type === 'tool_result') {
        const target = eventText(event.tool_input || event.input || event.content || event);
        hooks.onEvent?.('command', target, { tool: 'bash', target, state: 'done' });
      } else if (type === 'thread.started' || type === 'turn.started' || type === 'turn.completed' || type === 'item.started' || type === 'item.completed') {
        const detail = eventText(item);
        if (detail) hooks.onEvent?.('status', detail);
      } else if (event.type === 'result') {
        // Final summary frame handled on close.
        continue;
      } else {
        hooks.onEvent?.('terminal', line);
      }
    } catch { hooks.onEvent?.('terminal', line); }
  }
}

function createAgentEventDecoder(hooks = {}) {
  let pending = '';
  return {
    push(chunk) {
      pending += String(chunk || '');
      const lines = pending.split(/\r?\n/);
      pending = lines.pop() || '';
      if (lines.length) emitAgentTerminalEvents(lines.join('\n'), hooks);
    },
    flush() {
      if (pending.trim()) emitAgentTerminalEvents(pending, hooks);
      pending = '';
    },
  };
}

// DeepSeek Harness runs through its one-shot `headless` profile. API-key routes
// read DEEPSEEK_API_KEY from the launch environment, `<workspace>/.env` or
// `~/.dsh/.env`; Wendaflow never handles the key itself.
function harnessFailureMessage(text) {
  if (/MISSING_CREDENTIAL|no API key/i.test(text)) return '未找到 DeepSeek API 密钥。请在 ~/.dsh/.env 中写入一行 DEEPSEEK_API_KEY=你的密钥（或在启动后端的环境里设置它），然后重试。';
  return String(text || '').replace(/^dsh:\s*/, '').trim() || 'DeepSeek Harness 执行失败';
}

function harnessToolInput(input) {
  if (input && typeof input === 'object') {
    const direct = input.command || input.cmd || input.file_path || input.path || input.pattern || input.url || input.query;
    return direct ? String(direct) : (Object.keys(input).length ? JSON.stringify(input) : '');
  }
  return input ? String(input) : '';
}

async function runHarnessHeadless(prompt, images = [], files = [], workspace = process.cwd(), hooks = {}, options = {}) {
  const resolvedWorkspace = path.resolve(workspace || process.cwd());
  if (!(await stat(resolvedWorkspace)).isDirectory()) throw new Error('行动工作目录不是有效文件夹');
  const harnessBin = await resolveHarnessBin();
  const attachmentSet = await materializeAttachments([...images, ...files], resolvedWorkspace);
  const attachmentNotice = attachmentSet.paths.length
    ? `\n\nWendaflow 已将附件保存到以下路径。请实际打开并读取它们：\n${attachmentSet.paths.map((item) => `- ${item.name}: ${item.path}`).join('\n')}`
    : '';
  // Reasoning level is a model setting, so it travels as a temporary profile overlay.
  const effort = options.thinking === false || options.reasoning === 'none' ? 'off' : ['low', 'max'].includes(options.reasoning) ? options.reasoning : 'high';
  const patchDir = await mkdtemp(path.join(os.tmpdir(), 'wendaflow-dsh-'));
  const patchFile = path.join(patchDir, 'model.yml');
  await writeFile(patchFile, `- id: agent-default-model\n  config:\n    provider: deepseek-official\n    model: deepseek-flash\n    reasoningEffort: ${effort}\n`);
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [harnessBin, '--profile', 'headless', '--patch', patchFile, '--json', '-'], { cwd: resolvedWorkspace, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1' } });
      hooks.onChild?.(child);
      let buffer = '', stderr = '', sessionId = '', finalText = '', failure = '';
      const timer = setTimeout(() => { failure ||= 'DeepSeek Harness 任务超时（15 分钟）'; child.kill('SIGTERM'); }, 15 * 60_000);
      const handle = (line) => {
        let event;
        try { event = JSON.parse(line); } catch { if (line.trim()) hooks.onEvent?.('terminal', line); return; }
        if (event.type === 'session') sessionId = event.sessionId || sessionId;
        else if (event.type === 'thinking') { if (event.text) hooks.onEvent?.('thinking', event.text); }
        else if (event.type === 'text') { if (event.text) hooks.onEvent?.('message', event.text); }
        else if (event.type === 'tool_call') { const input = harnessToolInput(event.input); hooks.onEvent?.('command', `${event.tool || '工具'}${input ? `\n${input}` : ''}`); }
        else if (event.type === 'tool_result') hooks.onEvent?.('command', event.result ? `${event.status === 'error' ? '失败：' : ''}${event.result}` : '工具已返回结果');
        else if (event.type === 'final') finalText = event.text || '';
        else if (event.type === 'error') failure ||= event.error?.message || event.message || 'DeepSeek Harness 出错';
        else if (event.type === 'status' && event.phase === 'turn_end' && event.reason?.kind === 'error') failure ||= event.reason.error?.message || '任务失败';
      };
      child.stdout.on('data', (chunk) => { buffer += chunk; const lines = buffer.split(/\r?\n/); buffer = lines.pop() || ''; lines.forEach(handle); });
      child.stderr.on('data', (chunk) => { const text = chunk.toString(); hooks.onEvent?.('stderr', text); stderr = (stderr + text).slice(-2000); });
      child.on('error', (error) => { clearTimeout(timer); reject(new Error(`DeepSeek Harness 无法启动：${error.message}`)); });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (buffer.trim()) handle(buffer);
        if (code === 0 && !failure) resolve({ output: finalText || 'DeepSeek Harness 已完成任务。', terminal: `DeepSeek Harness session: ${sessionId}` });
        else reject(new Error(harnessFailureMessage(failure || stderr || `退出码 ${code}`)));
      });
      child.stdin.end(`${prompt}${attachmentNotice}`);
    });
  } finally {
    await rm(patchDir, { recursive: true, force: true }).catch(() => {});
    if (attachmentSet.tempDir) await rm(attachmentSet.tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

// A configured command is either a bare name looked up on PATH or an absolute path.
// Pi ships with Wendaflow as a pinned npm dependency, so action cards work without a separate
// install and always run the version the approval extension was tested against. A command the
// user configured still wins; a Pi on PATH is only the fallback when the bundled one is missing.
// On Windows npm only leaves a pi.cmd shim, which cannot be spawned without a shell; there the bundled Pi
// runs as its script under this same Node instead (process.execPath + cli.js).
const BUNDLED_PI_CLI = fileURLToPath(new URL('./node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js', import.meta.url));
async function bundledCommand(name) {
  if (name !== 'pi') return null;
  if (process.platform === 'win32') { try { return (await stat(BUNDLED_PI_CLI)).isFile() ? process.execPath : null; } catch { return null; } }
  try { return (await stat(BUNDLED_PI)).isFile() ? BUNDLED_PI : null; } catch { return null; }
}
// The desktop app may run on a private Node.js that is not on PATH, so pi's `env node` shebang cannot be
// relied on: a small launcher in the data folder names the exact Node.js instead.
const BUNDLED_PI = DESKTOP ? path.join(DATA_ROOT, 'bin', 'pi') : fileURLToPath(new URL('./node_modules/.bin/pi', import.meta.url));
if (DESKTOP && process.platform !== 'win32') {
  const quote = (value) => `'${value.replace(/'/g, `'\\''`)}'`;
  await mkdir(path.dirname(BUNDLED_PI), { recursive: true });
  await writeFile(BUNDLED_PI, `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(BUNDLED_PI_CLI)} "$@"\n`, { mode: 0o755 });
}
const runsBundledScript = (command) => process.platform === 'win32' && command === process.execPath;

async function resolveAgentCommand(configured, fallbackName) {
  const wanted = String(configured || '').trim();
  if (!wanted) return (await bundledCommand(fallbackName)) || findCommand([fallbackName]);
  if (wanted.includes('\0') || wanted.length > 500) throw new Error('可执行文件路径无效');
  if (wanted.includes('/') || wanted.includes('\\')) {
    if (!path.isAbsolute(wanted)) throw new Error('请填写完整路径（以 / 开头），或只写命令名');
    try { if (!(await stat(wanted)).isFile()) throw new Error(); } catch { throw new Error(`找不到可执行文件：${wanted}`); }
    return wanted;
  }
  const found = await findCommand([wanted]);
  if (!found) throw new Error(`在 PATH 中找不到命令：${wanted}`);
  return found;
}

function piMessageText(blocks, type = 'text') {
  return (Array.isArray(blocks) ? blocks : []).filter((block) => block?.type === type).map((block) => block.text || block.thinking || '').filter(Boolean).join('\n');
}

function piToolArgs(args) {
  if (!args || typeof args !== 'object') return args ? String(args) : '';
  const direct = args.command || args.cmd || args.path || args.file_path || args.pattern || args.url || args.query;
  return direct ? String(direct) : (Object.keys(args).length ? JSON.stringify(args) : '');
}

const PI_APPROVAL_EXTENSION = fileURLToPath(new URL('./src/agents/pi-approval.mjs', import.meta.url));
const PI_MODELS_EXTENSION = fileURLToPath(new URL('./src/agents/pi-models.mjs', import.meta.url));

// The model connections from Wendaflow's Settings, pushed by the browser (they live in its storage).
// Every Pi process gets them as providers, so a new user's first action card runs on the keys they
// already entered. Kept in memory only; the browser sends them again after a restart.
let wendaflowPiProviders = [], wendaflowPiPreferred = '';
let piCatalogCache = { at: 0, models: [] };
async function cachedPiCatalog() {
  if (Date.now() - piCatalogCache.at > 5 * 60_000) piCatalogCache = { at: Date.now(), models: await piModelCatalog() };
  return piCatalogCache.models;
}
async function setWendaflowPiProfiles(profiles, preferred = '') {
  const next = piProvidersFromProfiles(profiles, await cachedPiCatalog());
  if (JSON.stringify(next) !== JSON.stringify(wendaflowPiProviders)) clearPiCaches();
  wendaflowPiProviders = next;
  wendaflowPiPreferred = String(preferred || '');
  return wendaflowPiProviders.map(({ apiKey, ...shown }) => shown);
}

// Whether the user has set Pi up themselves (a login, a key, a default model, or custom endpoints).
// Only when they have not does Wendaflow pick the model for a card that names none.
async function piHasOwnSetup() {
  const dir = process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), '.pi', 'agent');
  try { const auth = JSON.parse(await readFile(path.join(dir, 'auth.json'), 'utf8')); if (auth && Object.keys(auth).length) return true; } catch {}
  try { const settings = JSON.parse(await readFile(path.join(dir, 'settings.json'), 'utf8')); if (settings?.defaultProvider || settings?.defaultModel) return true; } catch {}
  try { await stat(path.join(dir, 'models.json')); return true; } catch {}
  return false;
}

// Arguments and environment shared by every Pi launch.
function piLaunch(args, command = '') {
  return {
    args: [...(runsBundledScript(command) ? [BUNDLED_PI_CLI] : []), ...(wendaflowPiProviders.length ? ['-e', PI_MODELS_EXTENSION] : []), ...args],
    env: { ...process.env, NO_COLOR: '1', WENDAFLOW_PI_PROVIDERS: JSON.stringify(wendaflowPiProviders) },
  };
}

function piToolSummary(args) {
  const text = piToolArgs(args);
  return text.length > 4000 ? `${text.slice(0, 4000)}…` : text;
}

// Pi (https://github.com/earendil-works/pi) runs as a `pi --mode rpc` process for the length of one
// card: it streams text, thinking and tool output while it works, takes steering messages and
// approvals back on stdin, and exits once the run has settled.
async function runPiAgent(prompt, images = [], files = [], workspace = process.cwd(), hooks = {}, options = {}) {
  const resolvedWorkspace = path.resolve(workspace || process.cwd());
  if (!(await stat(resolvedWorkspace)).isDirectory()) throw new Error('行动工作目录不是有效文件夹');
  const command = await resolveAgentCommand(options.command, 'pi');
  if (!command) throw new Error('找不到 Pi。请先安装 Pi，或在 设置 → 执行器 里填写它的路径。');
  const attachmentSet = await materializeAttachments([...images, ...files], resolvedWorkspace);
  const attachmentNotice = attachmentSet.paths.length
    ? `\n\nWendaflow 已将附件保存到以下路径。请实际打开并读取它们：\n${attachmentSet.paths.map((item) => `- ${item.name}: ${item.path}`).join('\n')}`
    : '';
  const thinking = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(options.thinking) ? options.thinking : '';
  const clean = (value) => String(value || '').trim();
  const extra = clean(options.extraArgs).split(/\s+/).filter(Boolean);
  let provider = piToken(options.provider), modelId = piToken(options.model);
  const parentSession = piToken(options.parentSession);
  if (!provider && !modelId && !(await piHasOwnSetup())) {
    const fallback = fallbackPiModel(wendaflowPiProviders, wendaflowPiPreferred);
    if (!fallback) throw new Error('Pi 还没有可用的模型。点输入框里的“登录 Pi”登录订阅账号，或在 设置 → 模型连接 里填好一个模型和密钥。');
    provider = fallback.provider; modelId = fallback.model;
  }
  // Every run gets a session id of its own, so a card can later be forked from the one it ended with.
  // "!command" in the composer runs the command directly through Pi (like Pi's own "!"). Pi only writes a
  // session file once a prompt has run, so such a run keeps no session to continue from; the next card gets
  // its output as ordinary context instead.
  const bashCommand = typeof options.bashCommand === 'string' ? options.bashCommand.trim().slice(0, 4000) : '';
  const forkEntryId = typeof options.forkEntryId === 'string' && /^[\w-]{1,200}$/.test(options.forkEntryId) ? options.forkEntryId : '';
  let sessionId = options.saveSession === false || bashCommand ? '' : randomUUID();
  // Forking at a message: Pi names the new session itself, so its id is read back with get_state.
  const forkAtEntry = !!(forkEntryId && parentSession && sessionId);
  // A parent session is opened by its file, so continuing works even when it ran in an isolated copy.
  const parentRef = parentSession ? (await findPiSessionFile(parentSession)) || parentSession : '';
  const sessionArgs = !sessionId ? ['--no-session'] : forkAtEntry ? ['--session', parentRef] : parentSession ? ['--fork', parentRef, '--session-id', sessionId] : ['--session-id', sessionId];
  const permission = ['full', 'ask', 'read'].includes(options.permission) ? options.permission : options.readOnly ? 'read' : 'full';
  const args = ['--mode', 'rpc', ...sessionArgs,
    ...(provider ? ['--provider', provider] : []),
    ...(modelId ? ['--model', modelId] : []),
    ...(thinking ? ['--thinking', thinking] : []),
    ...(permission === 'read' ? ['--tools', 'read,grep,find,ls'] : []),
    ...(permission === 'ask' ? ['-e', PI_APPROVAL_EXTENSION] : []),
    // Per-run switches for what Pi discovers on its own (skills, extensions, MCP servers, AGENTS.md).
    ...(options.resources?.skills === false ? ['--no-skills'] : []),
    ...(options.resources?.extensions === false ? ['--no-extensions'] : []),
    ...(options.resources?.mcp === false ? ['--no-mcp'] : []),
    ...(options.resources?.contextFiles === false ? ['--no-context-files'] : []),
    ...extra];

  try {
    return await new Promise((resolve, reject) => {
      const launch = piLaunch(args, command);
      const child = spawn(command, launch.args, { cwd: resolvedWorkspace, stdio: ['pipe', 'pipe', 'pipe'], env: launch.env });
      hooks.onChild?.(child);
      let buffer = '', stderr = '', answer = '', failure = '', aborted = false, settled = false, closed = false, messageNo = 0;
      const streamed = new Map(), dialogKinds = new Map();
      const send = (record) => { try { child.stdin.write(`${JSON.stringify(record)}\n`); } catch {} };
      const settle = () => { if (settled) return; settled = true; try { child.stdin.end(); } catch {} };
      const timer = setTimeout(() => { failure ||= 'Pi 任务超时（30 分钟）'; child.kill('SIGTERM'); }, 30 * 60_000);
      const update = hooks.onEventUpdate || ((key, type, text) => hooks.onEvent?.(type, text));
      const blocks = (message) => (Array.isArray(message?.content) ? message.content : []);
      const toolKey = (id) => `tool:${id}`;
      // What this run has used so far (summed per answer), plus how full the model's context window is.
      const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, turns: 0, model: '', context: null };
      const addUsage = (message) => {
        const used = message.usage || {};
        usage.input += used.input || 0; usage.output += used.output || 0; usage.cacheRead += used.cacheRead || 0; usage.cacheWrite += used.cacheWrite || 0;
        usage.cost += used.cost?.total || 0; usage.turns += 1; usage.model = message.model || usage.model;
        hooks.onUsage?.({ ...usage });
      };
      const toolLine = (name, args, tail) => `${name || '工具'}${piToolSummary(args) ? `\n${piToolSummary(args)}` : ''}${tail ? `\n${tail}` : ''}`;
      const toolArgs = new Map();

      hooks.onControl?.({
        steer: (message, behavior) => { send({ type: behavior === 'followUp' ? 'follow_up' : 'steer', message }); hooks.onEvent?.('user', message); },
        // Switch model or thinking level in the middle of a run; Pi applies it from the next model call.
        setModel: (provider, model) => { send({ id: 'set-model', type: 'set_model', provider, modelId: model }); hooks.onEvent?.('status', `切换模型：${provider} / ${model}`); },
        setThinking: (level) => { send({ id: 'set-thinking', type: 'set_thinking_level', level }); hooks.onEvent?.('status', `思考强度改为 ${level}`); },
        // answer: true/false for approvals and confirms, or { value } / { cancelled: true } for the
        // select, input and editor dialogs an extension opens.
        respond: (requestId, answer) => {
          const kind = dialogKinds.get(requestId) || 'approval'; dialogKinds.delete(requestId);
          const reply = { type: 'extension_ui_response', id: requestId };
          if (kind === 'approval' || kind === 'confirm') reply.confirmed = answer === true || answer?.value === true;
          else if (answer && typeof answer === 'object' && !answer.cancelled && typeof answer.value === 'string') reply.value = answer.value;
          else reply.cancelled = true;
          send(reply); hooks.onPending?.('remove', { id: requestId }, reply.confirmed === true || reply.value !== undefined);
        },
        abort: () => { send({ type: 'abort' }); setTimeout(() => { if (!closed) child.kill('SIGTERM'); }, 4000); },
      });

      const handle = (record) => {
        if (record.type === 'response') {
          if (record.id === 'stats') {
            const context = record.success ? record.data?.contextUsage : null;
            if (context) { usage.context = { tokens: context.tokens ?? null, window: context.contextWindow || 0, percent: context.percent ?? null }; hooks.onUsage?.({ ...usage }); }
          } else if (record.id === 'bash') {
            const data = record.data || {};
            if (!record.success) failure ||= record.error || '命令没有运行';
            else answer = `\`$ ${bashCommand}\`（退出码 ${data.exitCode ?? '?'}${data.cancelled ? '，已取消' : ''}）\n\n\`\`\`\n${String(data.output || '').slice(-60000)}\n\`\`\``;
            update('bash', 'command', `${bashCommand}\n${String(data.output || '').slice(-12000)}`, { final: true });
            settle();
          } else if (record.id === 'fork') {
            if (!record.success || record.data?.cancelled) { failure ||= record.error || '没能从这条消息分岔'; settle(); }
            else send({ id: 'fork-state', type: 'get_state' });
          } else if (record.id === 'fork-state') {
            if (record.success && record.data?.sessionId) sessionId = String(record.data.sessionId);
            hooks.onEvent?.('status', '已从选中的那条消息分岔出新会话');
            startPrompt();
          } else if (record.id === 'compact') {
            const data = record.data || {};
            hooks.onEvent?.('status', record.success ? `已压缩上下文：约 ${data.tokensBefore ?? '?'} → ${data.estimatedTokensAfter ?? '?'} tokens` : `压缩上下文失败：${record.error || ''}`);
            startPrompt();
          } else if (record.id === 'prompt') {
            if (!record.success) { failure ||= record.error || 'Pi 没有接受这个任务'; settle(); }
            else if (record.data?.disposition === 'handled') settle();
          } else if (!record.success) hooks.onEvent?.('stderr', `Pi 没有接受指令：${record.error || ''}`);
        } else if (record.type === 'message_start' && record.message?.role === 'assistant') messageNo += 1;
        else if (record.type === 'message_update') {
          const u = record.assistantMessageEvent || {};
          if (u.type === 'text_delta' || u.type === 'thinking_delta') {
            const key = `${u.type === 'text_delta' ? 'text' : 'think'}:${messageNo}:${u.contentIndex}`;
            const text = (streamed.get(key) || '') + (u.delta || '');
            streamed.set(key, text);
            update(key, u.type === 'text_delta' ? 'message' : 'thinking', text);
          }
        } else if (record.type === 'message_end' && record.message?.role === 'assistant') {
          addUsage(record.message);
          send({ type: 'get_session_stats', id: 'stats' });
          blocks(record.message).forEach((block, index) => {
            if (block?.type === 'text' && block.text) { update(`text:${messageNo}:${index}`, 'message', block.text, { final: true }); answer = block.text; }
            if (block?.type === 'thinking' && (block.thinking || block.text)) update(`think:${messageNo}:${index}`, 'thinking', block.thinking || block.text, { final: true });
          });
          if (record.message.stopReason === 'error') failure ||= record.message.errorMessage || 'Pi 请求模型时出错';
        } else if (record.type === 'tool_execution_start') {
          toolArgs.set(record.toolCallId, record.args);
          update(toolKey(record.toolCallId), 'command', toolLine(record.toolName, record.args), { meta: { tool: record.toolName, target: piToolSummary(record.args).slice(0, 300), state: 'running', ...(diffStat(record.args) ? { diff: diffStat(record.args) } : {}) } });
        } else if (record.type === 'tool_execution_update') {
          const partial = piMessageText(record.partialResult?.content);
          if (partial) update(toolKey(record.toolCallId), 'command', toolLine(record.toolName, toolArgs.get(record.toolCallId), partial), { meta: { tool: record.toolName, target: piToolSummary(toolArgs.get(record.toolCallId)).slice(0, 300), state: 'running', result: partial.slice(-3000) } });
        } else if (record.type === 'tool_execution_end') {
          const text = piMessageText(record.result?.content) || (typeof record.result === 'string' ? record.result : '');
          update(toolKey(record.toolCallId), 'command', toolLine(record.toolName, toolArgs.get(record.toolCallId), text ? `${record.isError ? '失败：' : ''}${text}` : '工具已返回结果'), { final: true, meta: { tool: record.toolName, target: piToolSummary(toolArgs.get(record.toolCallId)).slice(0, 300), state: record.isError ? 'error' : 'done', result: String(text || '').slice(-20000), ...(!record.isError && diffStat(toolArgs.get(record.toolCallId)) ? { diff: diffStat(toolArgs.get(record.toolCallId)) } : {}) } });
        } else if (record.type === 'extension_ui_request') {
          const at = new Date().toISOString(), text = (value, max = 4000) => String(value ?? '').slice(0, max);
          let detail = null;
          if (record.method === 'confirm') { try { const parsed = JSON.parse(record.message || ''); if (parsed && typeof parsed.tool === 'string') detail = parsed; } catch {} }
          if (detail) {
            // Wendaflow's own approval gate (pi-approval.mjs) asks through confirm with the tool call as JSON.
            dialogKinds.set(record.id, 'approval');
            hooks.onPending?.('add', { id: record.id, kind: 'approval', tool: detail.tool, input: piToolSummary(detail.input), preview: approvalPreview(detail.tool, detail.input), raw: detail.input, at });
          } else if (['confirm', 'select', 'input', 'editor'].includes(record.method)) {
            // Any other extension dialog becomes a question on the card, answered in the shape Pi expects.
            dialogKinds.set(record.id, record.method);
            hooks.onPending?.('add', { id: record.id, kind: record.method, tool: text(record.title, 200) || 'Pi', title: text(record.title, 300), message: text(record.message), placeholder: text(record.placeholder, 300), prefill: text(record.prefill, 20000), options: Array.isArray(record.options) ? record.options.slice(0, 50).map((item) => text(item, 300)) : [], at });
          } else if (record.method === 'notify') {
            const level = record.notifyType === 'error' ? '错误' : record.notifyType === 'warning' ? '提醒' : '';
            hooks.onEvent?.('status', `${level ? `${level}：` : ''}${text(record.message)}`);
          } else if (record.method === 'setStatus') hooks.onExtensionStatus?.(text(record.statusKey, 100), record.statusText == null ? '' : text(record.statusText, 300));
          else if (record.method === 'setWidget') hooks.onExtensionWidget?.(text(record.widgetKey, 100), Array.isArray(record.widgetLines) ? record.widgetLines.slice(0, 40).map((line) => text(line, 500)) : []);
        } else if (record.type === 'agent_settled') { aborted = record.aborted === true; settle(); }
      };

      child.stdout.on('data', (chunk) => {
        buffer += chunk;
        const lines = buffer.split('\n'); buffer = lines.pop() || '';
        for (const line of lines) { try { handle(JSON.parse(line.replace(/\r$/, ''))); } catch { if (line.trim()) hooks.onEvent?.('terminal', line); } }
      });
      child.stderr.on('data', (chunk) => { const text = chunk.toString(); // Pi announces every fresh per-run session id this way; it is not a problem.
        if (text.replace(/[\x00-\x1f\x7f]/g, '').trim() && !/No project session found with id/.test(text)) hooks.onEvent?.('stderr', text); stderr = (stderr + text).slice(-2000); });
      child.on('error', (error) => { clearTimeout(timer); reject(new Error(`Pi 无法启动：${error.message}`)); });
      child.on('close', (code) => {
        closed = true; clearTimeout(timer);
        if (buffer.trim()) { try { handle(JSON.parse(buffer.replace(/\r$/, ''))); } catch {} }
        if (settled && !failure && !aborted) resolve({ output: answer || 'Pi 已完成任务。', terminal: sessionId ? `Pi session: ${sessionId}` : 'Pi（未保存会话）', sessionId });
        else reject(new Error(failure || (aborted ? 'Pi 任务已中止' : '') || stderr.trim() || `Pi 在完成前退出（退出码 ${code}）`));
      });
      function startPrompt() { send({ id: 'prompt', type: 'prompt', message: `${prompt}${attachmentNotice}` }); }
      if (bashCommand) send({ id: 'bash', type: 'bash', command: bashCommand });
      else if (forkAtEntry) send({ id: 'fork', type: 'fork', entryId: forkEntryId });
      else if (options.compactFirst === true && parentSession) { hooks.onEvent?.('status', '正在压缩上下文…'); send({ id: 'compact', type: 'compact' }); }
      else startPrompt();
    });
  } finally {
    if (attachmentSet.tempDir) await rm(attachmentSet.tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

// Values handed to Pi as option arguments: no leading dash (never a flag), no whitespace or control characters.
function piToken(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  if (text.length > 200 || text.startsWith('-') || /[\s\x00-\x1f]/.test(text)) throw new Error(`无效的 Pi 参数：${text.slice(0, 40)}`);
  return text;
}

// Ask a short-lived `pi --mode rpc` process a few questions and stop it. It never calls
// set_model, so the user's own Pi defaults are left alone.
// Questions that need no session (model list, slash commands…) go to a Pi process kept running per
// folder, instead of cold-starting Pi with all its extensions and MCP servers every time. Workers stop
// after five idle minutes, when Wendaflow's model connections change, or if they misbehave.
const piWorkers = new Map();
const PI_WORKER_IDLE_MS = 5 * 60_000, PI_WORKER_MAX = 4;
function stopPiWorkers() { for (const worker of piWorkers.values()) { worker.dead = true; try { worker.child.kill('SIGTERM'); } catch {} } piWorkers.clear(); }
function startPiWorker(command, cwd, key) {
  const launch = piLaunch(['--mode', 'rpc', '--no-session'], command);
  const child = spawn(command, launch.args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], env: launch.env });
  const worker = { child, key, pending: new Map(), seq: 0, idle: null, dead: false, stderr: '' };
  let buffer = '';
  const fail = (error) => {
    if (worker.dead && !worker.pending.size) return;
    worker.dead = true; clearTimeout(worker.idle);
    for (const entry of worker.pending.values()) entry.reject(error);
    worker.pending.clear();
    if (piWorkers.get(key) === worker) piWorkers.delete(key);
  };
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n'); buffer = lines.pop() || '';
    for (const line of lines) {
      let record; try { record = JSON.parse(line.replace(/\r$/, '')); } catch { continue; }
      if (record.type === 'response' && worker.pending.has(record.id)) { const entry = worker.pending.get(record.id); worker.pending.delete(record.id); entry.resolve(record); }
      // Nobody can answer an extension's question in a background worker.
      else if (record.type === 'extension_ui_request' && ['confirm', 'select', 'input', 'editor'].includes(record.method)) { try { child.stdin.write(`${JSON.stringify({ type: 'extension_ui_response', id: record.id, cancelled: true })}\n`); } catch {} }
    }
  });
  child.stderr.on('data', (chunk) => { worker.stderr = (worker.stderr + chunk).slice(-600); });
  child.on('error', (error) => fail(new Error(`Pi 无法启动：${error.message}`)));
  child.on('close', () => fail(new Error(worker.stderr.trim() || 'Pi 提前退出')));
  worker.touch = () => { clearTimeout(worker.idle); worker.idle = setTimeout(() => { worker.dead = true; piWorkers.delete(key); try { child.kill('SIGTERM'); } catch {} }, PI_WORKER_IDLE_MS); worker.idle.unref?.(); };
  return worker;
}
async function piWorkerQuery(command, cwd, requests, timeoutMs) {
  const key = `${command}\n${cwd}\n${JSON.stringify(wendaflowPiProviders)}`;
  let worker = piWorkers.get(key);
  if (!worker || worker.dead) {
    if (piWorkers.size >= PI_WORKER_MAX) { const [oldKey, oldest] = piWorkers.entries().next().value; oldest.dead = true; try { oldest.child.kill('SIGTERM'); } catch {} piWorkers.delete(oldKey); }
    worker = startPiWorker(command, cwd, key); piWorkers.set(key, worker);
  }
  worker.touch();
  const answers = new Map();
  await Promise.all(requests.map((request) => new Promise((resolve, reject) => {
    const id = `w${++worker.seq}`;
    const timer = setTimeout(() => { worker.pending.delete(id); reject(new Error('Pi 没有在时限内响应')); }, timeoutMs);
    worker.pending.set(id, { resolve: (record) => { clearTimeout(timer); answers.set(request.id, { ...record, id: request.id }); resolve(); }, reject: (error) => { clearTimeout(timer); reject(error); } });
    try { worker.child.stdin.write(`${JSON.stringify({ ...request, id })}\n`); } catch (error) { clearTimeout(timer); worker.pending.delete(id); reject(error); }
  })));
  return answers;
}

async function piRpcQuery(configuredCommand, selectArgs, requests, timeoutMs = 30_000, cwd = '', session = '') {
  const command = await resolveAgentCommand(configuredCommand, 'pi');
  if (!command) throw new Error('找不到 Pi');
  if (!session && !selectArgs.length) {
    try { return await piWorkerQuery(command, cwd || os.tmpdir(), requests, timeoutMs); }
    catch { /* fall back to a one-off process below */ }
  }
  return new Promise((resolve, reject) => {
    const launch = piLaunch(['--mode', 'rpc', ...(session ? ['--session', session] : ['--no-session']), ...selectArgs], command);
    const child = spawn(command, launch.args, { cwd: cwd || os.tmpdir(), stdio: ['pipe', 'pipe', 'pipe'], env: launch.env });
    const answers = new Map();
    let buffer = '', stderr = '', done = false;
    const finish = (error) => { if (done) return; done = true; clearTimeout(timer); try { child.kill('SIGTERM'); } catch {} error ? reject(error) : resolve(answers); };
    const timer = setTimeout(() => finish(new Error('Pi 没有在时限内响应')), timeoutMs);
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n'); buffer = lines.pop() || '';
      for (const line of lines) {
        let record; try { record = JSON.parse(line.replace(/\r$/, '')); } catch { continue; }
        if (record.type !== 'response' || !record.id) continue;
        answers.set(record.id, record);
        if (requests.every((request) => answers.has(request.id))) finish();
      }
    });
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-600); });
    child.on('error', (error) => finish(new Error(`Pi 无法启动：${error.message}`)));
    child.on('close', () => finish(new Error(stderr.trim() || 'Pi 提前退出')));
    for (const request of requests) child.stdin.write(`${JSON.stringify(request)}\n`);
  });
}

const piInfoCache = new Map();
const piThinkingCache = new Map();
const piThinkingInflight = new Map();
let piCacheEpoch = 0;
function clearPiCaches() {
  piCacheEpoch += 1;
  stopPiWorkers();
  piInfoCache.clear();
  piThinkingCache.clear();
  piCommandCache.clear();
}
async function piModels(configuredCommand) {
  const key = String(configuredCommand || '');
  const cached = piInfoCache.get(key);
  if (cached && Date.now() - cached.at < 60_000) return cached.value;
  const epoch = piCacheEpoch;
  const answers = await piRpcQuery(configuredCommand, [], [{ id: 'models', type: 'get_available_models' }, { id: 'state', type: 'get_state' }]);
  const list = answers.get('models');
  if (!list?.success) throw new Error(list?.error || 'Pi 没有返回模型列表');
  const state = answers.get('state')?.data || {};
  const value = {
    models: (list.data?.models || []).map((model) => ({ provider: model.provider, id: model.id, name: model.name || model.id, reasoning: model.reasoning === true, image: (model.input || []).includes('image'), contextWindow: model.contextWindow || 0 })),
    current: state.model ? { provider: state.model.provider, id: state.model.id, thinkingLevel: state.thinkingLevel || '' } : null,
  };
  if (epoch === piCacheEpoch) piInfoCache.set(key, { at: Date.now(), value });
  return value;
}

async function piThinkingLevels(configuredCommand, provider, modelId) {
  const key = `${configuredCommand || ''}|${provider || ''}|${modelId || ''}`;
  const cached = piThinkingCache.get(key);
  if (cached && Date.now() - cached.at < 5 * 60_000) return cached.levels;
  const epoch = piCacheEpoch;
  const inflightKey = `${epoch}|${key}`;
  if (piThinkingInflight.has(inflightKey)) return piThinkingInflight.get(inflightKey);
  const query = (async () => {
    const select = [...(provider ? ['--provider', piToken(provider)] : []), ...(modelId ? ['--model', piToken(modelId)] : [])];
    const answers = await piRpcQuery(configuredCommand, select, [{ id: 'levels', type: 'get_available_thinking_levels' }]);
    const reply = answers.get('levels');
    if (!reply?.success) throw new Error(reply?.error || 'Pi 没有返回思考档位');
    const levels = reply.data?.levels || ['off'];
    if (epoch === piCacheEpoch) piThinkingCache.set(key, { at: Date.now(), levels });
    return levels;
  })().finally(() => { piThinkingInflight.delete(inflightKey); });
  piThinkingInflight.set(inflightKey, query);
  return query;
}

// Names, descriptions and on/off only; MCP entries also hold commands and env values, which are never read out.
// AGENTS.md / CLAUDE.md files an agent started in this folder picks up: the folder itself, its parents, and Pi's global one.
async function projectInstructions(folder) {
  const found = [];
  const home = os.homedir();
  const candidates = [];
  let current = path.resolve(folder);
  for (let depth = 0; depth < 6; depth += 1) {
    for (const name of ['AGENTS.md', 'CLAUDE.md']) candidates.push({ file: path.join(current, name), scope: depth === 0 ? 'folder' : 'parent' });
    const parent = path.dirname(current);
    if (parent === current || current === home) break;
    current = parent;
  }
  candidates.push({ file: path.join(process.env.PI_CODING_AGENT_DIR || path.join(home, '.pi', 'agent'), 'AGENTS.md'), scope: 'global' });
  for (const { file, scope } of candidates) {
    try {
      const info = await stat(file);
      if (!info.isFile() || info.size > 400_000) continue;
      found.push({ path: file, name: path.basename(file), scope, bytes: info.size, head: (await readFile(file, 'utf8')).slice(0, 1500) });
    } catch { /* not there */ }
  }
  return found;
}

const piCommandCache = new Map();
// Slash commands Pi would offer in that folder: skills (/skill:name), prompt templates and extension commands.
async function piCommands(command, cwd) {
  const key = `${command}|${cwd}`, hit = piCommandCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.commands;
  const answers = await piRpcQuery(command, [], [{ id: 'cmds', type: 'get_commands' }], 30_000, cwd);
  const reply = answers.get('cmds');
  if (!reply?.success) throw new Error(reply?.error || 'Pi 没有返回命令列表');
  const commands = (reply.data?.commands || []).map((item) => ({ name: String(item.name), description: String(item.description || '').slice(0, 200), source: item.source })).sort((a, b) => a.name.localeCompare(b.name));
  piCommandCache.set(key, { at: Date.now(), commands });
  return commands;
}

const piAgentDir = () => process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), '.pi', 'agent');
// Sign-ins run through the bundled Pi's SDK and land in the same auth.json that every Pi on this computer reads.
const PI_SDK = new URL('./node_modules/@earendil-works/pi-coding-agent/dist/bundle/index.js', import.meta.url);
const piLogin = createPiLogin({
  createRuntime: async () => {
    const { ModelRuntime } = await import(PI_SDK), dir = piAgentDir();
    return ModelRuntime.create({ authPath: path.join(dir, 'auth.json'), modelsPath: path.join(dir, 'models.json'), modelsStorePath: path.join(dir, 'models-store.json'), refreshOnCreate: false });
  },
  getDeviceId: () => piDeviceId,
  openUrl: (url) => {
    // explorer.exe mangles long query strings, so Windows goes through the URL handler instead.
    if (process.platform !== 'win32') { openWithSystemApplication(url); return; }
    const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {}); child.unref();
  },
  onChanged: () => { clearPiCaches(); piCatalogCache = { at: 0, models: [] }; },
});
let piDeviceId = '';
const piAuthActions = {
  providers: async () => ({ providers: await piLogin.providers() }),
  start: async (body) => {
    // OpenAI's sign-in names this installation with the same id Pi itself uses.
    const { SettingsManager } = await import(PI_SDK), settings = SettingsManager.create(os.homedir(), piAgentDir());
    piDeviceId = settings.getOrCreateDeviceId();
    await settings.flush?.();
    return piLogin.start(body);
  },
  state: piLogin.state, answer: piLogin.answer, cancel: piLogin.cancel, logout: piLogin.logout,
};
async function readJsonFile(file, fallback) { try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; } }
// Small, careful edits to Pi's own config files: read, change one key, write back with the same layout.
async function editJsonFile(file, change) {
  const current = await readJsonFile(file, {});
  const next = change(current) || current;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(next, null, 2)}\n`);
}
// Pi package / MCP commands, run without a shell so nothing in a name or source is interpreted.
async function runPiCli(configuredCommand, args, timeoutMs = 5 * 60_000) {
  const command = await resolveAgentCommand(configuredCommand, 'pi');
  if (!command) throw new Error('找不到 Pi');
  const argv = [...(runsBundledScript(command) ? [BUNDLED_PI_CLI] : []), ...args];
  return new Promise((resolve, reject) => {
    const child = spawn(command, argv, { cwd: os.homedir(), stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1' } });
    let out = '';
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error('Pi 命令超时')); }, timeoutMs);
    child.stdout.on('data', (chunk) => { out = (out + chunk).slice(-8000); });
    child.stderr.on('data', (chunk) => { out = (out + chunk).slice(-8000); });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve(out.trim()) : reject(new Error(out.trim().split('\n').slice(-4).join('\n') || `Pi 命令失败（退出码 ${code}）`)); });
  });
}
const PI_SOURCE = /^(npm:|git:|github:|https:\/\/|\/|~\/|\.\.?\/)[\w@.\/:~+#=%-]{1,300}$/;
const PI_NAME = /^[\w.-]{1,80}$/;
async function managePi(body) {
  const { action = '', command = '' } = body || {};
  const dir = piAgentDir();
  if (action === 'install' || action === 'remove') {
    const source = String(body.source || '').trim();
    if (!PI_SOURCE.test(source)) throw new Error('来源格式不对：用 npm:包名、git:地址、https://… 或本地路径');
    return runPiCli(command, [action, source]);
  }
  if (action === 'update') return runPiCli(command, ['update']);
  if (action === 'mcp-add') {
    const name = String(body.name || '').trim(), url = String(body.url || '').trim(), program = String(body.program || '').trim();
    if (!PI_NAME.test(name)) throw new Error('MCP 服务器名称只能用字母、数字、点、下划线和短横线');
    if (url) { if (!/^https?:\/\/\S{1,500}$/.test(url)) throw new Error('地址需要以 http:// 或 https:// 开头'); return runPiCli(command, ['mcp', 'add', name, '--url', url]); }
    const args = Array.isArray(body.args) ? body.args.map(String).filter((arg) => arg.length && arg.length < 500).slice(0, 40) : [];
    if (!program || program.length > 300) throw new Error('请填写启动 MCP 服务器的命令');
    return runPiCli(command, ['mcp', 'add', name, '--', program, ...args]);
  }
  if (action === 'mcp-login') {
    const name = String(body.name || '').trim();
    if (!PI_NAME.test(name)) throw new Error('MCP 服务器名称无效');
    // Pi opens the server's sign-in page in the browser and waits for it.
    return runPiCli(command, ['mcp', 'login', name, '--timeout', '240']);
  }
  if (action === 'mcp-remove') {
    const name = String(body.name || '').trim();
    if (!PI_NAME.test(name)) throw new Error('MCP 服务器名称无效');
    return runPiCli(command, ['mcp', 'remove', name]);
  }
  if (action === 'mcp-toggle') {
    const name = String(body.name || '').trim();
    if (!PI_NAME.test(name)) throw new Error('MCP 服务器名称无效');
    await editJsonFile(path.join(dir, 'mcp.json'), (config) => {
      if (!config.mcpServers?.[name]) throw new Error('找不到这个 MCP 服务器');
      if (body.enabled === false) config.mcpServers[name].enabled = false; else delete config.mcpServers[name].enabled;
      return config;
    });
    return '';
  }
  if (action === 'skill-toggle') {
    // A user-level skill is switched off with an exact exclusion ("-skills/<name>") in settings.json.
    const name = String(body.name || '').trim();
    if (!PI_NAME.test(name)) throw new Error('技能名称无效');
    const rule = `-skills/${name}`;
    await editJsonFile(path.join(dir, 'settings.json'), (settings) => {
      const list = Array.isArray(settings.skills) ? settings.skills.filter((item) => item !== rule) : [];
      if (body.enabled === false) list.push(rule);
      if (list.length) settings.skills = list; else delete settings.skills;
      return settings;
    });
    return '';
  }
  throw new Error('不支持的操作');
}

async function piResources() {
  const root = piAgentDir();
  const settings = await readJsonFile(path.join(root, 'settings.json'), {});
  const offSkills = new Set((Array.isArray(settings.skills) ? settings.skills : []).filter((item) => typeof item === 'string' && item.startsWith('-skills/')).map((item) => item.slice(8)));
  const skills = [];
  try {
    for (const entry of await readdir(path.join(root, 'skills'), { withFileTypes: true })) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      try {
        const text = await readFile(path.join(root, 'skills', entry.name, 'SKILL.md'), 'utf8');
        const description = (text.match(/^description:\s*(.+)$/m)?.[1] || '').replace(/^["']|["']$/g, '').slice(0, 160);
        skills.push({ name: entry.name, description, enabled: !offSkills.has(entry.name) });
      } catch {}
    }
  } catch {}
  let mcp = [];
  try {
    const config = JSON.parse(await readFile(path.join(root, 'mcp.json'), 'utf8'));
    mcp = Object.entries(config.mcpServers || {}).map(([name, value]) => ({ name, enabled: value?.enabled !== false, remote: typeof value?.url === 'string', description: typeof value?.description === 'string' ? value.description.slice(0, 160) : '' }));
  } catch {}
  const packages = (Array.isArray(settings.packages) ? settings.packages : []).map((item) => typeof item === 'string' ? item : item?.source).filter((item) => typeof item === 'string');
  return { skills: skills.sort((a, b) => a.name.localeCompare(b.name)), mcp: mcp.sort((a, b) => a.name.localeCompare(b.name)), packages };
}

async function probeAgent(command, args = ['--version'], via = null) {
  if (!command) return { installed: false };
  return new Promise((resolve) => {
    let child;
    try { child = spawn(via || command, via ? [command, ...args] : args, { stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, NO_COLOR: '1' } }); } catch { resolve({ installed: true, path: command }); return; }
    let out = '';
    const timer = setTimeout(() => { child.kill('SIGTERM'); }, 6000);
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.on('error', () => { clearTimeout(timer); resolve({ installed: false }); });
    child.on('close', () => {
      clearTimeout(timer);
      const lines = out.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      const versionLine = lines.find((line) => !/^tip:/i.test(line)) || lines[0] || '';
      resolve({ installed: true, path: command, version: versionLine.slice(0, 80) });
    });
  });
}

async function resolveAntigravityCommand(custom = '') {
  const raw = String(custom || process.env.AGY_CLI || '').trim();
  if (raw) {
    if (/[\\/]/.test(raw)) return (await exists(raw)) ? raw : null;
    return findCommand(process.platform === 'win32' ? [`${raw}.cmd`, `${raw}.exe`, raw] : [raw]);
  }
  return findCommand(process.platform === 'win32' ? ['agy.cmd', 'agy.exe', 'agy'] : ['agy']);
}

async function resolveCursorCommand(custom = '') {
  const raw = String(custom || process.env.GROK_BUILD_CLI || process.env.CURSOR_AGENT_CLI || '').trim();
  if (raw) {
    if (/[\\/]/.test(raw)) return (await exists(raw)) ? raw : null;
    return findCommand(process.platform === 'win32' ? [`${raw}.cmd`, `${raw}.exe`, raw] : [raw]);
  }
  const names = process.platform === 'win32'
    ? ['grok.cmd', 'grok.exe', 'grok', 'cursor-agent.cmd', 'cursor-agent.exe', 'cursor-agent', 'agent.cmd', 'agent.exe', 'agent']
    : ['grok', 'cursor-agent', 'agent'];
  return findCommand(names);
}

async function detectAgents(commands = '') {
  const cfg = typeof commands === 'string' ? { pi: commands } : (commands || {});
  const safe = async (fn) => { try { return await fn(); } catch (error) { return { installed: false, error: error.message }; } };
  const [codex, claude, pi, deepseek, antigravity, cursor] = await Promise.all([
    safe(async () => probeAgent(await findCommand(['codex']))),
    safe(async () => probeAgent(process.env.CLAUDE_CLI || await findCommand(['claude']))),
    safe(async () => { const pi = await resolveAgentCommand(cfg.pi || '', 'pi'); return runsBundledScript(pi) ? probeAgent(BUNDLED_PI_CLI, ['--version'], pi) : probeAgent(pi); }),
    safe(async () => probeAgent(await resolveHarnessBin().catch(() => null), ['--version'], process.execPath)),
    safe(async () => probeAgent(await resolveAntigravityCommand(cfg.antigravity || ''))),
    safe(async () => probeAgent(await resolveCursorCommand(cfg.cursor || ''))),
  ]);
  if (!antigravity.installed && antigravityAppInstalled(os.homedir())) antigravity.appOnly = true;
  return { codex, claude, pi, deepseek, antigravity, cursor };
}

const agentModelsCache = new Map();

function inferModelProvider(id, label = '', fallback = '') {
  const key = `${id} ${label}`.toLowerCase();
  if (/claude|anthropic|sonnet|opus|haiku/.test(key)) return 'Anthropic';
  if (/gemini|google|orchestrator/.test(key)) return 'Google';
  if (/grok|xai/.test(key)) return 'xAI';
  if (/gpt|openai|\bo[134]\b|codex/.test(key)) return 'OpenAI';
  if (/deepseek/.test(key)) return 'DeepSeek';
  if (/qwen|qwq/.test(key)) return 'Qwen';
  return fallback;
}

function parseCliModelLines(raw, fallbackProvider = '') {
  const clean = String(raw || '').replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
  const seen = new Set();
  const items = [];
  for (const line of clean.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^(fetching|loading|available|models|tip:|error:|usage:|run |note:|-{3,}|={3,})/i.test(trimmed)) continue;
    let id = '';
    let label = '';
    if (trimmed.includes('\t')) {
      const parts = trimmed.split(/\t+/).map((p) => p.trim()).filter(Boolean);
      id = parts[0] || '';
      label = parts[1] || id;
    } else {
      const match = trimmed.match(/^([a-z0-9][a-z0-9._:/-]{1,80})(?:\s+[-–—]\s+|\s{2,})(.+)$/i);
      if (match) {
        id = match[1].trim();
        label = match[2].replace(/\s*\((current|default)\)\s*$/i, '').trim() || id;
      } else if (/^[a-z0-9][a-z0-9._:/-]{1,64}$/i.test(trimmed)) {
        id = trimmed;
        label = trimmed;
      }
    }
    if (!id || seen.has(id)) continue;
    seen.add(id);
    items.push({ id, label: label || id, provider: inferModelProvider(id, label, fallbackProvider) });
  }
  return items;
}

const EFFORT_ORDER = ['low', 'medium', 'high', 'xhigh', 'max'];

function collapseAntigravityModels(items) {
  const grouped = new Map();
  const order = [];
  for (const item of items) {
    const m = String(item.id || '').match(/^(.+?)-(low|medium|high|xhigh|max)$/i);
    if (m) {
      const baseId = m[1];
      const tier = m[2].toLowerCase();
      const baseLabel = String(item.label || baseId).replace(/\s*\((low|medium|high|xhigh|max)\)\s*$/i, '').trim() || baseId;
      let entry = grouped.get(baseId);
      if (!entry) {
        entry = { id: baseId, label: baseLabel, provider: item.provider, efforts: [], variants: {}, defaultVariant: '' };
        grouped.set(baseId, entry);
        order.push(entry);
      }
      if (!entry.efforts.includes(tier)) entry.efforts.push(tier);
      entry.variants[tier] = item.id;
    } else {
      if (!grouped.has(item.id)) {
        const entry = { id: item.id, label: item.label || item.id, provider: item.provider, efforts: [], variants: {}, defaultVariant: item.id };
        grouped.set(item.id, entry);
        order.push(entry);
      }
    }
  }
  for (const entry of order) {
    if (entry.efforts.length) {
      entry.efforts.sort((a, b) => EFFORT_ORDER.indexOf(a) - EFFORT_ORDER.indexOf(b));
      entry.defaultVariant = entry.variants.high || entry.variants.medium || entry.variants[entry.efforts[entry.efforts.length - 1]] || entry.id;
    }
  }
  return order;
}

async function readCodexLocalModels() {
  const codexDir = path.join(os.homedir(), '.codex');
  const candidates = [];
  try {
    const cfg = await readFile(path.join(codexDir, 'config.toml'), 'utf8');
    const match = cfg.match(/^\s*model_catalog_json\s*=\s*"([^"]+)"/m);
    if (match?.[1]) candidates.push(match[1]);
  } catch {}
  candidates.push(path.join(codexDir, 'models_cache.json'));
  for (const file of candidates) {
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8'));
      const list = Array.isArray(parsed) ? parsed : (parsed.models || parsed.data || []);
      const seen = new Set();
      const models = [];
      for (const item of list) {
        const id = String(item?.slug || item?.id || '').trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const label = String(item?.display_name || item?.name || id).trim();
        const efforts = Array.isArray(item?.supported_reasoning_levels)
          ? item.supported_reasoning_levels.map((r) => String(r?.effort || r || '').toLowerCase()).filter(Boolean)
          : [];
        models.push({ id, label, provider: inferModelProvider(id, label, 'OpenAI'), ...(efforts.length ? { efforts } : {}) });
      }
      if (models.length) return { models, source: 'live' };
    } catch {}
  }
  return { models: [], source: 'fallback' };
}

async function readClaudeLocalModels() {
  const base = [
    { id: 'fable', label: 'Claude Fable', provider: 'Anthropic', pinned: true },
    { id: 'opus', label: 'Claude Opus', provider: 'Anthropic', pinned: true },
    { id: 'sonnet', label: 'Claude Sonnet', provider: 'Anthropic', pinned: true },
    { id: 'haiku', label: 'Claude Haiku', provider: 'Anthropic', pinned: true },
    { id: 'claude-fable-5-1', label: 'Claude Fable 5.1', provider: 'Anthropic' },
    { id: 'claude-fable-5', label: 'Claude Fable 5', provider: 'Anthropic' },
    { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', provider: 'Anthropic' },
    { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', provider: 'Anthropic' },
    { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', provider: 'Anthropic' },
    { id: 'claude-opus-4-6', label: 'Claude Opus 4.6', provider: 'Anthropic' },
    { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6', provider: 'Anthropic' },
    { id: 'claude-opus-4-5', label: 'Claude Opus 4.5', provider: 'Anthropic' },
    { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5', provider: 'Anthropic' },
    { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', provider: 'Anthropic' },
  ];
  const seen = new Set(base.map((m) => m.id));
  try {
    const raw = JSON.parse(await readFile(path.join(os.homedir(), '.claude', 'settings.json'), 'utf8'));
    const extra = [
      ...(raw?.model ? [raw.model] : []),
      ...Object.keys(raw?.modelSettings || {}),
    ];
    for (const id of extra) {
      const clean = String(id || '').trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      base.unshift({ id: clean, label: clean, provider: inferModelProvider(clean, clean, 'Anthropic'), pinned: true });
    }
  } catch {}
  return { models: base, source: 'live' };
}

async function listAgentModels({ runner = '', command = '', apiKey = '', force = false } = {}) {
  const key = `${runner}::${command || ''}::${apiKey ? '1' : '0'}`;
  const cached = !force && agentModelsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const runProbe = (cmd, args, extraEnv = {}) => new Promise((resolve) => {
    if (!cmd) return resolve({ ok: false, stdout: '', stderr: 'CLI not found' });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (res) => { if (!settled) { settled = true; clearTimeout(timer); resolve(res); } };
    const child = spawn(cmd, args, {
      env: { ...process.env, ...extraEnv },
      windowsHide: true,
      shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd),
    });
    const timer = setTimeout(() => { try { child.kill('SIGTERM'); } catch {} finish({ ok: false, stdout, stderr: 'timeout' }); }, 9000);
    child.stdout?.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr?.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('error', (err) => finish({ ok: false, stdout, stderr: err.message }));
    child.on('close', (code) => finish({ ok: code === 0, stdout, stderr }));
  });

  let value = { runner, models: [], source: 'fallback' };
  if (runner === 'antigravity') {
    const cmd = await resolveAntigravityCommand(command || '');
    const res = await runProbe(cmd, ['models']);
    const rawModels = parseCliModelLines(res.stdout, 'Antigravity');
    const models = collapseAntigravityModels(rawModels);
    value = models.length ? { runner, models, rawModels, source: 'live' } : { runner, models: [], rawModels: [], source: 'fallback', error: (res.stderr || '').trim().split(/\r?\n/)[0] || '' };
  } else if (runner === 'cursor') {
    const cmd = await resolveCursorCommand(command || '');
    const res = await runProbe(cmd, ['models'], apiKey ? { CURSOR_API_KEY: String(apiKey) } : {});
    const models = parseCliModelLines(res.stdout, 'Grok Build');
    value = models.length ? { runner, models, source: 'live' } : { runner, models: [], source: 'fallback', error: (res.stderr || '').trim().split(/\r?\n/)[0] || '' };
  } else if (runner === 'codex') {
    const local = await readCodexLocalModels();
    value = { runner, ...local };
  } else if (runner === 'claude') {
    const local = await readClaudeLocalModels();
    value = { runner, ...local };
  }
  agentModelsCache.set(key, { value, expiresAt: Date.now() + (value.models.length ? 90_000 : 15_000) });
  return value;
}

async function resolveAntigravityModelArgs(model = '', effort = '', command = '') {
  const cleanModel = String(model || '').trim();
  const cleanEffort = String(effort || '').trim().toLowerCase();
  const catalog = await listAgentModels({ runner: 'antigravity', command }).catch(() => ({ models: [], rawModels: [] }));
  const models = catalog.models || [];
  const rawSet = new Set((catalog.rawModels || []).map((m) => m.id));

  if (!cleanModel) {
    // Using CLI default model: only pass --effort if explicitly set (fallback max -> xhigh if needed).
    const safeEffort = ['low', 'medium', 'high', 'xhigh', 'max'].includes(cleanEffort) ? cleanEffort : '';
    return safeEffort ? ['--effort', safeEffort] : [];
  }

  // Case 1: Model matches a collapsed base family (e.g. `gemini-4-neon` + `xhigh` -> `gemini-4-neon-xhigh`).
  const family = models.find((m) => m.id === cleanModel);
  if (family) {
    if (family.efforts?.length) {
      const target = (cleanEffort && family.variants?.[cleanEffort])
        || (cleanEffort === 'max' && family.variants?.xhigh)
        || family.variants?.high
        || family.defaultVariant;
      if (target) return ['--model', target];
    }
    // Non-effort model (e.g. orchestrator): never pass --effort.
    return ['--model', cleanModel];
  }

  // Case 2: Model already carries an effort suffix (e.g. `gemini-4-neon-high`).
  // Never pass a conflicting `--effort` alongside a suffixed `--model`; remap suffix if user chose another valid tier.
  const suffixed = cleanModel.match(/^(.+?)-(low|medium|high|xhigh|max)$/i);
  if (suffixed) {
    const base = suffixed[1];
    const desired = cleanEffort === 'max' && !rawSet.has(`${base}-max`) && rawSet.has(`${base}-xhigh`)
      ? `${base}-xhigh`
      : (cleanEffort ? `${base}-${cleanEffort}` : cleanModel);
    if (rawSet.has(desired)) return ['--model', desired];
    return ['--model', cleanModel];
  }

  // Case 3: Custom or raw model ID. If `${cleanModel}-${cleanEffort}` exists in live models, use it without `--effort`.
  if (cleanEffort && rawSet.has(`${cleanModel}-${cleanEffort}`)) {
    return ['--model', `${cleanModel}-${cleanEffort}`];
  }
  return ['--model', cleanModel, ...(cleanEffort ? ['--effort', cleanEffort] : [])];
}


// A typed folder path (absolute, or starting with ~/) that exists and is a directory.
async function validateDirectory(typed) {
  const raw = String(typed || '').trim();
  if (!raw) throw new Error('请输入文件夹路径');
  const expanded = raw === '~' ? os.homedir() : raw.startsWith('~/') ? path.join(os.homedir(), raw.slice(2)) : raw;
  if (!path.isAbsolute(expanded)) throw new Error('请输入完整路径，例如 /home/你/项目');
  const resolved = path.resolve(expanded);
  let info;
  try { info = await stat(resolved); } catch { throw new Error('找不到这个文件夹'); }
  if (!info.isDirectory()) throw new Error('这不是一个文件夹');
  return resolved;
}

async function readJson(req, limit = 12_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('请求体过大');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function responseInput(messages) {
  return messages.map(({ role, content, images, files }) => (images?.length || files?.length) && role === 'user' ? { role, content: [{ type: 'input_text', text: content }, ...(images || []).map((image) => ({ type: 'input_image', image_url: image.dataUrl })), ...(files || []).map((file) => ({ type: 'input_file', filename: file.name, file_data: file.dataUrl }))] } : { role, content });
}

function compatibleInput(messages) {
  return messages.map(({ role, content, images }) => images?.length && role === 'user' ? { role, content: [{ type: 'text', text: content }, ...images.map((image) => ({ type: 'image_url', image_url: { url: image.dataUrl } }))] } : { role, content });
}

function anthropicInput(messages) {
  return messages.map(({ role, content, images, files }) => (images?.length || files?.length) && role === 'user' ? { role, content: [{ type: 'text', text: content }, ...(images || []).map((image) => { const [meta, data] = image.dataUrl.split(','); return { type: 'image', source: { type: 'base64', media_type: meta.match(/^data:([^;]+)/)?.[1] || 'image/png', data } }; }), ...(files || []).filter((file) => file.type === 'application/pdf').map((file) => ({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: file.dataUrl.split(',')[1] } }))] } : { role, content });
}

function geminiInput(messages) {
  return messages.map(({ role, content, images, files }) => ({ role: role === 'assistant' ? 'model' : 'user', parts: [{ text: content }, ...[...(images || []), ...(files || [])].map((file) => { const [meta, data] = file.dataUrl.split(','); return { inline_data: { mime_type: meta.match(/^data:([^;]+)/)?.[1] || file.type || 'application/octet-stream', data } }; })] }));
}

function safeAttachmentName(name, index) {
  const cleaned = path.basename(String(name || `attachment-${index + 1}`)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  return `${String(index + 1).padStart(2, '0')}-${cleaned || `attachment-${index + 1}`}`;
}

async function hydrateCanvasAttachments(payload, id) {
  const assetDir = path.join(CANVAS_DIR, `${id}.assets`);
  for (const node of payload.nodes || []) {
    for (const attachment of node.attachments || []) {
      if (!attachment.assetRef || attachment.dataUrl) continue;
      const safeRef = path.basename(attachment.assetRef);
      if (safeRef !== attachment.assetRef) continue;
      try {
        const data = await readFile(path.join(assetDir, safeRef));
        attachment.dataUrl = `data:${attachment.type || 'application/octet-stream'};base64,${data.toString('base64')}`;
      } catch {}
    }
  }
  return payload;
}

async function materializeAttachments(items = [], persistentRoot = '') {
  if (!items.length) return { tempDir: null, attachmentDir: null, paths: [] };
  const attachmentDir = persistentRoot
    ? path.join(path.resolve(persistentRoot), '.wonderful', 'agent-files', `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
    : await mkdtemp(path.join(os.tmpdir(), 'wonderful-agent-files-'));
  if (persistentRoot) await mkdir(attachmentDir, { recursive: true });
  const paths = [];
  for (const [index, item] of items.slice(0, 20).entries()) {
    const match = item.dataUrl?.match(/^data:([^;,]+)?(?:;[^,]*)?;base64,(.+)$/s);
    const filePath = path.join(attachmentDir, safeAttachmentName(item.name, index));
    if (match) await writeFile(filePath, Buffer.from(match[2], 'base64'));
    else if (item.sourcePath) {
      const sourcePath = path.resolve(String(item.sourcePath));
      const sourceInfo = await stat(sourcePath);
      if (!sourceInfo.isFile()) continue;
      await copyFile(sourcePath, filePath);
    } else continue;
    paths.push({ path: filePath, name: item.name || path.basename(filePath), type: item.type || match?.[1] || 'application/octet-stream', image: String(item.dataUrl).startsWith('data:image/') });
  }
  return { tempDir: persistentRoot ? null : attachmentDir, attachmentDir, paths };
}

async function runCodex(prompt, images = [], files = [], workspace = process.cwd(), hooks = {}, options = {}) {
  const resolvedWorkspace = path.resolve(workspace || process.cwd());
  if (!(await stat(resolvedWorkspace)).isDirectory()) throw new Error('Codex 工作目录不是有效文件夹');
  const { tempDir, attachmentDir, paths: attachmentPaths } = await materializeAttachments([...images, ...files], resolvedWorkspace);
  const imagePaths = attachmentPaths.filter((item) => item.image).map((item) => item.path);
  const filePaths = attachmentPaths.filter((item) => !item.image);
  const effectivePrompt = filePaths.length ? `${prompt}\n\nWendaflow 已将用户上传的文件保存到以下本地路径。你必须实际读取这些文件后再回答：\n${filePaths.map((item) => `- ${item.name}: ${item.path}`).join('\n')}` : prompt;
  try {
    return await new Promise((resolve, reject) => {
    const codexScript = process.platform === 'win32' ? path.join(process.env.APPDATA || '', 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js') : null;
    const executable = codexScript ? process.execPath : 'codex';
    const accessMode = ['read-only', 'workspace-write', 'auto-review', 'full-access'].includes(options.accessMode) ? options.accessMode : (options.sandbox || 'workspace-write');
    const reasoning = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'].includes(options.reasoning) ? options.reasoning : 'high';
    const permissionArgs = accessMode === 'full-access' ? ['--dangerously-bypass-approvals-and-sandbox'] : ['--sandbox', accessMode === 'read-only' ? 'read-only' : 'workspace-write', ...(accessMode === 'auto-review' ? ['--approve-for-me'] : [])];
    const args = [...(codexScript ? [codexScript] : []), 'exec', '--json', ...(options.ephemeral === false ? [] : ['--ephemeral']), '--skip-git-repo-check', ...permissionArgs, ...(options.profile ? ['--profile', String(options.profile)] : []), ...(options.model ? ['--model', String(options.model)] : []), '-c', `model_reasoning_effort="${reasoning}"`, '-C', resolvedWorkspace, ...(attachmentDir ? ['--add-dir', attachmentDir] : []), ...(options.addDir ? ['--add-dir', path.resolve(String(options.addDir))] : []), ...(imagePaths.length ? ['-i', ...imagePaths] : []), '-'];
    // Electron itself has no console. A console program spawned directly from
    // that process can make grandchildren (PowerShell/cmd used by Codex tools)
    // create a visible console for a moment. Keep one hidden PowerShell host
    // for the whole command tree so every tool inherits the hidden console.
    const psQuote = (value) => `'${String(value).replaceAll("'", "''")}'`;
    const launch = process.platform === 'win32'
      ? { command: 'powershell.exe', args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', `& ${psQuote(executable)} ${args.map(psQuote).join(' ')}; exit $LASTEXITCODE`] }
      : { command: executable, args };
    const child = spawn(launch.command, launch.args, { windowsHide: true, shell: false, detached: false, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...(codexScript ? { ELECTRON_RUN_AS_NODE: '1' } : {}), FORCE_COLOR: '0', NO_COLOR: '1', CI: '1', TERM: 'dumb' } });
    hooks.onChild?.(child);
    let stdout = '', stderr = '';
    child.stdin.end(effectivePrompt);
    const decoder = createAgentEventDecoder(hooks);
    child.stdout.on('data', (chunk) => { const text = chunk.toString(); decoder.push(text); if (stdout.length < 2_000_000) stdout += text; });
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      if (stderr.length < 20_000) stderr += text;
      const clean = text.trim();
      if (clean && !/codex_api::endpoint::responses_websocket:\s*failed to connect/i.test(clean)) {
        hooks.onEvent?.('stderr', clean);
      }
    });
    child.on('error', reject);
    child.on('close', async (code) => {
      decoder.flush();
      const messages = stdout.split(/\r?\n/).filter(Boolean).flatMap((line) => { try { const event = JSON.parse(line); const text = event.item?.type === 'agent_message' ? event.item.text : event.type === 'agent_message' ? event.text : ''; return text ? [text] : []; } catch { return []; } });
      if (code !== 0) {
        const combined = `${stderr}\n${stdout}`;
        if (/connection refused|os error 111|failed to connect to responses websocket/i.test(combined)) {
          let baseUrl = '';
          try {
            const cfg = await readFile(path.join(os.homedir(), '.codex', 'config.toml'), 'utf8');
            baseUrl = cfg.match(/^\s*openai_base_url\s*=\s*"([^"]+)"/m)?.[1] || '';
          } catch {}
          reject(new Error(baseUrl
            ? `无法连接到 Codex 配置的接口（${baseUrl}，连接被拒绝）。请先启动对应的本地网关/代理，或在 ~/.codex/config.toml 中检查 openai_base_url。`
            : `Codex 无法连接到模型接口（Connection refused）。请检查网络、代理或 ~/.codex/config.toml 配置。`));
        } else {
          reject(new Error(stderr.trim() || `Codex 退出码 ${code}`));
        }
      } else resolve({ output: messages.at(-1) || 'Codex 已完成任务。', terminal: stdout.split(/\r?\n/).filter(Boolean).slice(-80).join('\n') });
    });
    });
  } finally {
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
  }
}

async function runCliAgent(runner, prompt, images = [], files = [], workspace = process.cwd(), hooks = {}, options = {}) {
  const resolvedWorkspace = path.resolve(workspace || process.cwd());
  if (!(await stat(resolvedWorkspace)).isDirectory()) throw new Error('行动工作目录不是有效文件夹');
  // DeepSeek Harness has its own one-shot runner (`dsh headless --json`).
  if (runner === 'deepseek') return runHarnessHeadless(prompt, images, files, resolvedWorkspace, hooks, options);
  if (runner === 'pi') return runPiAgent(prompt, images, files, resolvedWorkspace, hooks, options);
  const { tempDir, paths: attachmentPaths } = await materializeAttachments([...images, ...files], resolvedWorkspace);
  const effectivePrompt = attachmentPaths.length ? `${prompt}\n\nWendaflow 已将用户上传的附件保存到以下本地路径。你必须实际打开并读取它们；图片也需要通过这些路径查看：\n${attachmentPaths.map((item) => `- ${item.name}: ${item.path}`).join('\n')}` : prompt;
  const claudeCommand = runner === 'claude' ? (process.env.CLAUDE_CLI || await findCommand(process.platform === 'win32' ? ['claude.cmd', 'claude.exe', 'claude'] : ['claude'])) : null;
  const agyCommand = runner === 'antigravity' ? await resolveAntigravityCommand(options.command || '') : null;
  const cursorCommand = runner === 'cursor' ? await resolveCursorCommand(options.command || '') : null;
  const agyModeArgs = options.permissionMode === 'bypassPermissions'
    ? ['--dangerously-skip-permissions']
    : options.permissionMode === 'plan'
      ? ['--mode', 'plan']
      : options.permissionMode === 'accept-edits'
        ? ['--mode', 'accept-edits']
        : ['--mode', 'auto'];
  const cursorModeArgs = options.permissionMode === 'plan'
    ? ['--mode', 'plan']
    : options.permissionMode === 'ask'
      ? ['--mode', 'ask']
      : options.permissionMode === 'force'
        ? ['--force']
        : [];
  const agyModelArgs = runner === 'antigravity'
    ? await resolveAntigravityModelArgs(options.model || '', options.effort || '', options.command || '')
    : [];
  const definitions = {
    // On Windows the npm CLI is a .cmd shim. Spawning the bare name with a
    // shell gives inconsistent quoting and often fails only from Electron.
    claude: {
      command: claudeCommand,
      missingMessage: '找不到 Claude Code CLI。请安装 Claude Code，或设置环境变量 CLAUDE_CLI 为可执行文件路径。',
      args: ['-p', '--output-format', 'stream-json', '--include-partial-messages', '--verbose', ...(options.maxTurns ? ['--max-turns', String(options.maxTurns)] : []), ...(options.model ? ['--model', String(options.model)] : []), ...(options.effort ? ['--effort', String(options.effort)] : []), ...(options.permissionMode && options.permissionMode !== 'default' ? ['--permission-mode', String(options.permissionMode)] : [])],
      stdin: true,
      shell: process.platform === 'win32',
    },
    antigravity: {
      command: agyCommand,
      missingMessage: '找不到 Antigravity CLI（agy）。请先安装 agy，或在 设置 → 行动模式 中指定可执行文件路径。',
      args: ['--output-format', 'stream-json', ...agyModeArgs, ...agyModelArgs, ...(options.sandbox ? ['--sandbox'] : []), '--print', effectivePrompt],
      stdin: false,
      shell: false,
    },
    cursor: {
      command: cursorCommand,
      missingMessage: '找不到 Grok Build (Cursor) CLI（grok / cursor-agent / agent）。请先安装，或在 设置 → 行动模式 中指定可执行文件路径。',
      args: ['-p', '--output-format', 'stream-json', '--stream-partial-output', ...cursorModeArgs, ...(options.model ? ['--model', String(options.model)] : []), effectivePrompt],
      stdin: false,
      shell: false,
      env: options.apiKey ? { CURSOR_API_KEY: String(options.apiKey) } : undefined,
    },
  };
  const definition = definitions[runner];
  if (!definition) throw new Error('不支持的行动执行器');
  if (!definition.command) throw new Error(definition.missingMessage || `找不到 ${runner} CLI`);
  try { return await new Promise((resolve, reject) => {
    const child = spawn(definition.command, definition.args, { cwd: resolvedWorkspace, windowsHide: true, shell: definition.shell ?? process.platform === 'win32', stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...(definition.env || {}), FORCE_COLOR: '0', NO_COLOR: '1' } });
    hooks.onChild?.(child);
    let stdout = '', stderr = '';
    if (definition.stdin) child.stdin.end(effectivePrompt); else child.stdin.end();
    const decoder = createAgentEventDecoder(hooks);
    child.stdout.on('data', (chunk) => { const text = chunk.toString(); decoder.push(text); if (stdout.length < 2_000_000) stdout += text; });
    child.stderr.on('data', (chunk) => { const text = chunk.toString(); hooks.onEvent?.('stderr', text); if (stderr.length < 40_000) stderr += text; });
    child.on('error', (error) => reject(new Error(`${definition.command} 无法启动：${error.message}`)));
    child.on('close', (code) => {
      decoder.flush();
      if (code === 0) {
        let streamedText = '';
        const messages = [];
        for (const line of stdout.split(/\r?\n/).filter(Boolean)) {
          try {
            const event = JSON.parse(line);
            if (event.event === 'result' && event.result?.response) {
              messages.push(String(event.result.response));
              continue;
            }
            if (event.event === 'step_update' && event.step_update?.step_type === 'agent_response' && event.step_update.text_delta) {
              streamedText += String(event.step_update.text_delta);
              continue;
            }
            const text = typeof event.result === 'string'
              ? event.result
              : event.result?.response || event.message?.content?.map?.(harnessText).join('\n') || event.message?.text || event.text || '';
            if (text) messages.push(String(text));
          } catch {}
        }
        resolve({ output: messages.at(-1) || streamedText.trim() || stdout.trim() || `${runner} 已完成任务。`, terminal: [stdout, stderr].filter(Boolean).join('\n').slice(-80_000) });
      }
      else {
        const transcript = [stdout, stderr].filter(Boolean).join('\n');
        if (runner === 'claude' && /not logged in|please run\s+\/login/i.test(transcript)) reject(new Error('Claude Code 尚未登录。请先在终端运行 claude，并在 Claude Code 中执行 /login 完成授权；随后回到 Wendaflow 重试。'));
        else if (runner === 'cursor' && /authentication required|agent login|CURSOR_API_KEY|not logged in/i.test(transcript)) reject(new Error('Grok Build (Cursor) 尚未登录。请先在终端运行 agent login（或 grok login）完成登录，或在 设置 → 行动模式 中填写 API 密钥。'));
        else if (runner === 'antigravity' && /not logged in|unauthorized|authentication|sign in/i.test(transcript)) reject(new Error('Antigravity CLI 尚未登录。请先在终端运行 agy 完成登录后重试。'));
        else reject(new Error(stderr.trim() || `${definition.command} 退出码 ${code}`));
      }
    });
  }); } finally { if (tempDir) await rm(tempDir, { recursive: true, force: true }); }
}

async function gitWorkspaceState(workspace) {
  const cwd = path.resolve(workspace || process.cwd());
  const run = (args) => new Promise((resolve) => {
    const child = spawn('git', args, { cwd, windowsHide: true, shell: false });
    let output = '';
    child.stdout.on('data', (chunk) => { if (output.length < 1_000_000) output += chunk; });
    child.on('error', () => resolve(''));
    child.on('close', () => resolve(output.trim()));
  });
  return { status: await run(['status', '--short']), diff: await run(['diff', '--no-ext-diff', '--']), stagedDiff: await run(['diff', '--cached', '--no-ext-diff', '--']) };
}

function artifactMime(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.zip': 'application/zip' })[extension] || 'application/octet-stream';
}

async function collectRecentArtifacts(root, startedAt, add) {
  const started = new Date(startedAt || 0).getTime() - 2_000;
  const accepted = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.pdf', '.pptx', '.docx', '.xlsx', '.zip', '.txt', '.md', '.json', '.js', '.jsx', '.ts', '.tsx', '.css', '.html']);
  const walk = async (directory, depth = 0) => {
    if (depth > 4) return;
    let entries = [];
    try { entries = await readdir(directory, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.wonderful') continue;
      const candidate = path.join(directory, entry.name);
      if (entry.isDirectory()) { await walk(candidate, depth + 1); continue; }
      if (!entry.isFile() || !accepted.has(path.extname(entry.name).toLowerCase())) continue;
      try { if ((await stat(candidate)).mtimeMs >= started) add(candidate, '本次生成'); } catch {}
    }
  };
  await walk(root);
}

async function collectJobArtifacts(workspace, after = {}, output = '', startedAt = null) {
  const root = path.resolve(workspace || process.cwd());
  const candidates = new Map();
  const add = (candidate, state) => {
    if (!candidate) return;
    const cleaned = String(candidate).trim().replace(/^["'`]+|["'`。；，,]+$/g, '');
    const absolute = path.isAbsolute(cleaned) ? path.resolve(cleaned) : path.resolve(root, cleaned);
    if (absolute === root || !absolute.startsWith(`${root}${path.sep}`)) return;
    candidates.set(absolute, state);
  };
  for (const line of String(after.status || '').split(/\r?\n/)) {
    const match = line.match(/^(.{1,2})\s+(.+)$/);
    if (match) add(match[2].split(' -> ').at(-1), match[1].includes('?') || match[1].includes('A') ? '新增文件' : match[1].includes('D') ? '已删除' : '已修改');
  }
  const pathPattern = /(?:[A-Za-z]:[\\/]|\.?(?:[\\/]))[^\r\n<>|*?"']+?\.(?:png|jpe?g|webp|gif|svg|pdf|pptx|docx|xlsx|zip|txt|md|json|js|jsx|ts|tsx|css|html)/gi;
  for (const match of String(output).matchAll(pathPattern)) add(match[0], '生成文件');
  // CLI agents often report only a filename (“已保存为 xxx.md”) rather than
  // an absolute path. Probe these names inside the approved workspace.
  const bareFilePattern = /(?:^|[\s“”"'：:（(])([^\\/\r\n<>|*?"']+?\.(?:png|jpe?g|webp|gif|svg|pdf|pptx|docx|xlsx|zip|txt|md|json|js|jsx|ts|tsx|css|html))(?:[\s，,。；;）)]|$)/gi;
  for (const match of String(output).matchAll(bareFilePattern)) add(match[1], '生成文件');
  await collectRecentArtifacts(root, startedAt, add);
  const artifacts = [];
  const runStart = new Date(startedAt || 0).getTime() - 2_000;
  for (const [filePath, state] of candidates) {
    try {
      const info = await stat(filePath);
      if (!info.isFile()) continue;
      // A file merely named in the answer is not an output unless it was written during this run.
      if (state === '生成文件' && info.mtimeMs < runStart) continue;
      const type = artifactMime(filePath);
      artifacts.push({ path: filePath, name: path.basename(filePath), size: info.size, type, image: type.startsWith('image/'), state });
    } catch {}
  }
  return artifacts.slice(0, 24);
}

// Per-run workspace snapshots live in the temp dir: jobs only exist in memory, so they never outlive the server.
const SNAPSHOT_ROOT = path.join(DATA_ROOT, 'data', 'agent-snapshots');
// Each action run is also written to disk, so its record, its file changes and their undo survive a
// backend restart. A run that was still going when the backend stopped comes back as interrupted.
const JOB_DIR = path.join(DATA_ROOT, 'data', 'agent-jobs');
const JOB_ID = /^job-\d+-[a-z0-9]+$/;
async function persistJob(job) {
  try {
    await mkdir(JOB_DIR, { recursive: true });
    const { child, control, abort, pendingRaw, ...plain } = job;
    // The snapshot's file list is a Map; store it as entries.
    const snapshot = plain.snapshot ? { ...plain.snapshot, base: plain.snapshot.base instanceof Map ? [...plain.snapshot.base] : plain.snapshot.base } : plain.snapshot;
    await writeFile(path.join(JOB_DIR, `${job.id}.json`), JSON.stringify({ ...plain, snapshot, pending: [] }));
  } catch (error) { console.error('Could not save the action run record', error.message); }
}
async function getJob(id) {
  if (agentJobs.has(id)) return agentJobs.get(id);
  if (!JOB_ID.test(String(id || ''))) return null;
  try {
    const job = JSON.parse(await readFile(path.join(JOB_DIR, `${id}.json`), 'utf8'));
    if (job.status === 'running') { job.status = 'failed'; job.error = '后端重启时这个任务还在运行，已中断'; job.completedAt = job.completedAt || new Date().toISOString(); }
    if (job.snapshot && Array.isArray(job.snapshot.base)) job.snapshot.base = new Map(job.snapshot.base);
    if (job.snapshot?.dir) { try { await stat(job.snapshot.dir); } catch { job.snapshot = null; if (job.changes) { job.changes.available = false; job.changes.reason = 'expired'; } } }
    job.pending = [];
    agentJobs.set(id, job);
    return job;
  } catch { return null; }
}
// Old records (30 days) go; snapshots beyond the newest few go too, like they do while running.
async function pruneJobFiles() {
  try {
    const now = Date.now();
    for (const name of await readdir(JOB_DIR)) {
      const file = path.join(JOB_DIR, name);
      try { if (now - (await stat(file)).mtimeMs > 30 * 86_400_000) await rm(file, { force: true }); } catch {}
    }
  } catch {}
}
void pruneJobFiles();
// Snapshots now outlive a restart (their runs are on disk too); only the oldest beyond the usual cap go.
void (async () => {
  try {
    const entries = await Promise.all((await readdir(SNAPSHOT_ROOT)).map(async (name) => ({ name, at: (await stat(path.join(SNAPSHOT_ROOT, name)).catch(() => ({ mtimeMs: 0 }))).mtimeMs })));
    for (const old of entries.sort((a, b) => b.at - a.at).slice(MAX_KEPT_SNAPSHOTS * 2)) await rm(path.join(SNAPSHOT_ROOT, old.name), { recursive: true, force: true });
  } catch {}
})();
const MAX_KEPT_SNAPSHOTS = 12;
const SCRATCH_ROOT = path.join(os.tmpdir(), 'wendaflow-scratch');
async function ensureScratchRoot() {
  await mkdir(SCRATCH_ROOT, { recursive: true });
  return SCRATCH_ROOT;
}
async function createScratchWorkspace(jobId) {
  const dir = path.join(SCRATCH_ROOT, jobId);
  await mkdir(dir, { recursive: true });
  return dir;
}
void (async () => {
  try {
    const entries = await Promise.all((await readdir(SCRATCH_ROOT)).map(async (name) => ({ name, at: (await stat(path.join(SCRATCH_ROOT, name)).catch(() => ({ mtimeMs: 0 }))).mtimeMs })));
    for (const old of entries.sort((a, b) => b.at - a.at).slice(24)) await rm(path.join(SCRATCH_ROOT, old.name), { recursive: true, force: true });
  } catch {}
})();
async function startJobSnapshot(job, workspace) {
  try {
    const snapshot = await takeSnapshot(workspace, path.join(SNAPSHOT_ROOT, job.id));
    if (snapshot.ok) { job.snapshot = snapshot; touchJob(job); return true; }
    job.changes = { available: false, reason: snapshot.reason, files: [] }; touchJob(job);
  } catch (error) { job.changes = { available: false, reason: error.message, files: [] }; touchJob(job); }
  return false;
}
async function releaseJobFiles(job) {
  if (job.snapshot) { await removeSnapshot(job.snapshot.dir); job.snapshot = null; }
  if (job.isolated?.copy) await removeSnapshot(path.dirname(job.isolated.copy));
}
async function finalizeJobChanges(job) {
  if (!job.snapshot || job.changes) return;
  try {
    const { files, truncated } = await diffSnapshot(job.snapshot);
    job.changes = { available: true, files, truncated, rolledBack: [] };
    if (!files.length) await releaseJobFiles(job);
    const kept = [...agentJobs.values()].filter((item) => item.snapshot);
    for (const old of kept.slice(0, Math.max(0, kept.length - MAX_KEPT_SNAPSHOTS))) { await releaseJobFiles(old); if (old.changes) old.changes.available = false; if (old.changes) old.changes.reason = 'expired'; touchJob(old); }
    touchJob(job);
  } catch (error) { job.changes = { available: false, reason: error.message, files: [] }; touchJob(job); }
}

function touchJob(job) { if (job) job.rev = (job.rev || 0) + 1; }

function addJobNote(job, text) { job.events.push({ id: job.events.length + 1, type: 'status', text, at: new Date().toISOString() }); touchJob(job); }

function publicJob(job) {
  return { id: job.id, rev: job.rev || 0, runner: job.runner, status: job.status, startedAt: job.startedAt, completedAt: job.completedAt, events: job.events.slice(-240), terminal: job.terminal || '', sessionId: job.sessionId || '', pending: job.pending || [], canSteer: !!job.control?.steer && job.status === 'running', changes: job.changes || null, usage: job.usage || null, extensionStatus: job.extensionStatus || null, extensionWidgets: job.extensionWidgets || null, isolated: !!job.isolated, noWorkspace: !!job.noWorkspace, output: job.output, error: job.error, before: job.before, after: job.after, artifacts: (job.artifacts || []).map((item, index) => ({ id: `${job.id}-${index}`, name: item.name, size: item.size, type: item.type, image: item.image, state: item.state, localPath: item.path, url: `http://${HOST}:${PORT}/agent/artifact?job=${encodeURIComponent(job.id)}&index=${index}` })) };
}

const personalCloud=process.env.WENDAFLOW_CLOUD_DIR?cloudApi({root:process.env.WENDAFLOW_CLOUD_DIR,origin:process.env.WENDAFLOW_PUBLIC_ORIGIN,secure:process.env.WENDAFLOW_CLOUD_INSECURE!=='1'}):null;
// The desktop app syncs through the hosted personal cloud (WENDAFLOW_CLOUD_REMOTE=off turns this off).
const CLOUD_REMOTE=process.env.WENDAFLOW_CLOUD_REMOTE||'https://wendaflow.qnjyxh.xyz/api';
const cloudRemote=!PUBLIC_WEB&&!personalCloud&&CLOUD_REMOTE!=='off'?cloudRelay({remote:CLOUD_REMOTE,sessionFile:path.join(DATA_ROOT,'cloud-session.json')}):null;
// Linux desktop app with a Chrome-family browser: the window is that browser's, and this process serves its page.
const browserWindow = DESKTOP && process.env.WENDAFLOW_BROWSER ? desktopBrowser({
  command: process.env.WENDAFLOW_BROWSER, dir: process.env.WENDAFLOW_BROWSER_DIR, ui: process.env.WENDAFLOW_UI, port: PORT,
  script: await readFile(new URL('./desktop-page.js', import.meta.url), 'utf8'),
  openExternal: openWithSystemApplication, onClosed: (code) => shutdown(code),
}) : null;
const server = http.createServer(async (req, res) => {
  if (DESKTOP && !desktopRequestAllowed(req, PORT)) { reply(res, 403, { error: 'Origin not allowed' }); return; }
  if (browserWindow && await browserWindow.handle(req, res, readJson, reply)) return;
  if(personalCloud && await personalCloud.handle(req,res))return;
  if(cloudRemote && await cloudRemote.handle(req,res))return;
  if(PUBLIC_WEB){
    if(req.headers.origin && req.headers.origin !== process.env.WENDAFLOW_PUBLIC_ORIGIN){reply(res,403,{error:'Origin not allowed'});return;}
    if(!publicRequestAllowed(req.method,req.url)){reply(res,403,{error:'此功能仅限本机版本；公开版不提供服务器文件或命令执行。'});return;}
    if(req.method==='POST' && !String(req.headers['content-type']||'').startsWith('application/json')){reply(res,415,{error:'JSON required'});return;}
  }
  if (agentApi && await agentApi.handle(req, res)) return;
  if (req.method === 'OPTIONS') { res.writeHead(204, allowedHeaders); res.end(); return; }
  if (req.method === 'GET' && req.url === '/health') { reply(res, 200, { ok: true, service: 'branchspace-local-proxy' }); return; }
  const pluginRoute = plugins.route(req.method, req.url);
  if (pluginRoute) {
    // Optional plugins (e.g. the ComfyUI proxy) answer 403 until enabled in Settings → Plugins.
    if (!pluginRoute.apply) { reply(res, pluginRoute.status, pluginRoute.body); return; }
    try { reply(res, 200, await pluginRoute.apply(await readJson(req, 16_000_000))); }
    catch (error) { reply(res, error.status || 500, { error: error.message || String(error) }); }
    return;
  }
  if (req.method === 'GET' && req.url === '/canvases') {
    try {
      await mkdir(CANVAS_DIR, { recursive: true });
      const files = (await readdir(CANVAS_DIR)).filter((name) => name.endsWith('.wdf'));
      const canvases = [];
      for (const file of files) {
        try {
          const item = JSON.parse(await readFile(path.join(CANVAS_DIR, file), 'utf8'));
          canvases.push({ id: item.canvas?.id || file.slice(0, -4), name: item.canvas?.name || '未命名画布', createdAt: item.canvas?.createdAt, updatedAt: item.canvas?.updatedAt, nodeCount: item.nodes?.length || 0, restoredAt:item.canvas?.restoredAt,restoredFrom:item.canvas?.restoredFrom, cloud: item.canvas?.cloud || null });
        } catch {}
      }
      canvases.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      reply(res, 200, { canvases });
    } catch (error) { reply(res, 500, { error: error.message }); }
    return;
  }
  if (req.method === 'GET' && req.url?.startsWith('/canvases/open?')) {
    try {
      const id = new URL(req.url, `http://${HOST}`).searchParams.get('id');
      if (!/^[a-zA-Z0-9_-]+$/.test(id || '')) throw new Error('画布 ID 无效');
      const payload = JSON.parse(await readFile(path.join(CANVAS_DIR, `${id}.wdf`), 'utf8'));
      reply(res, 200, await hydrateCanvasAttachments(payload, id));
    } catch (error) { reply(res, 404, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/canvases/save') {
    try {
      // WDF archives may embed images, presentations and PDFs as base64. The
      // browser cache no longer carries these payloads, but explicit local
      // saves must accept realistically sized projects.
      const payload = await readJson(req, 1_000_000_000);
      const id = payload.canvas?.id;
      if (!/^[a-zA-Z0-9_-]+$/.test(id || '')) throw new Error('画布 ID 无效');
      await mkdir(CANVAS_DIR, { recursive: true });
      // WDF is deliberately self-contained so moving one file between devices
      // preserves nodes, layout and every attachment. IndexedDB is only the
      // browser's working cache and is not part of the portable file format.
      // With the agent link on, a save that missed some agent edits gets them merged back in.
      const outcome = agentApi ? await agentApi.hub.browserSave(payload) : await canvasFiles.save(payload);
      // Preserve legacy split assets referenced by historical versions.
      reply(res, 200, { ok: true, ...(outcome?.revision != null ? { agentRev: outcome.revision } : {}) });
    } catch (error) { reply(res, error instanceof ConflictError ? 409 : 400, { error: error.message, ...(error instanceof ConflictError ? { conflict: true } : {}) }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/canvases/delete') {
    try {
      const { id } = await readJson(req);
      if (!/^[a-zA-Z0-9_-]+$/.test(id || '')) throw new Error('画布 ID 无效');
      const token = await canvasFiles.trash(id,payload=>hydrateCanvasAttachments(payload,id));
      reply(res, 200, { ok: true, token });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'GET' && req.url === '/canvases/trash') {
    try { reply(res,200,{canvases:await canvasFiles.listTrash()}); } catch(error) { reply(res,500,{error:error.message}); } return;
  }
  if (req.method === 'POST' && req.url === '/canvases/restore') {
    try { const {token}=await readJson(req);reply(res,200,{canvas:await canvasFiles.restore(token)}); } catch(error) {reply(res,400,{error:error.message});} return;
  }
  if (req.method === 'POST' && req.url === '/pick-directory') {
    if (!['win32', 'darwin'].includes(process.platform)) {
      // Linux has no built-in dialog: use zenity or kdialog when installed.
      const title = '选择 Wendaflow 行动工作目录';
      const pickers = [['zenity', ['--file-selection', '--directory', `--title=${title}`]], ['kdialog', ['--getexistingdirectory', os.homedir(), '--title', title]]];
      for (const [command, args] of pickers) {
        const outcome = await new Promise((resolve) => {
          const child = spawn(command, args, { shell: false });
          let output = '';
          child.stdout.on('data', (chunk) => { output += chunk; });
          child.on('error', () => resolve(null));
          child.on('close', (code) => resolve(code === 0 ? output.trim() : ''));
        });
        if (outcome !== null) { reply(res, 200, { path: outcome }); return; }
      }
      reply(res, 400, { error: '系统里没有 zenity 或 kdialog，无法弹出选择窗口。请在下方直接输入文件夹路径。' });
      return;
    }
    const isMac = process.platform === 'darwin';
    const script = "Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='选择 Wendaflow 行动工作目录'; if($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK){[Console]::OutputEncoding=[Text.Encoding]::UTF8; Write-Output $d.SelectedPath}";
    // Native dialogs avoid a console flash on Windows and use Finder on macOS.
    const child = isMac
      ? spawn('osascript', ['-e', 'POSIX path of (choose folder with prompt "选择 Wendaflow 行动工作目录")'], { shell: false })
      : spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', script], { windowsHide: true, shell: false });
    let output = '', error = '';
    child.stdout.on('data', (chunk) => { output += chunk; }); child.stderr.on('data', (chunk) => { error += chunk; });
    child.on('close', (code) => code === 0 ? reply(res, 200, { path: output.trim() }) : reply(res, 400, { error: error.trim() || '目录选择已取消' }));
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/pi/login-terminal') {
    // Google AI Ultra may only be signed in to from Pi's own interface (see src/agents/pi-login.mjs), so open
    // a terminal on this computer running Pi for it.
    try {
      const { command = '' } = await readJson(req);
      const pi = await resolveAgentCommand(command, 'pi');
      if (!pi) throw new Error('找不到 Pi');
      const launched = await openTerminalWith(runsBundledScript(pi) ? `"${pi}" "${BUNDLED_PI_CLI}"` : pi);
      if (!launched) throw new Error('没找到可以打开的终端程序。请自己打开终端，运行 pi 后输入 /login。');
      reply(res, 200, { ok: true, terminal: launched });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url?.startsWith('/agents/pi/auth/')) {
    // Accounts are for Wendaflow's own page only, not for any website open in the same browser.
    const origin = req.headers.origin;
    const sameHost = () => { try { return new URL(origin).host === req.headers.host; } catch { return false; } };
    if (origin && !sameHost() && (origin === 'null' || !isLocalOrigin(origin))) { reply(res, 403, { error: 'Origin not allowed' }); return; }
    const action = req.url.slice('/agents/pi/auth/'.length);
    if (!Object.hasOwn(piAuthActions, action)) { reply(res, 404, { error: 'Not found' }); return; }
    try { reply(res, 200, await piAuthActions[action](await readJson(req))); } catch (error) { reply(res, error.status || 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/pi/usage') {
    try { const { days = 30 } = await readJson(req); reply(res, 200, await piUsage({ days: Math.min(365, Math.max(1, Number(days) || 30)) })); } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/pi/fork-points') {
    try {
      const { sessionId = '', cwd = '', command = '' } = await readJson(req);
      const session = piToken(sessionId);
      if (!session) throw new Error('这张卡片没有保存 Pi 会话');
      const folder = String(cwd || defaultWorkspace).trim();
      const targetDir = folder ? await validateDirectory(folder) : await ensureScratchRoot();
      const answers = await piRpcQuery(command, [], [{ id: 'points', type: 'get_fork_messages' }, { id: 'tree', type: 'get_tree' }], 30_000, targetDir, (await findPiSessionFile(session)) || session);
      const record = answers.get('points'), tree = answers.get('tree');
      if (!record?.success) throw new Error(record?.error || '读不到这个会话');
      const points = (record.data?.messages || []).map((item) => ({ entryId: String(item.entryId || ''), text: String(item.text || '').slice(0, 4000) })).filter((item) => item.entryId);
      reply(res, 200, { points, tree: tree?.success ? summarizePiTree(tree.data?.tree, tree.data?.leafId, points.map((item) => item.entryId)) : null });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/pi/providers') {
    try { const { profiles = [], preferred = '' } = await readJson(req); piCommandCache.clear(); reply(res, 200, { providers: await setWendaflowPiProfiles(profiles, preferred) }); } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/pi/models') {
    try { const { command = '' } = await readJson(req); reply(res, 200, await piModels(command)); } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/allow-rules') {
    reply(res, 200, { rules: Object.fromEntries([...allowRules].map(([folder, rules]) => [folder, rules.map((rule, index) => ({ index, ...rule }))])) });
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/allow-rules/remove') {
    try {
      const { workspace, index } = await readJson(req);
      const rules = allowRules.get(String(workspace)) || [];
      if (!Number.isInteger(index) || index < 0 || index >= rules.length) throw new Error('找不到这条规则');
      const next = rules.filter((_, at) => at !== index);
      if (next.length) allowRules.set(String(workspace), next); else allowRules.delete(String(workspace));
      await saveAgentConfig();
      reply(res, 200, { rules: Object.fromEntries([...allowRules].map(([folder, list]) => [folder, list.map((rule, at) => ({ index: at, ...rule }))])) });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/project-instructions') {
    try {
      const { cwd = '', noWorkspace = false } = await readJson(req);
      const folder = noWorkspace === true ? '' : String(cwd || defaultWorkspace).trim();
      if (!folder) { reply(res, 200, { files: [] }); return; }
      await validateDirectory(folder);
      reply(res, 200, { files: await projectInstructions(folder) });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/pi/commands') {
    try {
      const { command = '', cwd = '', noWorkspace = false } = await readJson(req);
      const folder = noWorkspace === true ? '' : String(cwd || defaultWorkspace).trim();
      const targetDir = folder ? await validateDirectory(folder) : await ensureScratchRoot();
      reply(res, 200, { commands: await piCommands(command, targetDir) });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/files') {
    try {
      const { cwd = '', query = '', noWorkspace = false } = await readJson(req);
      const folder = noWorkspace === true ? '' : String(cwd || defaultWorkspace).trim();
      if (!folder) { reply(res, 200, { files: [] }); return; }
      await validateDirectory(folder);
      reply(res, 200, { files: await listWorkspaceFiles(folder, String(query), 30) });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/pi/sessions') {
    try { const { cwd = '', query = '' } = await readJson(req); reply(res, 200, { sessions: await listPiSessions({ cwd: String(cwd), query: String(query), limit: 60 }) }); } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/pi/session') {
    try { const { id } = await readJson(req); reply(res, 200, await readPiSession(String(id))); } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/pi/manage') {
    try {
      const output = await managePi(await readJson(req));
      // Anything Pi loads at start may have changed.
      clearPiCaches();
      reply(res, 200, { output, resources: await piResources() });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/pi/resources') {
    try { reply(res, 200, await piResources()); } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/pi/thinking') {
    try { const { command = '', provider = '', model = '' } = await readJson(req); reply(res, 200, { levels: await piThinkingLevels(command, provider, model) }); } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/config') {
    try {
      const body = await readJson(req);
      if (typeof body.defaultWorkspace === 'string') {
        defaultWorkspace = body.defaultWorkspace.trim() ? await validateDirectory(body.defaultWorkspace) : '';
        await saveAgentConfig();
      }
      reply(res, 200, { defaultWorkspace, programDir: process.cwd() });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/detect') {
    try { const body = await readJson(req); reply(res, 200, await detectAgents(body)); } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/models') {
    try { const body = await readJson(req); reply(res, 200, await listAgentModels(body)); } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/resolve-directory') {
    try {
      const { path: typed = '' } = await readJson(req);
      reply(res, 200, { path: await validateDirectory(typed) });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/open-directory') {
    try {
      const { workspace = '' } = await readJson(req);
      const raw = String(workspace || defaultWorkspace).trim();
      if (!raw) throw new Error('当前未指定工作目录');
      const target = await validateDirectory(raw);
      openWithSystemApplication(target);
      reply(res, 200, { ok: true });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agent/start') {
    try {
      const { runner = 'codex', prompt, images = [], files = [], workspace: requestedWorkspace, noWorkspace = false, options = {}, isolate = false, piProviders = null } = await readJson(req, 90_000_000);
      if (runner === 'pi' && piProviders && Array.isArray(piProviders.profiles)) await setWendaflowPiProfiles(piProviders.profiles, piProviders.preferred);
      const explicitNone = noWorkspace === true;
      const realWorkspace = explicitNone ? '' : (typeof requestedWorkspace === 'string' && requestedWorkspace.trim() ? requestedWorkspace.trim() : defaultWorkspace);
      const hasWorkspace = Boolean(realWorkspace);
      if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('任务内容不能为空');
      const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const job = { id, rev: 1, runner, realWorkspace, noWorkspace: !hasWorkspace, isolated: hasWorkspace && isolate === true ? { workspace: realWorkspace, copy: path.join(SNAPSHOT_ROOT, `iso-${id}`, 'ws') } : null, status: 'running', startedAt: new Date().toISOString(), events: [{ id: 1, type: 'status', text: `${runner} 已启动`, at: new Date().toISOString() }], terminal: '', output: '', error: null, child: null, abort: null };
      agentJobs.set(id, job);
      void persistJob(job);
      reply(res, 202, publicJob(job));
      void (async () => {
        const addEvent = (type, text) => { const clean = String(text); job.events.push({ id: job.events.length + 1, type, text: clean.slice(-12000), at: new Date().toISOString() }); job.terminal = `${job.terminal || ''}${clean}`.slice(-180000); touchJob(job); };
        // A streamed entry (text, thinking, one tool call) grows in place instead of adding a row per chunk.
        const eventByKey = new Map();
        const updateEvent = (key, type, text, { final = false, meta = null } = {}) => {
          const clean = String(text).slice(-12000);
          const existing = eventByKey.get(key);
          if (existing) { existing.text = clean; existing.at = new Date().toISOString(); if (meta) existing.meta = meta; }
          else { const event = { id: job.events.length + 1, type, text: clean, at: new Date().toISOString(), ...(meta ? { meta } : {}) }; job.events.push(event); eventByKey.set(key, event); }
          if (final) job.terminal = `${job.terminal || ''}${clean}\n`.slice(-180000);
          touchJob(job);
        };
        const onPending = (action, entry, approved) => {
          if (action === 'add' && entry.kind && entry.kind !== 'approval') {
            job.pending = [...(job.pending || []), entry];
            addEvent('status', `等待你回答：${entry.title || entry.tool}`);
          } else if (action === 'add') {
            const { raw, ...shown } = entry;
            const suggestion = hasWorkspace ? suggestRule(entry.tool, raw, workspace) : null;
            job.pending = [...(job.pending || []), { ...shown, ...(suggestion ? { suggestion: { label: suggestion.label, kind: suggestion.kind } } : {}) }];
            (job.pendingRaw ||= new Map()).set(entry.id, suggestion);
            addEvent('status', `等待你批准：${entry.tool}`);
            if (hasWorkspace && matchesRule(allowRules.get(realWorkspace), entry.tool, raw, workspace)) { addEvent('status', '符合你保存的“以后都允许”规则，已自动批准'); job.control?.respond?.(entry.id, true); }
          }
          else { const asked = (job.pending || []).find((item) => item.id === entry.id); job.pending = (job.pending || []).filter((item) => item.id !== entry.id); addEvent('status', asked?.kind && asked.kind !== 'approval' ? (approved ? '已回答' : '已取消') : approved ? '已批准' : '已拒绝'); }
          touchJob(job);
        };
        // Without a working folder, run inside an empty per-job scratch directory in os.tmpdir()
        // so agents never see or modify Wendaflow's program folder or unrelated git repositories.
        let workspace = job.isolated ? job.isolated.copy : realWorkspace;
        try {
          if (!hasWorkspace) {
            workspace = await createScratchWorkspace(id);
            addEvent('status', '未指定工作目录，本次在独立空白空间运行');
          } else if (job.isolated) {
            const copied = await copyWorkspace(realWorkspace, workspace);
            if (!copied.ok) throw new Error('工作目录太大，无法在隔离副本中运行；请缩小目录，或关闭“并排对比”。');
            addEvent('status', '已复制工作目录，本次在隔离副本中运行，不会改动原目录，直到你选择采用结果');
          }
          if (hasWorkspace) {
            job.before = await gitWorkspaceState(workspace);
            addEvent('status', '已记录执行前的工作区状态');
            if (await startJobSnapshot(job, workspace)) addEvent('status', '已为本次运行建立文件快照，可随时查看改动或撤销');
          }
          const hooks = { onChild: (child) => { job.child = child; }, onAbort: (abort) => { job.abort = abort; }, onEvent: addEvent, onEventUpdate: updateEvent, onUsage: (usage) => { job.usage = usage; touchJob(job); }, onPending, onExtensionStatus: (key, value) => { const next = { ...(job.extensionStatus || {}) }; if (value) next[key] = value; else delete next[key]; job.extensionStatus = next; touchJob(job); }, onExtensionWidget: (key, lines) => { const next = { ...(job.extensionWidgets || {}) }; if (lines.length) next[key] = lines; else delete next[key]; job.extensionWidgets = next; touchJob(job); }, onControl: (control) => { job.control = control; touchJob(job); } };
          addEvent('config', `执行配置：${JSON.stringify(options)}`);
          const safeImages = Array.isArray(images) ? images : [], safeFiles = Array.isArray(files) ? files : [];
          const taskPrompt = hasWorkspace ? await expandMentions(prompt.trim(), workspace) : prompt.trim();
          if (taskPrompt !== prompt.trim()) addEvent('status', '已附上任务里 @ 引用的文件内容');
          const result = runner === 'codex' ? await runCodex(taskPrompt, safeImages, safeFiles, workspace, hooks, options) : await runCliAgent(runner, taskPrompt, safeImages, safeFiles, workspace, hooks, options);
          if (job.status === 'stopped') { await finalizeJobChanges(job); return; }
          await finalizeJobChanges(job);
          job.output = result.output; job.terminal = result.terminal; job.sessionId = result.sessionId || ''; job.after = hasWorkspace ? await gitWorkspaceState(workspace) : null; job.artifacts = await collectJobArtifacts(workspace, job.after || {}, result.output, job.startedAt); job.status = 'done'; job.completedAt = new Date().toISOString(); addEvent('result', result.output); addEvent('status', '执行完成');
        } catch (error) {
          if (job.status === 'stopped') { await finalizeJobChanges(job); return; }
          await finalizeJobChanges(job);
          job.status = 'failed'; job.error = error.message; job.completedAt = new Date().toISOString(); addEvent('error', error.message);
        } finally { job.child = null; job.control = null; job.pending = []; touchJob(job); void persistJob(job); }
      })();
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agent/changes/diff') {
    try {
      const { job: jobId, path: rel } = await readJson(req);
      const job = (await getJob(jobId));
      if (!job?.snapshot || !job.changes?.files?.some((item) => item.path === rel)) throw new Error('找不到这次改动的快照（可能已过期）');
      reply(res, 200, await fileDiff(job.snapshot, rel));
    } catch (error) { reply(res, 404, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agent/changes/rollback') {
    try {
      const { job: jobId, paths, force = false } = await readJson(req);
      const job = (await getJob(jobId));
      if (!job?.snapshot || !job.changes?.available) throw new Error('找不到这次改动的快照（可能已过期）');
      if (job.status === 'running') throw new Error('任务还在运行，请先停止再撤销');
      if (job.isolated) throw new Error('这次是在隔离副本里运行的，原目录没有被改动，无需撤销');
      const only = Array.isArray(paths) && paths.length ? paths.map(String) : null;
      const result = await rollbackFiles(job.snapshot, job.changes.files, only, { force: force === true });
      const { files, truncated } = await diffSnapshot(job.snapshot);
      job.changes = { ...job.changes, files, truncated, rolledBack: [...(job.changes.rolledBack || []), ...result.restored] };
      addJobNote(job, `已撤销 ${result.restored.length} 个文件的改动${result.skipped.length ? `，${result.skipped.length} 个因之后又被修改而跳过` : ''}`);
      void persistJob(job);
      reply(res, 200, { ...result, job: publicJob(job) });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agent/changes/apply') {
    try {
      const { job: jobId, paths, force = false } = await readJson(req);
      const job = (await getJob(jobId));
      if (!job?.isolated || !job.snapshot || !job.changes?.available) throw new Error('找不到这次隔离运行的结果（可能已过期）');
      if (job.status === 'running') throw new Error('任务还在运行');
      const only = Array.isArray(paths) && paths.length ? paths.map(String) : null;
      const result = await applyChanges(job.snapshot, job.isolated.workspace, job.changes.files, only, { force: force === true });
      job.changes = { ...job.changes, applied: [...new Set([...(job.changes.applied || []), ...result.applied])] };
      addJobNote(job, `已把 ${result.applied.length} 个文件的改动应用到工作目录${result.skipped.length ? `，${result.skipped.length} 个因工作目录里又被修改而跳过` : ''}`);
      void persistJob(job);
      reply(res, 200, { ...result, job: publicJob(job) });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agent/changes/discard') {
    try {
      const { job: jobId } = await readJson(req);
      const job = (await getJob(jobId));
      if (!job?.isolated) throw new Error('找不到这次隔离运行');
      if (job.status === 'running') throw new Error('任务还在运行，请先停止');
      await releaseJobFiles(job);
      job.changes = { ...(job.changes || {}), available: false, reason: 'discarded', files: [] };
      addJobNote(job, '已丢弃这次隔离运行的结果');
      void persistJob(job);
      reply(res, 200, { job: publicJob(job) });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'GET' && req.url?.startsWith('/agent/stream?')) {
    // Server-sent events for one run: the card follows streaming text, tool calls and approval requests
    // as they happen instead of polling. The run is checked in-process every 80 ms and sent only when its
    // visible state changed; the stream ends with the run.
    const id = new URL(req.url, 'http://local').searchParams.get('id');
    const job = await getJob(id);
    if (!job) { reply(res, 404, { error: '找不到任务' }); return; }
    res.writeHead(200, { ...allowedHeaders, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    let last = '', closed = false;
    const push = () => {
      if (closed) return;
      const now = `${job.rev || 0}:${job.status}`;
      if (now !== last) { last = now; res.write(`data: ${JSON.stringify(publicJob(job))}\n\n`); }
      if (job.status !== 'running') { closed = true; clearInterval(timer); clearInterval(ping); res.end(); }
    };
    const timer = setInterval(push, 80);
    const ping = setInterval(() => { if (!closed) res.write(': ping\n\n'); }, 15_000);
    req.on('close', () => { closed = true; clearInterval(timer); clearInterval(ping); });
    push();
    return;
  }
  if (req.method === 'GET' && req.url?.startsWith('/agent/status?')) {
    const id = new URL(req.url, `http://${HOST}`).searchParams.get('id');
    const job = (await getJob(id)); reply(res, job ? 200 : 404, job ? publicJob(job) : { error: '找不到任务' }); return;
  }
  if (req.method === 'GET' && req.url?.startsWith('/agent/artifact?')) {
    try {
      const url = new URL(req.url, `http://${HOST}`);
      const job = (await getJob(url.searchParams.get('job')));
      const index = Number(url.searchParams.get('index'));
      const artifact = job?.artifacts?.[index];
      if (!artifact || !Number.isInteger(index)) throw new Error('找不到行动产物');
      const data = await readFile(artifact.path);
      res.writeHead(200, { ...allowedHeaders, 'Content-Type': artifact.type, 'Content-Length': data.length, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(artifact.name)}` });
      res.end(data);
    } catch (error) { reply(res, 404, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agent/artifact/open') {
    try {
      const { job: jobId, artifactId, path: requestedPath } = await readJson(req);
      const job = (await getJob(jobId));
      const index = (job?.artifacts || []).findIndex((item, itemIndex) => `${jobId}-${itemIndex}` === artifactId);
      let artifact = index >= 0 ? job.artifacts[index] : null;
      if (!artifact && requestedPath) {
        const localPath = path.resolve(String(requestedPath));
        const info = await stat(localPath);
        if (info.isFile()) artifact = { path: localPath };
      }
      if (!artifact) throw new Error('找不到可打开的行动产物');
      openWithSystemApplication(artifact.path);
      reply(res, 200, { ok: true });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agent/pi-model') {
    try {
      const { id, provider = '', model = '', thinking = '' } = await readJson(req);
      const job = (await getJob(id));
      if (!job || job.status !== 'running' || !job.control?.setModel) throw new Error('这个任务现在不能切换模型');
      if (provider && model) job.control.setModel(piToken(provider), piToken(model));
      if (thinking && ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(thinking)) job.control.setThinking(thinking);
      reply(res, 200, publicJob(job));
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agents/pi/compact') {
    // Compact a saved session in place, so whatever continues from it starts from a summary.
    try {
      const { sessionId = '', cwd = '', command = '', instructions = '' } = await readJson(req);
      const session = piToken(sessionId);
      if (!session) throw new Error('这张卡片没有保存 Pi 会话');
      const folder = String(cwd || defaultWorkspace).trim();
      const targetDir = folder ? await validateDirectory(folder) : await ensureScratchRoot();
      const request = { id: 'compact', type: 'compact', ...(String(instructions).trim() ? { customInstructions: String(instructions).trim().slice(0, 2000) } : {}) };
      const answers = await piRpcQuery(command, [], [request], 300_000, targetDir, (await findPiSessionFile(session)) || session);
      const record = answers.get('compact');
      if (!record?.success) throw new Error(/nothing to compact/i.test(record?.error || '') ? '会话还很短，没有需要压缩的内容' : record?.error || '压缩失败');
      reply(res, 200, { tokensBefore: record.data?.tokensBefore ?? null, tokensAfter: record.data?.estimatedTokensAfter ?? null });
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agent/steer') {
    try {
      const { id, message = '', behavior = 'steer' } = await readJson(req);
      const job = (await getJob(id));
      if (!job || job.status !== 'running' || !job.control?.steer) throw new Error('这个任务现在不能追加指令');
      if (!String(message).trim()) throw new Error('指令不能为空');
      job.control.steer(String(message).trim(), behavior === 'followUp' ? 'followUp' : 'steer');
      reply(res, 200, publicJob(job));
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agent/respond') {
    try {
      const { id, requestId, approved, always = false, value, cancelled = false } = await readJson(req);
      const job = (await getJob(id));
      if (!job?.control?.respond || !(job.pending || []).some((item) => item.id === requestId)) throw new Error('没有等待你回答的请求');
      const suggestion = job.pendingRaw?.get(requestId);
      if (always === true && approved === true && suggestion) {
        const rules = allowRules.get(job.realWorkspace) || [];
        if (!rules.some((rule) => sameRule(rule, suggestion.rule))) { allowRules.set(job.realWorkspace, [...rules, suggestion.rule]); await saveAgentConfig(); addJobNote(job, '已记住这条“以后都允许”规则（可在 设置 → 执行器 里删除）'); }
      }
      job.control.respond(requestId, cancelled === true ? { cancelled: true } : typeof value === 'string' ? { value } : approved === true);
      reply(res, 200, publicJob(job));
    } catch (error) { reply(res, 400, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && req.url === '/agent/stop') {
    try {
      const { id } = await readJson(req); const job = (await getJob(id)); if (!job) throw new Error('找不到任务');
      job.status = 'stopped'; job.completedAt = new Date().toISOString(); job.events.push({ id: job.events.length + 1, type: 'status', text: '用户已停止任务', at: job.completedAt }); job.pending = []; touchJob(job); void persistJob(job);
      if (job.control?.abort) job.control.abort(); else { job.abort?.(); job.child?.kill(); }
      reply(res, 200, publicJob(job));
    } catch (error) { reply(res, 404, { error: error.message }); }
    return;
  }
  if (req.method === 'POST' && (req.url === '/codex' || req.url === '/agent')) {
    let ephemeralDir = '';
    try {
      const { runner = 'codex', prompt, images = [], files = [], workspace: requestedWorkspace, noWorkspace = false, options = {} } = await readJson(req, 90_000_000);
      const explicitNone = noWorkspace === true;
      let workspace = explicitNone ? '' : (typeof requestedWorkspace === 'string' && requestedWorkspace.trim() ? requestedWorkspace.trim() : defaultWorkspace);
      if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('任务内容不能为空');
      if (!workspace) {
        ephemeralDir = await mkdtemp(path.join(os.tmpdir(), 'wendaflow-run-'));
        workspace = ephemeralDir;
      }
      const safeImages = Array.isArray(images) ? images : [], safeFiles = Array.isArray(files) ? files : [];
      const result = runner === 'codex' ? await runCodex(prompt.trim(), safeImages, safeFiles, workspace, {}, options) : await runCliAgent(runner, prompt.trim(), safeImages, safeFiles, workspace, {}, options);
      reply(res, 200, result);
    } catch (error) { reply(res, 400, { error: error.message }); }
    finally { if (ephemeralDir) await rm(ephemeralDir, { recursive: true, force: true }).catch(() => {}); }
    return;
  }
  if (req.method === 'POST' && req.url === '/models/probe') {
    try {
      const { endpoint = '', format = 'openai-compatible', apiKey = '', model = '', local = false } = await readJson(req, 200_000);
      const result = await probeModelConnection(
        { endpoint, format, apiKey, model, local: local === true },
        { validateUrl: validateEndpoint },
      );
      reply(res, 200, result);
    } catch (error) { reply(res, 400, { error: error.message || '检测失败' }); }
    return;
  }
  if (req.method !== 'POST' || req.url !== '/stream') { reply(res, 404, { error: 'Not found' }); return; }
  try {
    const { endpoint, format, apiKey, model, messages, chatOptions = {} } = await readJson(req);
    if(PUBLIC_WEB && (typeof apiKey !== 'string' || !apiKey.trim()))throw new Error('请填写你自己的模型 API 密钥。');
    const base = validateEndpoint(endpoint || (format === 'gemini' ? 'https://generativelanguage.googleapis.com/v1beta' : '')).toString().replace(/\/$/, '');
    const anthropic = format === 'anthropic';
    const gemini = format === 'gemini';
    const responses = format === 'responses';
    const target = gemini ? `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}` : `${base}${anthropic ? '/messages' : responses ? '/responses' : '/chat/completions'}`;
    const headers = anthropic
      ? { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
      : { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` };
    const isDoubao = /doubao/i.test(model || '') || /(?:volces|volcengine)\.com/i.test(base);
    const isDeepSeek = /deepseek/i.test(model || '') || /api\.deepseek\.com/i.test(base);
    const reasoningEffort = chatOptions.reasoning === 'none' ? 'minimal' : chatOptions.reasoning;
    const body = gemini ? { contents: geminiInput(messages), generationConfig: { ...(Number.isFinite(chatOptions.temperature) ? { temperature: chatOptions.temperature } : {}), ...(chatOptions.thinking ? { thinkingConfig: { thinkingBudget: -1 } } : {}) } } : anthropic
      ? { model, messages: anthropicInput(messages), max_tokens: 4096, stream: true }
      : responses ? { model, input: responseInput(messages), stream: true, store: false, ...((isDeepSeek || (chatOptions.reasoning && chatOptions.reasoning !== 'none')) ? { reasoning: { effort: isDeepSeek && chatOptions.reasoning === 'none' ? 'none' : chatOptions.reasoning } } : {}), ...(Number.isFinite(chatOptions.temperature) ? { temperature: chatOptions.temperature } : {}) } : { model, messages: compatibleInput(messages), stream: true, ...(Number.isFinite(chatOptions.temperature) ? { temperature: chatOptions.temperature } : {}), ...(isDoubao && reasoningEffort ? { reasoning_effort: reasoningEffort } : {}), ...(isDeepSeek ? { thinking: { type: chatOptions.reasoning === 'none' ? 'disabled' : 'enabled' } } : {}), ...(!isDoubao && !isDeepSeek && typeof chatOptions.thinking === 'boolean' ? { enable_thinking: chatOptions.thinking } : {}) };
    const upstream = await fetch(target, { method: 'POST', headers, body: JSON.stringify(body), ...(PUBLIC_WEB ? {redirect:'error', signal:AbortSignal.timeout(180000)} : {}) });
    res.writeHead(upstream.status, { ...allowedHeaders, 'Content-Type': upstream.headers.get('content-type') || 'text/event-stream', 'Cache-Control': 'no-cache' });
    if (!upstream.body) { res.end(); return; }
    for await (const chunk of upstream.body) res.write(chunk);
    res.end();
  } catch (error) { reply(res, 400, { error: error.message }); }
});

server.listen(PORT, HOST, () => {
  console.log(`Wendaflow local proxy: http://${HOST}:${PORT}`);
  browserWindow?.open().catch((error) => { console.error('Browser window:', error.message); shutdown(77); });
  if (agentApi) agentApi.publish(`http://${HOST}:${PORT}`).then(() => console.log(`Wendaflow agent API: http://${HOST}:${PORT}/agent-api/v1 (token in ${agentApi.discovery})`), (error) => console.error('Agent API discovery file not written:', error.message));
});
function shutdown(code = 0) { stopPiWorkers(); browserWindow?.close(); void (agentApi?.cleanup() || Promise.resolve()).finally(() => process.exit(code)); }
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => shutdown());
// The desktop window holds our stdin open: when it closes, or crashes, this process ends too.
if (DESKTOP) { process.stdin.on('end', () => shutdown()).on('error', () => shutdown()).on('data', (text) => { if (String(text).includes('focus')) void browserWindow?.focus(); }); }
