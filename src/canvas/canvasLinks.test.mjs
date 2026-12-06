import test from "node:test";
import assert from "node:assert/strict";
import {
  formatCanvasLink,
  parseCanvasLinkHref,
  transformWikiLinks,
  extractWikiLinks,
  resolveCanvasLink,
  resolveNodeInCanvas,
} from "./canvasLinks.mjs";
import { searchAllCanvases } from "./globalSearch.mjs";
import { threadIndex, listThreads } from "./thread.mjs";

test("formatCanvasLink and parseCanvasLinkHref round-trip canvas and card targets", () => {
  assert.equal(formatCanvasLink("产品架构", "数据库选型"), "[[产品架构#数据库选型]]");
  assert.equal(formatCanvasLink("产品架构"), "[[产品架构]]");

  const transformed = transformWikiLinks("参考 [[产品架构#数据库选型]] 和 [[调研笔记|调研]]。");
  const links = extractWikiLinks("参考 [[产品架构#数据库选型]] 和 [[调研笔记|调研]]。");
  assert.equal(links.length, 2);
  assert.equal(links[0].canvasName, "产品架构");
  assert.equal(links[0].cardQuery, "数据库选型");
  assert.equal(links[0].label, "产品架构 · 数据库选型");
  assert.equal(links[1].label, "调研");

  const parsed = parseCanvasLinkHref(links[0].href);
  assert.deepEqual(parsed, { canvasName: "产品架构", cardQuery: "数据库选型" });
  assert.ok(transformed.includes("wf-canvas://open?"));
});

test("transformWikiLinks ignores fenced code blocks, inline code, and image embeds", () => {
  const md = [
    "普通 [[产品画布]] 链接",
    "行内代码 `[[不要转义]]` 和图片 ![[photo.png]]",
    "```js",
    "const x = '[[代码块里不要转义]]';",
    "```",
    "结尾 [[#同画布卡片]]",
  ].join("\n");

  const out = transformWikiLinks(md);
  const links = extractWikiLinks(md);
  assert.equal(links.length, 2);
  assert.equal(links[0].canvasName, "产品画布");
  assert.equal(links[1].canvasName, "");
  assert.equal(links[1].cardQuery, "同画布卡片");
  assert.ok(out.includes("`[[不要转义]]`"));
  assert.ok(out.includes("![[photo.png]]"));
  assert.ok(out.includes("const x = '[[代码块里不要转义]]';"));
});

test("resolveCanvasLink and resolveNodeInCanvas match exact, case-insensitive, and partial queries", () => {
  const canvases = [
    { id: "c-1", name: "System Architecture" },
    { id: "c-2", name: "产品规划" },
  ];
  assert.equal(resolveCanvasLink(canvases, "system architecture", "c-2")?.id, "c-1");
  assert.equal(resolveCanvasLink(canvases, "规划", "c-1")?.id, "c-2");
  assert.equal(resolveCanvasLink(canvases, "", "c-2")?.id, "c-2");

  const nodes = [
    { id: "n-1", title: "SQLite vs Postgres", prompt: "compare storage", content: "details" },
    { id: "n-2", title: "缓存策略", prompt: "redis ttl", content: "use lru" },
  ];
  assert.equal(resolveNodeInCanvas(nodes, "缓存策略")?.id, "n-2");
  assert.equal(resolveNodeInCanvas(nodes, "postgres")?.id, "n-1");
  assert.equal(resolveNodeInCanvas(nodes, "lru")?.id, "n-2");
});

test("searchAllCanvases searches live active canvas, drafts, and persisted canvases with ranking", () => {
  const canvases = [
    { id: "c-1", name: "当前画布" },
    { id: "c-2", name: "后端设计" },
    { id: "c-3", name: "废弃画布", trashed: true },
  ];
  const activeNodes = [
    { id: "a-1", type: "conversation", title: "部署流程", prompt: "deploy", content: "提到一点缓存概念", order: 1 },
  ];
  const stored = {
    "c-2": {
      nodes: [
        { id: "b-1", type: "thought", title: "缓存架构", prompt: "", content: "多级缓存设计", order: 5 },
      ],
    },
    "c-3": {
      nodes: [
        { id: "x-1", type: "thought", title: "缓存旧稿", content: "ignored" },
      ],
    },
  };

  const { hits, searchedCanvasCount } = searchAllCanvases({
    canvases,
    activeCanvasId: "c-1",
    activeNodes,
    readCanvasState: (id) => stored[id],
    query: "缓存",
  });

  assert.equal(searchedCanvasCount, 2);
  assert.equal(hits.length, 2);
  // Exact/startsWith title match in c-2 outranks body-only match in current canvas
  assert.equal(hits[0].canvasId, "c-2");
  assert.equal(hits[0].nodeId, "b-1");
  assert.equal(hits[1].canvasId, "c-1");
  assert.equal(hits[1].nodeId, "a-1");
});

test("listThreads lists root conversation threads sorted by most recent activity", () => {
  const nodes = [
    { id: "r1", type: "conversation", title: "老话题", order: 1 },
    { id: "c1", type: "conversation", parentId: "r1", title: "老话题续", order: 2 },
    { id: "r2", type: "conversation", title: "新话题", order: 3 },
    { id: "g1", type: "group", title: "分组不算对话", order: 10 },
  ];
  const threads = listThreads(threadIndex(nodes));
  assert.equal(threads.length, 2);
  assert.equal(threads[0].rootId, "r2");
  assert.equal(threads[0].leafId, "r2");
  assert.equal(threads[1].rootId, "r1");
  assert.equal(threads[1].leafId, "c1");
  assert.equal(threads[1].count, 2);
});
