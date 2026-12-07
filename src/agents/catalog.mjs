// The agents Action mode can hand a task to. Pi is enabled by default;
// other agents can be enabled from Settings → Action mode or switched directly from the Action toolbar.
export const AGENT_IDS = ['pi', 'antigravity', 'cursor', 'codex', 'claude', 'deepseek'];

export const AGENT_LABELS = {
  pi: 'Pi',
  antigravity: 'Antigravity',
  cursor: 'Grok Build (Cursor)',
  codex: 'Codex',
  claude: 'Claude Code',
  deepseek: 'DeepSeek Harness',
};

export const AGENT_SHORT_LABELS = {
  pi: 'Pi',
  antigravity: 'Antigravity',
  cursor: 'Grok Build',
  codex: 'Codex',
  claude: 'Claude Code',
  deepseek: 'DeepSeek',
};

// Curated model presets used when a CLI does not expose a live model list (or before live discovery finishes).
export const RUNNER_CURATED_MODELS = {
  antigravity: [
    { id: 'gemini-4-neon', label: 'Gemini 4 Neon', provider: 'Google', efforts: ['low', 'medium', 'high', 'xhigh'], pinned: true },
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', provider: 'Google', efforts: ['low', 'medium', 'high', 'xhigh'], pinned: true },
    { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', provider: 'Google', efforts: ['low', 'medium', 'high'], pinned: true },
    { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', provider: 'Anthropic', efforts: ['low', 'medium', 'high'], pinned: true },
    { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', provider: 'Anthropic', efforts: ['low', 'medium', 'high'], pinned: true },
  ],
  cursor: [
    { id: 'grok-4.7', label: 'Grok 4.7', provider: 'xAI', pinned: true },
    { id: 'auto', label: 'Auto', provider: 'xAI', pinned: true },
    { id: 'sonnet-4-thinking', label: 'Sonnet 4 Thinking', provider: 'Anthropic', pinned: true },
    { id: 'gpt-5', label: 'GPT-5', provider: 'OpenAI', pinned: true },
    { id: 'opus-4.5', label: 'Claude Opus 4.5', provider: 'Anthropic' },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', provider: 'Google' },
  ],
  codex: [
    { id: 'gpt-5.4', label: 'GPT-5.4', provider: 'OpenAI', efforts: ['low', 'medium', 'high', 'xhigh'], pinned: true },
    { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex', provider: 'OpenAI', efforts: ['low', 'medium', 'high', 'xhigh'], pinned: true },
    { id: 'o3', label: 'o3', provider: 'OpenAI', efforts: ['low', 'medium', 'high'], pinned: true },
    { id: 'o4-mini', label: 'o4-mini', provider: 'OpenAI', efforts: ['low', 'medium', 'high'], pinned: true },
  ],
  claude: [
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
  ],
  deepseek: [
    { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner', provider: 'DeepSeek', pinned: true },
  ],
};

const ANTIGRAVITY_PINNED = new Set([
  'gemini-4-neon',
  'gemini-4-hydrogen',
  'gemini-4-carbon',
  'claude-opus-5-5',
  'claude-sonnet-5-5',
]);

// Resolve the valid effort levels for a runner + selected model.
export function resolveRunnerEffortLevels(runner, liveModels, selectedModel) {
  if (runner === 'claude') return ['low', 'medium', 'high', 'xhigh', 'max'];
  if (runner === 'deepseek') return ['low', 'medium', 'high', 'max'];
  const source = Array.isArray(liveModels) && liveModels.length ? liveModels : (RUNNER_CURATED_MODELS[runner] || []);
  const clean = String(selectedModel || '').trim();
  const baseClean = clean.replace(/-(low|medium|high|xhigh|max)$/i, '');
  const matched = source.find((m) => m.id === clean || m.id === baseClean);
  if (runner === 'antigravity') {
    if (matched) return Array.isArray(matched.efforts) ? matched.efforts : [];
    return ['low', 'medium', 'high', 'xhigh'];
  }
  if (runner === 'codex') {
    if (matched?.efforts?.length) return matched.efforts.filter((e) => ['low', 'medium', 'high', 'xhigh', 'max'].includes(e));
    return ['low', 'medium', 'high', 'xhigh'];
  }
  return [];
}

// Build provider-grouped entries compatible with v5 ModelMenu for any non-Pi runner.
export function buildRunnerModelGroups(runner, liveModels, currentModel, defaultLabel) {
  const curated = RUNNER_CURATED_MODELS[runner] || [];
  const source = Array.isArray(liveModels) && liveModels.length ? liveModels : curated;
  const fallbackProvider = runner === 'claude' ? 'Anthropic' : runner === 'codex' ? 'OpenAI' : runner === 'deepseek' ? 'DeepSeek' : runner === 'cursor' ? 'xAI' : 'Google';
  const groups = [{ title: '', items: [{ value: '', label: defaultLabel, hint: '', pinned: true }] }];
  const seen = new Set(['']);

  const pushItem = (provider, item) => {
    const title = provider || fallbackProvider;
    let group = groups.find((g) => g.title === title);
    if (!group) groups.push((group = { title, items: [] }));
    group.items.push(item);
  };

  source.forEach((raw, idx) => {
    const id = String(raw?.id || '').trim();
    if (!id || seen.has(id)) return;
    seen.add(id);
    const label = raw.label || id;
    const pinned = runner === 'antigravity'
      ? (raw.pinned || ANTIGRAVITY_PINNED.has(id) || source.length <= 6)
      : runner === 'claude'
        ? Boolean(raw.pinned)
        : runner === 'codex'
          ? (Boolean(raw.pinned) || idx < 4 || source.length <= 6)
          : (raw.pinned !== false || source.length <= 6);
    pushItem(raw.provider || fallbackProvider, {
      value: id,
      label,
      hint: label !== id ? id : '',
      pinned,
    });
  });

  const trimmedCurrent = String(currentModel || '').trim();
  const baseCurrent = runner === 'antigravity' ? trimmedCurrent.replace(/-(low|medium|high|xhigh|max)$/i, '') : trimmedCurrent;
  if (trimmedCurrent && !seen.has(trimmedCurrent) && !(runner === 'antigravity' && seen.has(baseCurrent))) {
    groups[0].items.push({ value: trimmedCurrent, label: trimmedCurrent, hint: '', pinned: true });
  }
  return groups;
}
