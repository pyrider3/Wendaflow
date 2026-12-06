// ComfyUI plugin: generate images directly onto canvas cards from prompts (or branch
// variations on the canvas) using a local ComfyUI instance. Everything the main app
// needs comes back from this hook; when disabled it adds nothing to the UI.
import React, { useEffect, useRef, useState } from 'react';
import { LOCAL_PROXY_URL, PUBLIC_WEB } from '../../localProxy.js';
import { findBranchPosition } from '../../canvas/canvasDb.mjs';
import { Page, Group, Fields, Field, Input, Select, Button, Status } from '../../components/settings/ui.jsx';
import { syncPluginsToServer } from '../registry.js';
import {
  COMFY_TEMPLATES,
  COMFY_SIZE_PRESETS,
  normalizeComfySettings,
  buildComfyWorkflow,
  validateCustomWorkflow,
  workflowUsesInputImage,
  findInputImageAttachment,
  randomComfySeed,
  comfyTitle,
} from './comfyui.mjs';
import './comfyui.css';

export const COMFY_MODE = 'comfyui';
const SETTINGS_KEY = 'wendaflow-comfyui-v1';

// `app` carries the canvas state and helpers the plugin works with; it is read fresh on every render.
export function useComfyPlugin(app) {
  const {
    enabled,
    nodeType,
    setNodeType,
    quickThought,
    draft,
    setDraft,
    attachments,
    setAttachments,
    rootPosition,
    rootComposerOpen,
    setRootComposerOpen,
    openSettingsSection,
    notify,
    tr,
    nodes,
    nodeSizes,
    canvasRef,
    viewportRef,
    beginHistory,
    endHistory,
    setNodes,
    setSelectedIds,
    setSelectedId,
    setNewNodeId,
    branchingFrom,
    closeBranch,
    currentNodes,
    activeCanvasIdRef,
    updateTaskNode,
  } = app;

  const [comfySettings, setComfySettings] = useState(() => {
    try {
      return normalizeComfySettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'));
    } catch {
      return normalizeComfySettings(null);
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(comfySettings));
    } catch {
      /* storage blocked */
    }
  }, [comfySettings]);

  const [comfyState, setComfyState] = useState({
    tone: 'idle',
    text: '',
    checkpoints: [],
    unets: [],
    clips: [],
    vaes: [],
    samplers: [],
    schedulers: [],
  });
  const comfyJobsRef = useRef(new Map());
  const workflowFileRef = useRef(null);

  // Turning the plugin off while the composer is in ComfyUI mode falls back to chat.
  useEffect(() => {
    if (!enabled && nodeType === COMFY_MODE) setNodeType('conversation');
  }, [enabled, nodeType]);

  const active = enabled && !quickThought && nodeType === COMFY_MODE;

  // All ComfyUI traffic goes through server.mjs, which turns failures into readable sentences.
  async function comfyCall(path, body, retried = false) {
    if (PUBLIC_WEB) {
      throw new Error(tr('公开版不能连接本机 ComfyUI，请使用本机版本。', 'The public web version cannot reach a local ComfyUI. Use the local version.'));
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
    // server.mjs restarted since the switch was synced: tell it again and retry once.
    if (
      response.status === 403 &&
      result?.code === 'plugin_disabled' &&
      !retried &&
      enabled &&
      (await syncPluginsToServer({ comfyui: true }))
    ) {
      return comfyCall(path, body, true);
    }
    if (!response.ok) throw new Error(result?.error || `HTTP ${response.status}`);
    return result;
  }

  async function testComfy() {
    setComfyState((current) => ({ ...current, tone: 'idle', text: tr('正在连接 ComfyUI…', 'Connecting to ComfyUI…') }));
    try {
      const settings = normalizeComfySettings(comfySettings);
      const status = await comfyCall('/comfy/status', { endpoint: settings.endpoint });
      const found = (settings.template === 'noctq' ? status.unets : status.checkpoints)?.length || 0;
      setComfyState({
        tone: 'ok',
        checkpoints: status.checkpoints || [],
        unets: status.unets || [],
        clips: status.clips || [],
        vaes: status.vaes || [],
        samplers: status.samplers || [],
        schedulers: status.schedulers || [],
        text: tr(
          `已连接 ComfyUI ${status.version || ''} · ${status.device || ''} · ${found} 个模型文件`,
          `Connected to ComfyUI ${status.version || ''} · ${status.device || ''} · ${found} checkpoints`,
        ),
      });
      return { status };
    } catch (error) {
      setComfyState((current) => ({ ...current, tone: 'error', text: error.message }));
      return { error: error.message };
    }
  }

  async function runComfyJob(canvasId, nodeId, { prompt, seed, inputAttachment = null } = {}) {
    if (comfyJobsRef.current.has(nodeId)) return false;
    const settings = normalizeComfySettings(comfySettings);
    const job = { cancelled: false, promptId: '', endpoint: settings.endpoint };
    comfyJobsRef.current.set(nodeId, job);
    const patch = (fields, extra = {}) =>
      updateTaskNode(canvasId, nodeId, (item) => ({
        ...item,
        ...extra,
        comfy: { ...(item.comfy || {}), ...fields },
      }));

    patch({
      status: 'running',
      prompt,
      negative: settings.negative,
      seed,
      template: settings.template,
      width: settings.width,
      height: settings.height,
      steps: settings.steps,
      cfg: settings.cfg,
      batchSize: settings.batchSize,
      promptId: '',
      phase: tr('正在提交到 ComfyUI…', 'Sending to ComfyUI…'),
      error: '',
    });

    try {
      let inputImage = '';
      if (workflowUsesInputImage(settings)) {
        if (!inputAttachment?.dataUrl) {
          throw new Error(
            tr(
              '这个自定义工作流包含 {{input_image}}，请先附带一张图片或从带图片的卡片分岔',
              'This custom workflow uses {{input_image}}; attach an image or branch from a card with an image first.',
            ),
          );
        }
        patch({ phase: tr('正在上传参考图到 ComfyUI…', 'Uploading reference image to ComfyUI…') });
        const uploaded = await comfyCall('/comfy/upload', {
          endpoint: settings.endpoint,
          name: inputAttachment.name || 'input.png',
          dataUrl: inputAttachment.dataUrl,
        });
        if (job.cancelled) return false;
        inputImage = uploaded.subfolder ? `${uploaded.subfolder}/${uploaded.name}` : uploaded.name;
      }

      const workflow = buildComfyWorkflow(settings, { prompt, seed, inputImage });
      const { promptId } = await comfyCall('/comfy/prompt', { endpoint: settings.endpoint, workflow });
      job.promptId = promptId;
      if (job.cancelled) {
        void comfyCall('/comfy/interrupt', { endpoint: settings.endpoint, promptId }).catch(() => {});
        return false;
      }
      patch({ promptId });

      const started = Date.now();
      let state = { done: false };
      while (!state.done) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        if (job.cancelled) return false;
        state = await comfyCall('/comfy/progress', { endpoint: settings.endpoint, promptId });
        if (job.cancelled) return false;
        const seconds = Math.round((Date.now() - started) / 1000);
        if (!state.done && seconds > 900) {
          throw new Error(tr('ComfyUI 超过 15 分钟没有完成，已停止等待。', 'ComfyUI did not finish within 15 minutes; stopped waiting.'));
        }
        if (!state.done) {
          patch({
            phase: state.position
              ? tr(`ComfyUI 排队中，前面还有 ${state.position} 个任务…`, `Queued in ComfyUI, ${state.position} jobs ahead…`)
              : tr(`ComfyUI 正在出图… ${seconds} 秒`, `ComfyUI is generating… ${seconds}s`),
          });
        }
      }
      if (state.error) throw new Error(state.error);
      patch({ phase: tr('正在取回图片…', 'Fetching image…') });

      const fetched = [];
      for (let index = 0; index < state.images.length; index += 1) {
        if (job.cancelled) return false;
        const image = await comfyCall('/comfy/image', { endpoint: settings.endpoint, ...state.images[index] });
        const ext = (image.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        fetched.push({
          id: `attachment-comfy-${Date.now()}-${index}`,
          name: image.name || `comfy-${seed}-${index + 1}.${ext}`,
          type: image.type,
          size: image.size,
          dataUrl: image.dataUrl,
          comfy: { promptId, seed, filename: image.name },
        });
      }
      if (job.cancelled) return false;

      updateTaskNode(canvasId, nodeId, (item) => ({
        ...item,
        attachments: [...(item.attachments || []).filter((entry) => !entry.comfy), ...fetched],
        comfy: { ...(item.comfy || {}), status: 'done', phase: '', error: '', seed, promptId },
      }));
      return true;
    } catch (error) {
      if (job.cancelled) return false;
      patch({ status: 'error', phase: '', error: error.message });
      notify(tr(`出图失败：${error.message}`, `Image generation failed: ${error.message}`));
      return false;
    } finally {
      comfyJobsRef.current.delete(nodeId);
    }
  }

  function nextRootPosition(list) {
    if (rootComposerOpen && rootPosition && Number.isFinite(rootPosition.x) && Number.isFinite(rootPosition.y)) {
      return rootPosition;
    }
    if (list.length) {
      const maxX = Math.max(...list.map((node) => node.x + (nodeSizes.get(node.id)?.width || node.manualWidth || 240)));
      const minY = Math.min(...list.map((node) => node.y));
      return { x: maxX + 120, y: minY };
    }
    const rect = canvasRef.current?.getBoundingClientRect();
    const view = viewportRef.current;
    if (rect && view?.zoom) {
      return {
        x: Math.round((rect.width / 2 - view.x) / view.zoom - 180),
        y: Math.round((rect.height / 2 - view.y) / view.zoom - 140),
      };
    }
    return { x: 220, y: 220 };
  }

  function submit() {
    const prompt = draft.trim();
    const list = typeof currentNodes === 'function' ? currentNodes() : nodes;
    const branchSource = branchingFrom ? list.find((item) => item.id === branchingFrom) || null : null;
    const currentAttachments = Array.isArray(attachments) ? attachments : [];
    const inputAttachment = findInputImageAttachment(currentAttachments, branchSource);
    const settings = normalizeComfySettings(comfySettings);

    if (!prompt && !(workflowUsesInputImage(settings) && inputAttachment)) {
      notify(tr('请输入提示词再生成图片。', 'Enter a prompt to generate an image.'));
      return;
    }

    const seed = randomComfySeed();
    const position = branchSource ? findBranchPosition(list, branchSource, nodeSizes) : nextRootPosition(list);
    const id = `comfy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const modelLabel =
      settings.template === 'custom'
        ? tr('自定义工作流', 'Custom workflow')
        : COMFY_TEMPLATES[settings.template]?.label || settings.template;
    const node = {
      id,
      parentId: branchSource ? branchSource.id : null,
      type: 'thought',
      author: 'ComfyUI',
      model: modelLabel,
      title: comfyTitle(prompt, tr('ComfyUI 图片', 'ComfyUI image')),
      content: prompt,
      prompt: null,
      x: position.x,
      y: position.y,
      manualWidth: 360,
      status: 'done',
      attachments: currentAttachments,
      comfy: {
        status: 'running',
        prompt,
        negative: settings.negative,
        seed,
        template: settings.template,
        width: settings.width,
        height: settings.height,
        steps: settings.steps,
        cfg: settings.cfg,
        batchSize: settings.batchSize,
        promptId: '',
        phase: tr('正在提交到 ComfyUI…', 'Sending to ComfyUI…'),
        error: '',
      },
    };

    const canvasId = activeCanvasIdRef.current;
    beginHistory();
    setNodes((items) => [...items, node]);
    endHistory();
    setSelectedId(id);
    setSelectedIds(new Set([id]));
    setNewNodeId(id);
    window.setTimeout(() => setNewNodeId(null), 480);
    setDraft('');
    setAttachments([]);
    setRootComposerOpen(false);
    if (branchingFrom) closeBranch();

    void runComfyJob(canvasId, id, { prompt, seed, inputAttachment });
  }

  function regenerateComfyCard(target) {
    const list = typeof currentNodes === 'function' ? currentNodes() : nodes;
    const node = list.find((item) => item.id === (target?.id || target));
    if (!node?.comfy) return false;
    const prompt = String(node.content || node.comfy.prompt || '').trim();
    const parentNode = node.parentId ? list.find((item) => item.id === node.parentId) || null : null;
    const inputAttachment = findInputImageAttachment(node.attachments, parentNode);
    const seed = randomComfySeed();
    return runComfyJob(activeCanvasIdRef.current, node.id, { prompt, seed, inputAttachment });
  }

  function branchComfyVariation(target) {
    const list = typeof currentNodes === 'function' ? currentNodes() : nodes;
    const source = list.find((item) => item.id === (target?.id || target));
    if (!source?.comfy) return false;
    const settings = normalizeComfySettings(comfySettings);
    const prompt = String(source.content || source.comfy.prompt || '').trim();
    const seed = randomComfySeed();
    const position = findBranchPosition(list, source, nodeSizes);
    const id = `comfy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const modelLabel =
      settings.template === 'custom'
        ? tr('自定义工作流', 'Custom workflow')
        : COMFY_TEMPLATES[settings.template]?.label || settings.template;
    const refAttachments = (source.attachments || []).filter((item) => !item.comfy);
    const inputAttachment = findInputImageAttachment(refAttachments, source);
    const child = {
      id,
      parentId: source.id,
      type: 'thought',
      author: 'ComfyUI',
      model: modelLabel,
      title: comfyTitle(prompt, tr('ComfyUI 图片', 'ComfyUI image')),
      content: prompt,
      prompt: null,
      x: position.x,
      y: position.y,
      manualWidth: 360,
      status: 'done',
      attachments: refAttachments,
      comfy: {
        status: 'running',
        prompt,
        negative: settings.negative,
        seed,
        template: settings.template,
        width: settings.width,
        height: settings.height,
        steps: settings.steps,
        cfg: settings.cfg,
        batchSize: settings.batchSize,
        promptId: '',
        phase: tr('正在提交到 ComfyUI…', 'Sending to ComfyUI…'),
        error: '',
      },
    };
    const canvasId = activeCanvasIdRef.current;
    beginHistory();
    setNodes((items) => [...items, child]);
    endHistory();
    setSelectedId(id);
    setSelectedIds(new Set([id]));
    setNewNodeId(id);
    window.setTimeout(() => setNewNodeId(null), 480);
    return runComfyJob(canvasId, id, { prompt, seed, inputAttachment });
  }

  async function stopComfyCard(target) {
    const list = typeof currentNodes === 'function' ? currentNodes() : nodes;
    const node = list.find((item) => item.id === (target?.id || target));
    if (!node?.comfy) return;
    const job = comfyJobsRef.current.get(node.id);
    const endpoint = job?.endpoint || normalizeComfySettings(comfySettings).endpoint;
    const promptId = job?.promptId || node.comfy.promptId || '';
    if (job) job.cancelled = true;
    comfyJobsRef.current.delete(node.id);
    updateTaskNode(activeCanvasIdRef.current, node.id, (item) => ({
      ...item,
      comfy: { ...(item.comfy || {}), status: 'done', phase: '', error: '' },
    }));
    try {
      await comfyCall('/comfy/interrupt', { endpoint, promptId });
      notify(tr('已停止 ComfyUI 生成任务。', 'Stopped the ComfyUI job.'));
    } catch {
      notify(tr('已取消等待；若 ComfyUI 仍在运行，请在 ComfyUI 中中断。', 'Cancelled waiting; interrupt in ComfyUI if it is still running.'));
    }
  }

  async function importWorkflowFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setComfySettings((current) => normalizeComfySettings({ ...current, template: 'custom', customWorkflow: text }));
      const check = validateCustomWorkflow(text);
      if (check.ok) {
        notify(tr(`已导入工作流（${check.nodeCount} 个节点）。`, `Imported workflow (${check.nodeCount} nodes).`));
      } else if (check.reason === 'ui_format') {
        notify(tr('已读取文件，但它是 ComfyUI 界面格式，请改用 “Export (API)” 导出。', 'File loaded, but it is in ComfyUI UI format. Export with “Export (API)” instead.'));
      } else if (check.reason === 'no_placeholder') {
        notify(tr('已导入 JSON，请将其中提示词字段改为 {{prompt}}。', 'JSON imported. Replace the prompt field with {{prompt}}.'));
      } else {
        notify(tr('文件不是有效的 JSON。', 'The selected file is not valid JSON.'));
      }
    } catch (error) {
      notify(tr(`读取工作流文件失败：${error.message}`, `Could not read workflow file: ${error.message}`));
    }
  }

  function renderComposerControls() {
    if (!active) return null;
    const s = normalizeComfySettings(comfySettings);
    const tpl = s.template === 'custom' ? tr('自定义工作流', 'Custom workflow') : COMFY_TEMPLATES[s.template]?.label || s.template;
    const summary = `${tpl} · ${s.width}×${s.height}${s.batchSize > 1 ? ` ×${s.batchSize}` : ''}`;
    return (
      <button
        type="button"
        className="comfy-composer-pill"
        title={tr('打开 ComfyUI 插件设置', 'Open ComfyUI plugin settings')}
        onClick={() => openSettingsSection?.('comfyui')}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="9" cy="10" r="1.5" />
          <path d="m21 16-5-5-6 6-3-3-4 4" />
        </svg>
        <span>{summary}</span>
      </button>
    );
  }

  function renderSettings() {
    if (!enabled) return null;
    const set = (patch) => setComfySettings((current) => normalizeComfySettings({ ...current, ...patch }));
    const num = (key) => (event) => set({ [key]: event.target.value });
    const customCheck = comfySettings.template === 'custom' && comfySettings.customWorkflow.trim()
      ? validateCustomWorkflow(comfySettings.customWorkflow)
      : null;

    return (
      <Page
        title="ComfyUI"
        description={tr(
          '在输入框切换到“ComfyUI”模式，直接输入提示词或从已有卡片分岔，即可调用本机 ComfyUI 生成图片卡片。支持内置模板和自定义 API 工作流。',
          'Switch the composer to “ComfyUI” to generate image cards from prompts or branch variations with your local ComfyUI. Supports built-in templates and custom API workflows.',
        )}
      >
        <Group
          title={tr('连接与工作流', 'Connection & workflow')}
          hint={tr(
            '请求经本机服务 server.mjs 转发到这个地址，浏览器不直接访问 ComfyUI。',
            'Requests go through the local server.mjs to this address; the browser never calls ComfyUI directly.',
          )}
        >
          <Fields>
            <Field label={tr('ComfyUI 地址', 'ComfyUI address')} span>
              <Input
                value={comfySettings.endpoint}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                onChange={(event) => setComfySettings((current) => ({ ...current, endpoint: event.target.value }))}
                onBlur={() => set({})}
                placeholder="http://127.0.0.1:8188"
              />
            </Field>
            <Field label={tr('工作流模板', 'Workflow template')}>
              <Select
                value={comfySettings.template}
                onChange={(event) => {
                  const template = event.target.value;
                  const preset = COMFY_TEMPLATES[template];
                  set(
                    preset
                      ? {
                          template,
                          checkpoint: preset.checkpoint,
                          steps: preset.steps,
                          cfg: preset.cfg,
                          sampler: preset.sampler,
                          scheduler: preset.scheduler,
                          ...(preset.clip ? { clip: preset.clip, vae: preset.vae } : {}),
                        }
                      : { template },
                  );
                }}
              >
                <option value="noctq">NoctQ / Qwen Image</option>
                <option value="sdxl">SDXL</option>
                <option value="flux">Flux</option>
                <option value="custom">{tr('自定义工作流（API 格式）', 'Custom workflow (API format)')}</option>
              </Select>
            </Field>
            {comfySettings.template !== 'custom' && (
              <Field label={tr('模型文件（Checkpoint / UNET）', 'Model file (Checkpoint / UNET)')}>
                <Input
                  list="comfy-checkpoints"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={comfySettings.checkpoint}
                  onChange={(event) => set({ checkpoint: event.target.value })}
                />
                <datalist id="comfy-checkpoints">
                  {(comfySettings.template === 'noctq' ? comfyState.unets : comfyState.checkpoints).map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </Field>
            )}
            {comfySettings.template === 'noctq' && (
              <Field label={tr('文本编码器', 'Text encoder')}>
                <Input
                  list="comfy-clips"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={comfySettings.clip}
                  onChange={(event) => set({ clip: event.target.value })}
                />
                <datalist id="comfy-clips">
                  {comfyState.clips.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </Field>
            )}
            {comfySettings.template === 'noctq' && (
              <Field label="VAE">
                <Input
                  list="comfy-vaes"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={comfySettings.vae}
                  onChange={(event) => set({ vae: event.target.value })}
                />
                <datalist id="comfy-vaes">
                  {comfyState.vaes.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </Field>
            )}
            {comfySettings.template === 'custom' && (
              <div className="sx-field span">
                <div className="comfy-workflow-head">
                  <label htmlFor="comfy-workflow-json">{tr('工作流 JSON', 'Workflow JSON')}</label>
                  <Button className="small" onClick={() => workflowFileRef.current?.click()}>
                    {tr('导入 JSON 文件', 'Import JSON file')}
                  </Button>
                  <input
                    ref={workflowFileRef}
                    type="file"
                    accept=".json,application/json"
                    hidden
                    onChange={importWorkflowFile}
                  />
                </div>
                <textarea
                  id="comfy-workflow-json"
                  className="sx-input comfy-workflow"
                  spellCheck={false}
                  aria-invalid={customCheck ? !customCheck.ok : undefined}
                  value={comfySettings.customWorkflow}
                  onChange={(event) => set({ customWorkflow: event.target.value })}
                  placeholder={'{"3":{"class_type":"KSampler","inputs":{"seed":"{{seed}}"}},"6":{"class_type":"CLIPTextEncode","inputs":{"text":"{{prompt}}"}}}'}
                />
                {customCheck && !customCheck.ok && (
                  <p className="comfy-workflow-warn" role="alert">
                    {customCheck.reason === 'ui_format'
                      ? tr('检测到 ComfyUI 界面格式，请改用 “Export (API)” 导出。', 'Detected ComfyUI UI format. Export with “Export (API)” instead.')
                      : customCheck.reason === 'no_placeholder'
                        ? tr('工作流里缺少 {{prompt}} 或 {{input_image}} 占位符。', 'Workflow is missing {{prompt}} or {{input_image}} placeholder.')
                        : tr('工作流 JSON 语法无效。', 'Workflow JSON syntax is invalid.')}
                  </p>
                )}
              </div>
            )}
          </Fields>
          {comfySettings.template === 'custom' && (
            <p className="sx-note comfy-workflow-note">
              {tr(
                '在 ComfyUI 里用 “Export (API)” 导出工作流，把提示词改成 {{prompt}}。也支持 {{negative}}、{{seed}}、{{checkpoint}}、{{clip}}、{{vae}}、{{width}}、{{height}}、{{steps}}、{{cfg}}、{{batch}}、{{sampler}}、{{scheduler}}、{{input_image}}。',
                'Export the workflow from ComfyUI with “Export (API)” and set the positive prompt to {{prompt}}. Also supports {{negative}}, {{seed}}, {{checkpoint}}, {{clip}}, {{vae}}, {{width}}, {{height}}, {{steps}}, {{cfg}}, {{batch}}, {{sampler}}, {{scheduler}}, and {{input_image}}.',
              )}
            </p>
          )}
          <div className="sx-actionbar">
            <Status tone={comfyState.tone === 'ok' ? 'ok' : comfyState.tone === 'error' ? 'warn' : 'idle'}>
              {comfyState.text || tr('尚未测试连接', 'Connection not tested')}
            </Status>
            <Button kind="primary" onClick={testComfy}>
              {tr('测试连接', 'Test connection')}
            </Button>
          </div>
        </Group>

        <Group
          title={tr('生成参数', 'Generation parameters')}
          hint={tr('新建图片卡片时使用的默认尺寸、采样参数与提示词前缀。', 'Default dimensions, sampling parameters, and prompt defaults for new image cards.')}
        >
          <Fields>
            <div className="sx-field span" role="group" aria-label={tr('常用画幅', 'Aspect presets')}>
              <span>{tr('常用画幅', 'Aspect presets')}</span>
              <div className="comfy-presets">
                {COMFY_SIZE_PRESETS.map((preset) => {
                  const selected = comfySettings.width === preset.width && comfySettings.height === preset.height;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`comfy-preset-btn ${selected ? 'active' : ''}`}
                      aria-pressed={selected}
                      onClick={() => set({ width: preset.width, height: preset.height })}
                    >
                      {preset.label} · {preset.width}×{preset.height}
                    </button>
                  );
                })}
              </div>
            </div>
            <Field label={tr('宽 × 高', 'Width × height')}>
              <div className="comfy-size">
                <Input
                  type="number"
                  step="64"
                  min="256"
                  max="2048"
                  value={comfySettings.width}
                  onChange={(event) => setComfySettings((current) => ({ ...current, width: event.target.value }))}
                  onBlur={() => set({})}
                />
                <Input
                  type="number"
                  step="64"
                  min="256"
                  max="2048"
                  value={comfySettings.height}
                  onChange={(event) => setComfySettings((current) => ({ ...current, height: event.target.value }))}
                  onBlur={() => set({})}
                />
              </div>
            </Field>
            <Field label={tr('步数 · CFG', 'Steps · CFG')}>
              <div className="comfy-size">
                <Input type="number" min="1" max="150" value={comfySettings.steps} onChange={num('steps')} />
                <Input type="number" step="0.5" min="0" max="30" value={comfySettings.cfg} onChange={num('cfg')} />
              </div>
            </Field>
            <Field label={tr('采样器 · 调度器', 'Sampler · scheduler')}>
              <div className="comfy-size">
                <Input
                  list="comfy-samplers"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={comfySettings.sampler}
                  onChange={(event) => set({ sampler: event.target.value })}
                />
                <Input
                  list="comfy-schedulers"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={comfySettings.scheduler}
                  onChange={(event) => set({ scheduler: event.target.value })}
                />
                <datalist id="comfy-samplers">
                  {comfyState.samplers.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <datalist id="comfy-schedulers">
                  {comfyState.schedulers.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>
            </Field>
            <Field label={tr('每次生成张数', 'Batch size')}>
              <Input type="number" min="1" max="4" value={comfySettings.batchSize} onChange={num('batchSize')} />
            </Field>
            <Field label={tr('默认正向提示词前缀（可选）', 'Default positive prefix (optional)')} span>
              <Input
                value={comfySettings.positivePrefix}
                onChange={(event) => set({ positivePrefix: event.target.value })}
                placeholder={tr('留空则完全按每次输入的提示词生成', 'Leave empty to use only your prompt each time')}
              />
            </Field>
            <Field label={tr('反向提示词', 'Negative prompt')} span>
              <Input value={comfySettings.negative} onChange={(event) => set({ negative: event.target.value })} />
            </Field>
          </Fields>
        </Group>
      </Page>
    );
  }

  return {
    enabled,
    active,
    composerMode: enabled ? [COMFY_MODE, 'ComfyUI'] : null,
    settingsSection: enabled ? { id: COMFY_MODE, label: 'ComfyUI' } : null,
    placeholder: tr(
      '描述想生成的画面，按回车调用本机 ComfyUI 出图……',
      'Describe the image to generate with your local ComfyUI…',
    ),
    submit,
    renderComposerControls,
    renderSettings,
    // Stable keys for the card action table; each call is guarded so a disabled plugin does nothing.
    cardActions: {
      regenerateComfyCard: (...args) => (enabled ? regenerateComfyCard(...args) : false),
      branchComfyVariation: (...args) => (enabled ? branchComfyVariation(...args) : false),
      stopComfyCard: (...args) => (enabled ? stopComfyCard(...args) : undefined),
    },
  };
}
