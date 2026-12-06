// General-purpose ComfyUI plugin: pure functions for workflow templates, settings
// normalization, custom API workflow placeholder substitution, and history parsing.
// No DOM and no fetch so the full pipeline is directly unit-testable.

export const COMFY_TEMPLATES = {
  // Qwen-Image family (e.g. NoctQ V4): separate diffusion model, text encoder and VAE; understands Chinese prompts.
  noctq: {
    label: 'NoctQ / Qwen Image',
    checkpoint: 'NoctQ_V4_int8_convrot.safetensors',
    clip: 'qwen3vl_8b_int8_convrot.safetensors',
    vae: 'qwen_image_2.1_vae_bf16.safetensors',
    steps: 25,
    cfg: 3,
    sampler: 'euler',
    scheduler: 'simple',
  },
  sdxl: {
    label: 'SDXL',
    checkpoint: 'sd_xl_base_1.0.safetensors',
    steps: 25,
    cfg: 7,
    sampler: 'euler',
    scheduler: 'normal',
  },
  flux: {
    label: 'Flux',
    checkpoint: 'flux1-schnell-fp8.safetensors',
    steps: 4,
    cfg: 1,
    sampler: 'euler',
    scheduler: 'simple',
  },
};

export const COMFY_SIZE_PRESETS = [
  { id: '1:1', label: '1:1', width: 1024, height: 1024 },
  { id: '3:2', label: '3:2', width: 1216, height: 832 },
  { id: '2:3', label: '2:3', width: 832, height: 1216 },
  { id: '16:9', label: '16:9', width: 1344, height: 768 },
  { id: '9:16', label: '9:16', width: 768, height: 1344 },
];

export const DEFAULT_COMFY_SETTINGS = {
  endpoint: 'http://127.0.0.1:8188',
  template: 'noctq',
  checkpoint: COMFY_TEMPLATES.noctq.checkpoint,
  clip: COMFY_TEMPLATES.noctq.clip,
  vae: COMFY_TEMPLATES.noctq.vae,
  positivePrefix: '',
  negative: 'lowres, blurry, watermark, signature, deformed',
  width: 1024,
  height: 1024,
  steps: 25,
  cfg: 3,
  sampler: 'euler',
  scheduler: 'simple',
  batchSize: 1,
  customWorkflow: '',
};

export function normalizeComfySettings(value) {
  const s = { ...DEFAULT_COMFY_SETTINGS, ...(value && typeof value === 'object' ? value : {}) };
  const num = (v, min, max, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  const template = ['noctq', 'sdxl', 'flux', 'custom'].includes(s.template) ? s.template : 'noctq';
  const preset = COMFY_TEMPLATES[template];
  return {
    ...s,
    endpoint: String(s.endpoint || DEFAULT_COMFY_SETTINGS.endpoint).trim().replace(/\/+$/, ''),
    template,
    checkpoint: String(s.checkpoint ?? '').trim(),
    clip: String(s.clip ?? '').trim(),
    vae: String(s.vae ?? '').trim(),
    positivePrefix: String(s.positivePrefix ?? ''),
    negative: String(s.negative ?? ''),
    width: Math.round(num(s.width, 256, 2048, DEFAULT_COMFY_SETTINGS.width) / 8) * 8,
    height: Math.round(num(s.height, 256, 2048, DEFAULT_COMFY_SETTINGS.height) / 8) * 8,
    steps: Math.round(num(s.steps, 1, 150, preset?.steps ?? DEFAULT_COMFY_SETTINGS.steps)),
    cfg: num(s.cfg, 0, 30, preset?.cfg ?? DEFAULT_COMFY_SETTINGS.cfg),
    sampler: String(s.sampler || preset?.sampler || DEFAULT_COMFY_SETTINGS.sampler).trim(),
    scheduler: String(s.scheduler || preset?.scheduler || DEFAULT_COMFY_SETTINGS.scheduler).trim(),
    batchSize: Math.round(num(s.batchSize, 1, 4, 1)),
    customWorkflow: String(s.customWorkflow ?? ''),
  };
}

export function composeComfyPrompt(rawSettings, prompt) {
  const s = normalizeComfySettings(rawSettings);
  return [s.positivePrefix, prompt]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(', ');
}

export function randomComfySeed() {
  return Math.floor(Math.random() * 2147483646) + 1;
}

export function comfyTitle(prompt, fallback = 'ComfyUI') {
  const cleaned = String(prompt || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.length > 28 ? `${cleaned.slice(0, 28)}…` : cleaned;
}

export function validateCustomWorkflow(raw) {
  const text = String(raw || '').trim();
  if (!text) return { ok: false, reason: 'empty' };
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'json' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'json' };
  }
  const graph = parsed.prompt && typeof parsed.prompt === 'object' && !Array.isArray(parsed.prompt) ? parsed.prompt : parsed;
  if (Array.isArray(graph.nodes) && Array.isArray(graph.links)) {
    return { ok: false, reason: 'ui_format' };
  }
  const serialized = JSON.stringify(graph);
  const hasPrompt = serialized.includes('{{prompt}}');
  const usesInputImage = serialized.includes('{{input_image}}');
  if (!hasPrompt && !usesInputImage) {
    return { ok: false, reason: 'no_placeholder' };
  }
  const nodeCount = Object.values(graph).filter((entry) => entry && typeof entry === 'object' && typeof entry.class_type === 'string').length;
  return { ok: true, graph, hasPrompt, usesInputImage, nodeCount };
}

export function workflowUsesInputImage(rawSettings) {
  const s = normalizeComfySettings(rawSettings);
  return s.template === 'custom' && s.customWorkflow.includes('{{input_image}}');
}

export function findInputImageAttachment(attachments = [], parentNode = null) {
  const isImage = (item) => Boolean(item?.dataUrl?.startsWith('data:image/'));
  const direct = (attachments || []).find((item) => isImage(item) && !item.comfy) || (attachments || []).find(isImage);
  if (direct) return direct;
  const parentImages = (parentNode?.attachments || []).filter(isImage);
  return parentImages.findLast((item) => item.comfy) || parentImages.at(-1) || null;
}

function fillPlaceholders(value, vars) {
  if (typeof value === 'string') {
    const whole = /^\{\{(\w+)\}\}$/.exec(value);
    if (whole && whole[1] in vars) return vars[whole[1]];
    return value.replace(/\{\{(\w+)\}\}/g, (match, key) => (key in vars ? String(vars[key]) : match));
  }
  if (Array.isArray(value)) return value.map((item) => fillPlaceholders(item, vars));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fillPlaceholders(item, vars)]));
  }
  return value;
}

export function buildComfyWorkflow(rawSettings, { prompt = '', seed = 0, inputImage = '' } = {}) {
  const s = normalizeComfySettings(rawSettings);
  const fullPrompt = composeComfyPrompt(s, prompt);
  const vars = {
    prompt: fullPrompt,
    negative: s.negative,
    seed,
    checkpoint: s.checkpoint,
    clip: s.clip,
    vae: s.vae,
    width: s.width,
    height: s.height,
    steps: s.steps,
    cfg: s.cfg,
    batch: s.batchSize,
    sampler: s.sampler,
    scheduler: s.scheduler,
    input_image: inputImage,
  };
  if (s.template === 'custom') {
    const check = validateCustomWorkflow(s.customWorkflow);
    if (!check.ok) {
      if (check.reason === 'ui_format') {
        throw new Error('这是 ComfyUI 界面格式工作流，请在 ComfyUI 里改用 “Export (API)” 导出');
      }
      if (check.reason === 'no_placeholder') {
        throw new Error('自定义工作流里缺少 {{prompt}} 或 {{input_image}} 占位符');
      }
      throw new Error('自定义工作流不是有效的 JSON（请在 ComfyUI 里用 “Export (API)” 导出）');
    }
    if (check.usesInputImage && !inputImage) {
      throw new Error('这个自定义工作流包含 {{input_image}}，请先附带一张图片或从带图片的卡片分岔');
    }
    return fillPlaceholders(check.graph, vars);
  }
  const t = COMFY_TEMPLATES[s.template];
  const sampler = s.sampler || t.sampler;
  const scheduler = s.scheduler || t.scheduler;
  if (s.template === 'noctq') {
    return {
      1: { class_type: 'UNETLoader', inputs: { unet_name: s.checkpoint || t.checkpoint, weight_dtype: 'default' } },
      2: { class_type: 'CLIPLoader', inputs: { clip_name: s.clip || t.clip, type: 'qwen_image', device: 'default' } },
      3: { class_type: 'VAELoader', inputs: { vae_name: s.vae || t.vae } },
      4: { class_type: 'TextEncodeQwenImage21', inputs: { clip: ['2', 0], prompt: fullPrompt, negative_prompt: s.negative, resolution: 1024 } },
      5: { class_type: 'EmptyLatentImage', inputs: { width: s.width, height: s.height, batch_size: s.batchSize } },
      6: {
        class_type: 'KSampler',
        inputs: {
          model: ['1', 0],
          positive: ['4', 0],
          negative: ['4', 1],
          latent_image: ['5', 0],
          seed,
          steps: s.steps,
          cfg: s.cfg,
          sampler_name: sampler,
          scheduler,
          denoise: 1,
        },
      },
      7: { class_type: 'VAEDecode', inputs: { samples: ['6', 0], vae: ['3', 0] } },
      8: { class_type: 'SaveImage', inputs: { images: ['7', 0], filename_prefix: 'Wendaflow' } },
    };
  }
  const flux = s.template === 'flux';
  return {
    4: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: s.checkpoint || t.checkpoint } },
    5: { class_type: flux ? 'EmptySD3LatentImage' : 'EmptyLatentImage', inputs: { width: s.width, height: s.height, batch_size: s.batchSize } },
    6: { class_type: 'CLIPTextEncode', inputs: { text: fullPrompt, clip: ['4', 1] } },
    7: { class_type: 'CLIPTextEncode', inputs: { text: flux ? '' : s.negative, clip: ['4', 1] } },
    ...(flux ? { 10: { class_type: 'FluxGuidance', inputs: { guidance: 3.5, conditioning: ['6', 0] } } } : {}),
    3: {
      class_type: 'KSampler',
      inputs: {
        seed,
        steps: s.steps,
        cfg: s.cfg,
        sampler_name: sampler,
        scheduler,
        denoise: 1,
        model: ['4', 0],
        positive: [flux ? '10' : '6', 0],
        negative: ['7', 0],
        latent_image: ['5', 0],
      },
    },
    8: { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['4', 2] } },
    9: { class_type: 'SaveImage', inputs: { filename_prefix: 'Wendaflow', images: ['8', 0] } },
  };
}

// ComfyUI /history/{id} → finished images, an error, or still running.
export function readComfyHistory(history, promptId) {
  const entry = history?.[promptId];
  if (!entry) return { done: false };
  const status = entry.status || {};
  if (status.status_str === 'error') {
    const message = (status.messages || []).find(([kind]) => kind === 'execution_error')?.[1];
    return {
      done: true,
      error: message?.exception_message
        ? `${message.node_type || 'ComfyUI'}: ${String(message.exception_message).trim()}`
        : 'ComfyUI 执行出错',
    };
  }
  const images = Object.values(entry.outputs || {})
    .flatMap((out) => out?.images || [])
    .filter((img) => img?.filename && img.type !== 'temp');
  const all = images.length
    ? images
    : Object.values(entry.outputs || {}).flatMap((out) => out?.images || []).filter((img) => img?.filename);
  if (!all.length) {
    return status.completed === false
      ? { done: false }
      : { done: true, error: '工作流没有输出图片（需要一个 SaveImage 节点）' };
  }
  return {
    done: true,
    images: all.map(({ filename, subfolder = '', type = 'output' }) => ({ filename, subfolder, type })),
  };
}
