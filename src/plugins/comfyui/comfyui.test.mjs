import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildComfyWorkflow,
  composeComfyPrompt,
  comfyTitle,
  findInputImageAttachment,
  normalizeComfySettings,
  readComfyHistory,
  validateCustomWorkflow,
  workflowUsesInputImage,
} from './comfyui.mjs';
import {
  comfyBase,
  comfyImage,
  comfyInterrupt,
  comfyProgress,
  comfyStatus,
  comfySubmit,
  comfyUpload,
} from './comfy-proxy.mjs';

test('built-in NoctQ, SDXL, and Flux workflows carry model, prompt, batch, sampler, seed, and size', () => {
  const noctq = buildComfyWorkflow({ width: 1024, height: 1024, batchSize: 2, sampler: 'dpmpp_2m', scheduler: 'karras' }, { prompt: '深夜书房', seed: 7 });
  assert.equal(noctq[1].class_type, 'UNETLoader');
  assert.equal(noctq[1].inputs.unet_name, 'NoctQ_V4_int8_convrot.safetensors');
  assert.equal(noctq[2].inputs.type, 'qwen_image');
  assert.equal(noctq[3].inputs.vae_name, 'qwen_image_2.1_vae_bf16.safetensors');
  assert.equal(noctq[4].inputs.prompt, '深夜书房');
  assert.equal(noctq[5].inputs.batch_size, 2);
  assert.equal(noctq[6].inputs.seed, 7);
  assert.equal(noctq[6].inputs.sampler_name, 'dpmpp_2m');
  assert.equal(noctq[6].inputs.scheduler, 'karras');
  assert.equal(noctq[8].class_type, 'SaveImage');

  const sdxl = buildComfyWorkflow({ template: 'sdxl', checkpoint: 'my.safetensors', width: 1000, height: 600, positivePrefix: 'cinematic' }, { prompt: 'a cat', seed: 42 });
  assert.equal(sdxl[4].inputs.ckpt_name, 'my.safetensors');
  assert.equal(sdxl[6].inputs.text, 'cinematic, a cat');
  assert.equal(sdxl[3].inputs.seed, 42);
  assert.equal(sdxl[5].inputs.width, 1000);
  assert.equal(sdxl[5].inputs.height, 600);
  assert.equal(sdxl[9].class_type, 'SaveImage');

  const flux = buildComfyWorkflow({ template: 'flux', steps: 4, cfg: 1 }, { prompt: 'sunset', seed: 1 });
  assert.equal(flux[3].inputs.positive[0], '10');
  assert.equal(flux[10].class_type, 'FluxGuidance');
  assert.equal(flux[7].inputs.text, '');
});

test('settings normalization clamps dimensions, batch size, steps, and composes prompts cleanly', () => {
  const s = normalizeComfySettings({ endpoint: 'http://127.0.0.1:8188///', width: 999, height: 100, batchSize: 12, steps: 999, template: 'unknown' });
  assert.equal(s.endpoint, 'http://127.0.0.1:8188');
  assert.equal(s.template, 'noctq');
  assert.equal(s.width, 1000);
  assert.equal(s.height, 256);
  assert.equal(s.batchSize, 4);
  assert.equal(s.steps, 150);
  assert.equal(composeComfyPrompt({ positivePrefix: '' }, 'hello world'), 'hello world');
  assert.equal(composeComfyPrompt({ positivePrefix: 'studio lighting' }, 'portrait'), 'studio lighting, portrait');
  assert.equal(comfyTitle('  a very long prompt that should be trimmed neatly at twenty eight characters '), 'a very long prompt that shou…');
});

test('custom API-format workflows get placeholders filled, detect UI format, and support {{input_image}}', () => {
  const custom = JSON.stringify({
    1: { class_type: 'KSampler', inputs: { seed: '{{seed}}', steps: '{{steps}}', sampler_name: '{{sampler}}', scheduler: '{{scheduler}}' } },
    2: { class_type: 'CLIPTextEncode', inputs: { text: 'best, {{prompt}}' } },
    3: { class_type: 'LoadImage', inputs: { image: '{{input_image}}' } },
  });
  assert.equal(workflowUsesInputImage({ template: 'custom', customWorkflow: custom }), true);
  assert.equal(validateCustomWorkflow(custom).ok, true);
  const wf = buildComfyWorkflow({ template: 'custom', customWorkflow: custom, steps: 9, sampler: 'euler_ancestral', scheduler: 'sgm_uniform' }, { prompt: 'a dog', seed: 5, inputImage: 'ref.png' });
  assert.equal(wf[1].inputs.seed, 5);
  assert.equal(wf[1].inputs.steps, 9);
  assert.equal(wf[1].inputs.sampler_name, 'euler_ancestral');
  assert.equal(wf[1].inputs.scheduler, 'sgm_uniform');
  assert.equal(wf[2].inputs.text, 'best, a dog');
  assert.equal(wf[3].inputs.image, 'ref.png');

  assert.throws(() => buildComfyWorkflow({ template: 'custom', customWorkflow: custom }, { prompt: 'a dog', seed: 5 }), /input_image/);
  assert.equal(validateCustomWorkflow(JSON.stringify({ nodes: [], links: [] })).reason, 'ui_format');
  assert.throws(() => buildComfyWorkflow({ template: 'custom', customWorkflow: JSON.stringify({ nodes: [], links: [] }) }, { prompt: 'x' }), /Export \(API\)/);
  assert.throws(() => buildComfyWorkflow({ template: 'custom', customWorkflow: '{bad' }, { prompt: 'x' }), /JSON/);
  assert.throws(() => buildComfyWorkflow({ template: 'custom', customWorkflow: '{"1":{}}' }, { prompt: 'x' }), /\{\{prompt\}\}/);

  const ref = findInputImageAttachment([], { attachments: [{ dataUrl: 'data:image/png;base64,AAA', comfy: { seed: 1 } }] });
  assert.equal(ref.dataUrl, 'data:image/png;base64,AAA');
});

test('ComfyUI history is read as running, error, or multiple output images', () => {
  assert.deepEqual(readComfyHistory({}, 'a'), { done: false });
  assert.deepEqual(
    readComfyHistory({
      a: {
        status: { status_str: 'success', completed: true },
        outputs: { 9: { images: [{ filename: 'x1.png', subfolder: '', type: 'output' }, { filename: 'x2.png', subfolder: 'sub', type: 'output' }] } },
      },
    }, 'a').images,
    [
      { filename: 'x1.png', subfolder: '', type: 'output' },
      { filename: 'x2.png', subfolder: 'sub', type: 'output' },
    ],
  );
  assert.match(
    readComfyHistory({
      a: {
        status: { status_str: 'error', messages: [['execution_error', { node_type: 'CheckpointLoaderSimple', exception_message: 'not found' }]] },
        outputs: {},
      },
    }, 'a').error,
    /CheckpointLoaderSimple: not found/,
  );
});

function fakeComfy(routes) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url, init });
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const key = Object.keys(routes).find((k) => path.startsWith(k));
    if (!key) return new Response('{}', { status: 404 });
    const value = routes[key];
    if (value instanceof Response) return value.clone();
    return new Response(JSON.stringify(typeof value === 'function' ? value(path, init) : value), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { impl, calls };
}

test('proxy: clear error when ComfyUI is not running, and status lists checkpoints & samplers', async () => {
  await assert.rejects(
    comfyStatus({ endpoint: 'http://127.0.0.1:8188' }, async () => {
      throw new TypeError('fetch failed');
    }),
    /无法连接 ComfyUI（http:\/\/127\.0\.0\.1:8188）/,
  );
  assert.throws(() => comfyBase('file:///etc/passwd'), /http/);
  const { impl } = fakeComfy({
    '/system_stats': { system: { comfyui_version: '0.3.40' }, devices: [{ name: 'cuda:0 RTX' }] },
    '/object_info/CheckpointLoaderSimple': { CheckpointLoaderSimple: { input: { required: { ckpt_name: [['a.safetensors', 'b.safetensors']] } } } },
    '/object_info/KSampler': { KSampler: { input: { required: { sampler_name: [['euler', 'dpmpp_2m']], scheduler: [['normal', 'karras']] } } } },
  });
  const status = await comfyStatus({ endpoint: 'http://127.0.0.1:8188/' }, impl);
  assert.deepEqual(status.checkpoints, ['a.safetensors', 'b.safetensors']);
  assert.deepEqual(status.samplers, ['euler', 'dpmpp_2m']);
  assert.deepEqual(status.schedulers, ['normal', 'karras']);
  assert.equal(status.version, '0.3.40');
});

test('proxy: submit, poll, fetch image, interrupt, and upload reference image', async () => {
  let finished = false;
  const { impl, calls } = fakeComfy({
    '/prompt': { prompt_id: 'abc-1', number: 3 },
    '/history/abc-1': () => (finished ? { 'abc-1': { status: { status_str: 'success', completed: true }, outputs: { 9: { images: [{ filename: 'W_0001.png', subfolder: '', type: 'output' }] } } } } : {}),
    '/queue': (path, init) => (init.method === 'POST' ? { ok: true } : { queue_running: [], queue_pending: [[0, 'other'], [1, 'abc-1']] }),
    '/interrupt': { ok: true },
    '/upload/image': { name: 'uploaded.png', subfolder: '', type: 'input' },
    '/view': new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { 'content-type': 'image/png' } }),
  });
  const endpoint = 'http://127.0.0.1:8188';
  const { promptId } = await comfySubmit({ endpoint, workflow: { 1: {} } }, impl);
  assert.equal(promptId, 'abc-1');
  assert.deepEqual(JSON.parse(calls[0].init.body).prompt, { 1: {} });
  assert.deepEqual(await comfyProgress({ endpoint, promptId }, impl), { done: false, running: false, position: 2 });
  finished = true;
  const done = await comfyProgress({ endpoint, promptId }, impl);
  assert.equal(done.images[0].filename, 'W_0001.png');
  const image = await comfyImage({ endpoint, ...done.images[0] }, impl);
  assert.equal(image.dataUrl, 'data:image/png;base64,iVBORw==');

  const stopped = await comfyInterrupt({ endpoint, promptId }, impl);
  assert.equal(stopped.ok, true);
  assert.equal(stopped.deletedFromQueue, true);

  const uploaded = await comfyUpload({ endpoint, name: 'ref.png', dataUrl: 'data:image/png;base64,iVBORw==' }, impl);
  assert.equal(uploaded.name, 'uploaded.png');
  await assert.rejects(comfyUpload({ endpoint, dataUrl: 'not-an-image' }, impl), /仅支持图片/);

  await assert.rejects(comfyImage({ endpoint, filename: '../x.png' }, impl), /无效/);
  await assert.rejects(comfyProgress({ endpoint, promptId: '../../x' }, impl), /无效/);
});

test('proxy: ComfyUI validation errors are surfaced with the failing node', async () => {
  const bad = new Response(
    JSON.stringify({
      error: { message: 'Prompt outputs failed validation' },
      node_errors: { 4: { class_type: 'CheckpointLoaderSimple', errors: [{ message: 'Value not in list', details: "ckpt_name: 'x.safetensors' not in []" }] } },
    }),
    { status: 400 },
  );
  const { impl } = fakeComfy({ '/prompt': bad });
  await assert.rejects(comfySubmit({ endpoint: 'http://127.0.0.1:8188', workflow: {} }, impl), /CheckpointLoaderSimple: ckpt_name/);
});
