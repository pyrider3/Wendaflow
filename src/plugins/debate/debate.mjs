// Pure logic for the AI Debate & Synthesis Arena plugin:
// presets, settings normalization, model assignment, prompts, and non-overlapping spatial layout.

export const CARD_TINTS = {
  mint: '#edf7f1',
  sky: '#eef6ff',
  amber: '#fff4dc',
  coral: '#fff0f0',
  violet: '#f5efff',
};

export const DEBATE_PRESETS = [
  {
    id: 'pro_con',
    labelZh: '红蓝对抗',
    labelEn: 'Red vs Blue',
    descZh: '正方支持、反方挑刺、务实执行三方交锋',
    descEn: 'Advocate, Skeptic, and Pragmatist clash from three angles',
    roles: [
      {
        id: 'pro',
        nameZh: '正方支持者',
        nameEn: 'Advocate',
        color: CARD_TINTS.mint,
        promptZh: '你扮演正方支持者。找出该议题最核心的价值、机会和可行论据，观点鲜明、结构紧凑、避免空泛口号。',
        promptEn: 'You are the Advocate. Present the strongest case, upside, and concrete supporting evidence. Be crisp and specific.',
      },
      {
        id: 'con',
        nameZh: '反方挑刺者',
        nameEn: 'Skeptic',
        color: CARD_TINTS.coral,
        promptZh: '你扮演反方挑刺者。专门寻找隐藏前提、反例、隐性成本、执行风险与致命漏洞，直言不讳、逻辑严密。',
        promptEn: 'You are the Skeptic. Expose hidden assumptions, counterexamples, hidden costs, and failure modes rigorously.',
      },
      {
        id: 'pragmatist',
        nameZh: '务实执行官',
        nameEn: 'Pragmatist',
        color: CARD_TINTS.amber,
        promptZh: '你扮演务实执行官。不站极端立场，聚焦落地路径、最小可行验证（MVP）、投入产出比和关键取舍。',
        promptEn: 'You are the Pragmatist. Focus on execution paths, small validation experiments, ROI, and concrete trade-offs.',
      },
    ],
  },
  {
    id: 'multi_angle',
    labelZh: '多维专家评审',
    labelEn: 'Expert Panel',
    descZh: '技术架构、产品商业、风险合规三个维度评审',
    descEn: 'Technical architecture, product value, and risk review',
    roles: [
      {
        id: 'tech',
        nameZh: '架构与技术视角',
        nameEn: 'Tech Architect',
        color: CARD_TINTS.sky,
        promptZh: '你从系统架构与工程落地视角评审：关注复杂度、可维护性、性能瓶颈与技术债。',
        promptEn: 'Review from a technical architecture perspective: complexity, maintainability, bottlenecks, and technical debt.',
      },
      {
        id: 'product',
        nameZh: '产品与用户视角',
        nameEn: 'Product Lead',
        color: CARD_TINTS.mint,
        promptZh: '你从用户痛点与产品价值视角评审：关注真实需求频率、留存、体验摩擦与差异化竞争力。',
        promptEn: 'Review from a product and user perspective: real user need, UX friction, retention, and differentiation.',
      },
      {
        id: 'risk',
        nameZh: '风险与边界视角',
        nameEn: 'Risk Analyst',
        color: CARD_TINTS.coral,
        promptZh: '你从风险、成本与最坏情况视角评审：指出容易被忽视的依赖、安全/合规隐患与止损边界。',
        promptEn: 'Review from a risk and boundary perspective: overlooked dependencies, security/compliance issues, and downside limits.',
      },
    ],
  },
  {
    id: 'first_principles',
    labelZh: '第一性原理',
    labelEn: 'First Principles',
    descZh: '本质拆解、颠覆替代方案与现实约束三方推演',
    descEn: 'Deconstruct assumptions, propose disruptive alternatives, and audit constraints',
    roles: [
      {
        id: 'essence',
        nameZh: '本质拆解者',
        nameEn: 'Deconstructor',
        color: CARD_TINTS.sky,
        promptZh: '你用第一性原理把问题拆解到最底层的不可再分事实，质疑惯性共识和伪需求。',
        promptEn: 'Break the problem down to fundamental truths using first principles, questioning conventional assumptions.',
      },
      {
        id: 'disruptor',
        nameZh: '颠覆替代方案',
        nameEn: 'Disruptor',
        color: CARD_TINTS.violet,
        promptZh: '假设必须抛弃现有做法，提出 1-2 个截然不同、杠杆更高的替代思路，并说明为什么值得赌。',
        promptEn: 'Assume the current approach is discarded. Propose 1-2 radically different, higher-leverage alternatives.',
      },
      {
        id: 'constraints',
        nameZh: '现实约束审查',
        nameEn: 'Constraint Auditor',
        color: CARD_TINTS.amber,
        promptZh: '审查时间、人力、预算与生态惯性等硬约束，指出哪些想法在现实条件下可行，哪些只是纸上谈兵。',
        promptEn: 'Audit hard constraints (time, team, budget, ecosystem inertia) to separate viable paths from wishful thinking.',
      },
    ],
  },
];

export const DEFAULT_CUSTOM_ROLES = [
  {
    id: 'custom-1',
    name: '支持方',
    prompt: '从正向收益与突破机会出发提出核心主张。',
    color: CARD_TINTS.mint,
  },
  {
    id: 'custom-2',
    name: '反对方',
    prompt: '从风险、盲点与替代成本出发提出犀利质疑。',
    color: CARD_TINTS.coral,
  },
];

function normalizeCardTint(color) {
  if (!color) return '';
  if (Object.hasOwn(CARD_TINTS, color)) return CARD_TINTS[color];
  if (Object.values(CARD_TINTS).includes(color)) return color;
  return '';
}

export function normalizeDebateSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const presetIds = new Set([...DEBATE_PRESETS.map((p) => p.id), 'custom']);
  const preset = presetIds.has(src.preset) ? src.preset : 'pro_con';
  const rounds = Number(src.rounds) === 2 ? 2 : 1;
  const models = Array.isArray(src.models)
    ? [...new Set(src.models.map((m) => String(m || '').trim()).filter(Boolean))].slice(0, 6)
    : [];
  const judgeModel = typeof src.judgeModel === 'string' ? src.judgeModel.trim() : '';
  const wrapInGroup = src.wrapInGroup !== false;
  const customRoles = Array.isArray(src.customRoles) && src.customRoles.length >= 2
    ? src.customRoles.slice(0, 4).map((r, idx) => ({
        id: String(r?.id || `custom-${idx + 1}`),
        name: String(r?.name || '').trim() || `角色 ${idx + 1}`,
        prompt: String(r?.prompt || '').trim(),
        color: normalizeCardTint(r?.color),
      }))
    : DEFAULT_CUSTOM_ROLES.map((r) => ({ ...r }));

  return { preset, rounds, models, judgeModel, wrapInGroup, customRoles };
}

export function resolveDebateRoles(settings, isZh = true) {
  const norm = normalizeDebateSettings(settings);
  if (norm.preset === 'custom') {
    return norm.customRoles.map((r, idx) => ({
      id: r.id || `custom-${idx + 1}`,
      name: r.name || (isZh ? `辩手 ${idx + 1}` : `Debater ${idx + 1}`),
      prompt:
        r.prompt ||
        (isZh
          ? `你扮演「${r.name || `辩手 ${idx + 1}`}」，从你的独特视角分析这个议题。`
          : `You play "${r.name || `Debater ${idx + 1}`}". Analyze this topic from your distinct perspective.`),
      color: r.color || '',
    }));
  }
  const preset = DEBATE_PRESETS.find((p) => p.id === norm.preset) || DEBATE_PRESETS[0];
  return preset.roles.map((r) => ({
    id: r.id,
    name: isZh ? r.nameZh : r.nameEn,
    prompt: isZh ? r.promptZh : r.promptEn,
    color: r.color,
  }));
}

export function assignDebaterModels(roles, selectedModels = [], fallbackModel = '') {
  const pool = Array.isArray(selectedModels)
    ? selectedModels.map((m) => String(m || '').trim()).filter(Boolean)
    : [];
  const effective = pool.length ? pool : [String(fallbackModel || '').trim()].filter(Boolean);
  return roles.map((role, index) => ({
    ...role,
    model: effective.length ? effective[index % effective.length] : '',
  }));
}

export function buildDebaterMessages({
  topic,
  role,
  round = 1,
  peerArguments = [],
  parentContext = [],
  isZh = true,
}) {
  const baseContext = Array.isArray(parentContext)
    ? parentContext.filter((m) => m && m.role !== 'system')
    : [];

  if (round === 2 && peerArguments.length > 0) {
    const peerBlock = peerArguments
      .map((peer) => `### ${peer.roleName} (${peer.model || 'AI'})\n${peer.content}`)
      .join('\n\n');
    const system = isZh
      ? `${role.prompt}\n\n现在进入第 2 轮交叉反驳：直接回应其他辩手的关键论点，指出其漏洞，承认合理的批评，并更新你最终的核心立场。请使用简洁清晰的 Markdown（控制在 250-450 字内）。`
      : `${role.prompt}\n\nRound 2 Cross-Rebuttal: directly address key arguments from the other debaters, challenge weak spots, acknowledge valid points, and refine your final stance. Keep your Markdown concise (200-350 words).`;
    const user = isZh
      ? `议题：${topic}\n\n以下是第 1 轮各方陈述：\n\n${peerBlock}\n\n请以「${role.name}」的身份进行第 2 轮回应与反驳。`
      : `Topic: ${topic}\n\nRound 1 arguments:\n\n${peerBlock}\n\nRespond as "${role.name}" for Round 2 rebuttal.`;
    return [{ role: 'system', content: system }, ...baseContext, { role: 'user', content: user }];
  }

  const system = isZh
    ? `${role.prompt}\n\n请按以下紧凑结构用 Markdown 输出（控制在 250-450 字内）：\n1. **核心立场**（1-2 句定调）\n2. **关键论据**（3 条具体论点）\n3. **最大前提或盲点**（坦诚指出你观点成立的关键条件）`
    : `${role.prompt}\n\nRespond concisely in Markdown (200-350 words) using:\n1. **Core Stance** (1-2 sentences)\n2. **Key Arguments** (3 concrete points)\n3. **Key Assumption** (what must hold true for your view)`;
  const user = isZh
    ? `请围绕以下议题发表你的第 1 轮观点：\n\n${topic}`
    : `Present your Round 1 argument on the following topic:\n\n${topic}`;
  return [{ role: 'system', content: system }, ...baseContext, { role: 'user', content: user }];
}

export function buildJudgeMessages({
  topic,
  round1Entries = [],
  round2Entries = [],
  parentContext = [],
  isZh = true,
}) {
  const baseContext = Array.isArray(parentContext)
    ? parentContext.filter((m) => m && m.role !== 'system')
    : [];
  const formatEntries = (entries) =>
    entries
      .map((entry) => `### ${entry.roleName} (${entry.model || 'AI'})\n${entry.content}`)
      .join('\n\n');

  const sections = [];
  if (round1Entries.length) {
    sections.push(
      (isZh ? '## 第 1 轮陈述\n\n' : '## Round 1 Arguments\n\n') + formatEntries(round1Entries),
    );
  }
  if (round2Entries.length) {
    sections.push(
      (isZh ? '## 第 2 轮交叉反驳\n\n' : '## Round 2 Rebuttals\n\n') + formatEntries(round2Entries),
    );
  }

  const system = isZh
    ? '你是一位冷静、客观、直击本质的裁决官。请综合所有辩手的发言，不要和稀泥，给出清晰的判断和可执行建议。必须包含四个 Markdown 小节：\n## 核心共识\n## 关键分歧\n## 待验证假设\n## 最终裁决与下一步建议'
    : 'You are an objective, incisive Synthesis Judge. Weigh all debaters fairly without hedging and provide a clear verdict. Use exactly these four Markdown sections:\n## Consensus\n## Key Disagreements\n## Assumptions to Verify\n## Verdict & Next Steps';

  const user = isZh
    ? `辩论议题：${topic}\n\n${sections.join('\n\n')}\n\n请输出你的综合裁决。`
    : `Debate Topic: ${topic}\n\n${sections.join('\n\n')}\n\nDeliver your synthesis verdict.`;

  return [{ role: 'system', content: system }, ...baseContext, { role: 'user', content: user }];
}

export function debateLayoutPositions({
  origin = { x: 180, y: 180 },
  debaterCount = 3,
  rounds = 1,
  hasRootTopicCard = true,
}) {
  const count = Math.max(2, Math.min(4, Number(debaterCount) || 3));
  const colGap = 430;
  const rowGap = 310;
  const cardW = 360;
  const cardH = 260;

  const totalH = (count - 1) * rowGap;
  const topY = Math.round(origin.y - totalH / 2);
  const centerY = Math.round(origin.y);

  const topicPos = hasRootTopicCard ? { x: Math.round(origin.x), y: centerY } : null;
  const r1X = Math.round(origin.x + (hasRootTopicCard ? colGap : 0));
  const round1 = Array.from({ length: count }, (_, i) => ({
    x: r1X,
    y: topY + i * rowGap,
  }));

  const round2 =
    rounds === 2
      ? Array.from({ length: count }, (_, i) => ({
          x: r1X + colGap,
          y: topY + i * rowGap,
        }))
      : [];

  const judgePos = {
    x: r1X + (rounds === 2 ? colGap * 2 : colGap),
    y: centerY,
  };

  const allPoints = [
    ...(topicPos ? [topicPos] : []),
    ...round1,
    ...round2,
    judgePos,
  ];
  const minX = Math.min(...allPoints.map((p) => p.x));
  const minY = Math.min(...allPoints.map((p) => p.y));
  const maxX = Math.max(...allPoints.map((p) => p.x + cardW));
  const maxY = Math.max(...allPoints.map((p) => p.y + cardH));

  const groupRect = {
    x: minX - 48,
    y: minY - 82,
    width: maxX - minX + 96,
    height: maxY - minY + 132,
  };

  return { topicPos, round1, round2, judgePos, groupRect };
}
