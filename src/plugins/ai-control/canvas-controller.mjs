// Plan B core engine: translates natural-language canvas commands into validated,
// atomic, undoable canvas actions across cards, connections, group frames, colors,
// layout, selection, AI question branches, canvas renaming, and folders.
// Pure functions only (no DOM, no fetch) so the entire pipeline is unit-testable.
import { scanObjects } from '../../canvas/ai-diagram.mjs';
import { createGroupNode, groupBoundsForNodes, isGroupNode, containedNodeIds } from '../../canvas/groups.mjs';
import { applyNodeOps, branchPosition, checkParents, removalOps, rootPosition } from '../../agent-api/ops.mjs';

export const MAX_CONTROL_ACTIONS = 60;

export const CONTROL_COLORS = {
  default: '',
  none: '',
  clear: '',
  sage: '#edf7f1',
  green: '#edf7f1',
  amber: '#fff4dc',
  yellow: '#fff4dc',
  orange: '#fff4dc',
  rose: '#fff0f0',
  red: '#fff0f0',
  pink: '#fff0f0',
  sky: '#eef6ff',
  blue: '#eef6ff',
  lilac: '#f5efff',
  purple: '#f5efff',
  violet: '#f5efff',
};

export function resolveControlColor(raw) {
  if (raw == null) return undefined;
  const value = String(raw).trim().toLowerCase();
  if (value in CONTROL_COLORS) return CONTROL_COLORS[value];
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  return undefined;
}

function clip(text, limit = 140) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > limit ? `${s.slice(0, limit)}…` : s;
}

export function buildControlPrompt({
  request,
  canvasName = '',
  nodes = [],
  selectedIds = [],
  focusNodeId = null,
  folders = [],
  nodeSizes = new Map(),
} = {}) {
  const selectedSet = new Set(selectedIds instanceof Set ? [...selectedIds] : Array.isArray(selectedIds) ? selectedIds : []);
  const regular = nodes.filter((n) => !isGroupNode(n)).slice(0, 120);
  const groups = nodes.filter((n) => isGroupNode(n)).slice(0, 30);

  const cardLines = regular.map((n) => {
    const flags = [
      selectedSet.has(n.id) ? 'SELECTED' : '',
      focusNodeId && n.id === focusNodeId ? 'FOCUS' : '',
    ].filter(Boolean).join(',');
    const parts = [
      `[${n.id}]${flags ? `{${flags}}` : ''} (${n.type}) ${clip(n.title || n.content || '(untitled)', 60)}`,
      n.parentId ? `parent=${n.parentId}` : '',
      n.extraParentIds?.length ? `extraParents=${n.extraParentIds.join(',')}` : '',
      n.color ? `color=${n.color}` : '',
      n.tags?.length ? `tags=${n.tags.slice(0, 5).join(',')}` : '',
      n.content && n.content !== n.title ? `body="${clip(n.content, 110)}"` : '',
    ].filter(Boolean);
    return `- ${parts.join(' | ')}`;
  });

  const groupLines = groups.map((g) => {
    const members = containedNodeIds(g, nodes, nodeSizes).filter((id) => !isGroupNode(nodes.find((n) => n.id === id)));
    return `- [${g.id}] (group) ${clip(g.title || 'Group', 40)} | members=[${members.slice(0, 20).join(',')}]${g.color ? ` | color=${g.color}` : ''}${g.collapsed ? ' | collapsed' : ''}${g.locked ? ' | locked' : ''}`;
  });

  const folderNames = (folders || []).map((f) => f.name).filter(Boolean).slice(0, 30);

  return [
    '你是 Wendaflow 画布操控助手。根据用户的自然语言指令，生成一组可以直接在当前画布上执行的精确操作。',
    '只返回一个 JSON 对象，不要解释，不要 Markdown 代码围栏：',
    '{"summary":"一句简短中文或与用户同语言的执行摘要","actions":[...]}',
    '',
    '可用 action 类型：',
    '1. {"type":"add_card","ref":"c1","title":"标题","content":"正文（可选）","parentId":"已有卡片ID或前面新建的ref（可选）","extraParentIds":["额外父节点ID（合并分支时用）"],"color":"default|sage|amber|rose|sky|lilac","tags":["标签"]}',
    '2. {"type":"update_card","id":"卡片ID或ref","title":"可选","content":"可选","color":"可选","tags":["可选"],"note":"可选","parentId":"可选（设为null取消父连线）"}',
    '3. {"type":"connect","from":"上游ID或ref","to":"下游ID或ref","kind":"parent|reference"}  (parent=实线父子/汇入连线；reference=虚线引用连线)',
    '4. {"type":"delete_cards","ids":["卡片ID"],"cascade":false}  (cascade=true 会同时删除子孙节点；仅当用户明确要求删除时才使用)',
    '5. {"type":"recolor","ids":["卡片ID或ref"],"color":"default|sage|amber|rose|sky|lilac"}',
    '6. {"type":"create_group","ref":"g1","title":"分组名","cardIds":["卡片ID或ref"],"color":"default|sage|amber|rose|sky|lilac","borderStyle":"solid|dashed|none"}',
    '7. {"type":"update_group","id":"分组ID或ref","title":"可选","color":"可选","collapsed":false,"locked":false}',
    '8. {"type":"ask_branch","ref":"q1","prompt":"要让AI回答的问题","parentId":"已有卡片ID或ref（可选）"}  (创建 AI 对话分支卡片并自动让模型生成回答)',
    '9. {"type":"arrange"}  (按树状结构自动整理整个画布排版并贴合分组框)',
    '10. {"type":"select","ids":["卡片ID或ref"]}  (选中并聚焦这些卡片)',
    '11. {"type":"rename_canvas","name":"新画布名称"}',
    '12. {"type":"move_to_folder","folderName":"目标文件夹名称（不存在时自动新建）"}',
    '',
    '重要规则：',
    '- 严格忠实于用户指令，做精准最小改动；除非用户明确说“删掉/清空”，绝对不要输出 delete_cards。',
    '- 如果用户提到“选中的卡片 / 这些卡片”，优先作用于标记了 {SELECTED} 的卡片；如果有 {FOCUS}，说明用户正从该卡片发起分支操作。',
    '- 可以用 ref 字段（如 c1、c2）在同一个 actions 数组里被后面的 connect / create_group / ask_branch / select 引用。',
    '- 批量新增较多卡片或新建多个分组后，通常在末尾加一个 {"type":"arrange"} 让布局整洁（但如果用户只想在原位改颜色或改文字，不要强行 arrange）。',
    '- 最多输出 60 条 actions；summary 和新建卡片使用与用户指令相同的语言。',
    '',
    `当前画布名称：${canvasName || '未命名画布'}`,
    folderNames.length ? `已有画布文件夹：${folderNames.join('、')}` : '',
    cardLines.length ? `当前画布卡片（共 ${nodes.filter((n) => !isGroupNode(n)).length} 张）：\n${cardLines.join('\n')}` : '当前画布为空（0 张卡片）。',
    groupLines.length ? `当前分组框：\n${groupLines.join('\n')}` : '',
    '',
    `用户指令：${request}`,
  ].filter(Boolean).join('\n');
}

export function countStreamedActions(rawText) {
  return scanObjects(String(rawText || ''), 'actions').length;
}

function extractJsonObject(text) {
  const raw = String(text || '').trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const candidate = fenced ? fenced[1].trim() : raw;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('模型没有返回有效的画布操作 JSON');
  }
}

export function parseControlPlan(rawText) {
  let parsed;
  try {
    parsed = extractJsonObject(rawText);
  } catch {
    throw new Error('模型没有返回有效的画布操作数据');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('模型返回的操作格式无效');
  }
  const rawActions = Array.isArray(parsed.actions) ? parsed.actions : [];
  const actions = rawActions.filter((item) => item && typeof item === 'object' && typeof item.type === 'string').slice(0, MAX_CONTROL_ACTIONS);
  if (!actions.length) {
    throw new Error('模型没有生成任何画布操作');
  }
  const deleteIds = new Set();
  for (const action of actions) {
    if (action.type === 'delete_cards' && Array.isArray(action.ids)) {
      for (const id of action.ids) if (typeof id === 'string' && id.trim()) deleteIds.add(id.trim());
    }
  }
  return {
    summary: String(parsed.summary || '').trim().slice(0, 200),
    actions,
    deleteCount: deleteIds.size,
  };
}

export function executeControlPlan({
  nodes = [],
  nodeSizes = new Map(),
  plan,
  origin = { x: 220, y: 220 },
  stamp = Date.now(),
  author = 'AI',
  model = null,
  modelValue = null,
} = {}) {
  let list = Array.isArray(nodes) ? nodes.slice() : [];
  const refMap = new Map();
  const resolveId = (raw) => {
    const key = String(raw || '').trim();
    if (!key) return null;
    return refMap.get(key) || key;
  };
  const findNode = (id) => list.find((item) => item.id === id) || null;
  const createdIds = [];
  const deletedIds = [];
  const askCards = [];
  let selectedIds = null;
  let arrange = false;
  let renameCanvas = null;
  let moveToFolder = null;
  let counter = 0;

  const stats = {
    added: 0,
    updated: 0,
    deleted: 0,
    connected: 0,
    grouped: 0,
    recolored: 0,
    asked: 0,
    arranged: 0,
    renamed: 0,
    moved: 0,
  };

  const nextPos = (parentNode) => {
    if (parentNode) return branchPosition(list, parentNode);
    if (!list.length) return { x: Math.round(origin.x), y: Math.round(origin.y) };
    return rootPosition(list);
  };

  for (const action of plan?.actions || []) {
    const type = action.type;

    if (type === 'add_card') {
      const id = `ctrl-${stamp}-${++counter}`;
      const ref = String(action.ref || '').trim();
      if (ref) refMap.set(ref, id);
      const rawParents = [
        resolveId(action.parentId),
        ...(Array.isArray(action.extraParentIds) ? action.extraParentIds.map(resolveId) : []),
      ].filter(Boolean);
      let validParents = [];
      try {
        validParents = checkParents(list, id, rawParents);
      } catch {
        validParents = rawParents.filter((pid) => Boolean(findNode(pid)));
      }
      const [parentId = null, ...extraParentIds] = validParents;
      const parentNode = parentId ? findNode(parentId) : null;
      const pos =
        Number.isFinite(Number(action.x)) && Number.isFinite(Number(action.y))
          ? { x: Math.round(Number(action.x)), y: Math.round(Number(action.y)) }
          : nextPos(parentNode);
      const color = resolveControlColor(action.color);
      const tags = Array.isArray(action.tags)
        ? action.tags.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 20)
        : [];
      const title = String(action.title || action.content || '新卡片').trim().slice(0, 160) || '新卡片';
      const content = String(action.content ?? '').trim().slice(0, 200_000);
      const node = {
        id,
        parentId,
        ...(extraParentIds.length ? { extraParentIds } : {}),
        type: 'thought',
        author,
        model: null,
        title,
        content,
        prompt: null,
        attachments: [],
        x: pos.x,
        y: pos.y,
        status: 'done',
        ...(color ? { color } : {}),
        ...(tags.length ? { tags } : {}),
      };
      list = [...list, node];
      createdIds.push(id);
      stats.added += 1;
      continue;
    }

    if (type === 'update_card') {
      const id = resolveId(action.id);
      const target = id ? findNode(id) : null;
      if (!target || isGroupNode(target)) continue;
      const patch = {};
      if (typeof action.title === 'string' && action.title.trim()) patch.title = action.title.trim().slice(0, 160);
      if (typeof action.content === 'string') patch.content = action.content.slice(0, 200_000);
      if (typeof action.note === 'string') patch.note = action.note.slice(0, 4000);
      if ('color' in action) {
        const c = resolveControlColor(action.color);
        if (c !== undefined) patch.color = c;
      }
      if (Array.isArray(action.tags)) {
        patch.tags = action.tags.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 20);
      }
      if ('parentId' in action) {
        if (action.parentId === null || action.parentId === '') {
          patch.parentId = null;
        } else {
          const nextParent = resolveId(action.parentId);
          try {
            const checked = checkParents(list, target.id, [nextParent, ...(target.extraParentIds || [])]);
            patch.parentId = checked[0] || null;
            patch.extraParentIds = checked.slice(1);
          } catch {
            /* ignore cyclic parent change */
          }
        }
      }
      if (Object.keys(patch).length) {
        list = applyNodeOps(list, [{ op: 'upsert', node: { id: target.id, ...patch } }]);
        stats.updated += 1;
      }
      continue;
    }

    if (type === 'connect') {
      const fromId = resolveId(action.from);
      const toId = resolveId(action.to);
      const fromNode = fromId ? findNode(fromId) : null;
      const toNode = toId ? findNode(toId) : null;
      if (!fromNode || !toNode || fromId === toId || isGroupNode(fromNode) || isGroupNode(toNode)) continue;
      const kind = action.kind === 'reference' ? 'reference' : 'parent';
      if (kind === 'reference') {
        const existing = Array.isArray(toNode.relations) ? toNode.relations : [];
        if (!existing.some((r) => r.targetId === fromId && r.type === 'reference')) {
          list = applyNodeOps(list, [{
            op: 'upsert',
            node: { id: toId, relations: [...existing, { targetId: fromId, type: 'reference' }] },
          }]);
          stats.connected += 1;
        }
      } else {
        try {
          const nextParents = checkParents(list, toId, [
            ...(toNode.parentId ? [toNode.parentId] : []),
            ...(toNode.extraParentIds || []),
            fromId,
          ]);
          const [parentId = null, ...extraParentIds] = nextParents;
          list = applyNodeOps(list, [{ op: 'upsert', node: { id: toId, parentId, extraParentIds } }]);
          stats.connected += 1;
        } catch {
          /* skip cycle */
        }
      }
      continue;
    }

    if (type === 'recolor') {
      const color = resolveControlColor(action.color);
      if (color === undefined || !Array.isArray(action.ids)) continue;
      const targets = new Set(action.ids.map(resolveId).filter((id) => Boolean(id && findNode(id))));
      if (!targets.size) continue;
      list = list.map((node) => (targets.has(node.id) ? { ...node, color } : node));
      stats.recolored += targets.size;
      continue;
    }

    if (type === 'delete_cards') {
      const ids = (Array.isArray(action.ids) ? action.ids : []).map(resolveId).filter(Boolean);
      if (!ids.length) continue;
      const { ops, removed } = removalOps(list, ids, { cascade: action.cascade === true });
      if (removed.length) {
        list = applyNodeOps(list, ops);
        deletedIds.push(...removed);
        stats.deleted += removed.length;
      }
      continue;
    }

    if (type === 'create_group') {
      const id = `group-ctrl-${stamp}-${++counter}`;
      const ref = String(action.ref || '').trim();
      if (ref) refMap.set(ref, id);
      const memberIds = (Array.isArray(action.cardIds) ? action.cardIds : []).map(resolveId).filter(Boolean);
      const targets = memberIds.map(findNode).filter((n) => n && !isGroupNode(n));
      const bounds = groupBoundsForNodes(targets, nodeSizes, { fallbackCenter: nextPos(null) });
      const color = resolveControlColor(action.color) || '';
      const borderStyle = ['solid', 'dashed', 'none'].includes(action.borderStyle) ? action.borderStyle : 'solid';
      const group = createGroupNode({
        id,
        title: String(action.title || '分组').trim().slice(0, 80) || '分组',
        color,
        borderStyle,
        autoFit: targets.length > 0,
        ...bounds,
      });
      list = [...list, group];
      createdIds.push(id);
      stats.grouped += 1;
      continue;
    }

    if (type === 'update_group') {
      const id = resolveId(action.id);
      const target = id ? findNode(id) : null;
      if (!target || !isGroupNode(target)) continue;
      const patch = {};
      if (typeof action.title === 'string' && action.title.trim()) patch.title = action.title.trim().slice(0, 80);
      if ('color' in action) {
        const c = resolveControlColor(action.color);
        if (c !== undefined) patch.color = c;
      }
      if (typeof action.collapsed === 'boolean') patch.collapsed = action.collapsed;
      if (typeof action.locked === 'boolean') patch.locked = action.locked;
      if (Object.keys(patch).length) {
        list = list.map((item) => (item.id === target.id ? { ...item, ...patch } : item));
        stats.updated += 1;
      }
      continue;
    }

    if (type === 'ask_branch') {
      const prompt = String(action.prompt || '').trim();
      if (!prompt) continue;
      const id = `ctrl-ask-${stamp}-${++counter}`;
      const ref = String(action.ref || '').trim();
      if (ref) refMap.set(ref, id);
      const parentId = resolveId(action.parentId);
      const parentNode = parentId ? findNode(parentId) : null;
      const pos = nextPos(parentNode && !isGroupNode(parentNode) ? parentNode : null);
      const card = {
        id,
        parentId: parentNode && !isGroupNode(parentNode) ? parentNode.id : null,
        type: 'conversation',
        author: 'AI',
        model,
        modelValue,
        title: clip(prompt, 60),
        content: prompt,
        prompt,
        attachments: [],
        x: pos.x,
        y: pos.y,
        status: 'queued',
        generationPhase: 'Request queued…',
        contextExclusions: [],
        contextRelations: [],
      };
      list = [...list, card];
      createdIds.push(id);
      askCards.push(card);
      stats.asked += 1;
      continue;
    }

    if (type === 'arrange') {
      arrange = true;
      stats.arranged = 1;
      continue;
    }

    if (type === 'select' && Array.isArray(action.ids)) {
      const valid = action.ids.map(resolveId).filter((id) => Boolean(id && findNode(id)));
      if (valid.length) selectedIds = valid;
      continue;
    }

    if (type === 'rename_canvas' && typeof action.name === 'string' && action.name.trim()) {
      renameCanvas = action.name.replace(/[\r\n]/g, '').trim().slice(0, 80);
      stats.renamed = 1;
      continue;
    }

    if (type === 'move_to_folder' && typeof action.folderName === 'string' && action.folderName.trim()) {
      moveToFolder = action.folderName.trim().slice(0, 60);
      stats.moved = 1;
    }
  }

  return {
    nodes: list,
    createdIds,
    deletedIds,
    selectedIds,
    askCards,
    arrange,
    renameCanvas,
    moveToFolder,
    stats,
    summary: plan?.summary || '',
  };
}
