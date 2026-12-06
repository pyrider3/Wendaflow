export const CANVAS_LINK_SCHEME = "wf-canvas://";

function cleanSegment(text) {
  return String(text || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/[\[\]|]/g, "")
    .trim();
}

export function formatCanvasLink(canvasName, cardTitle = "") {
  const canvas = cleanSegment(canvasName);
  const card = cleanSegment(cardTitle).replace(/#/g, "");
  if (!canvas && !card) return "";
  if (canvas && card) return `[[${canvas}#${card}]]`;
  if (canvas) return `[[${canvas}]]`;
  return `[[#${card}]]`;
}

export function buildCanvasLinkHref(canvasName, cardQuery = "") {
  const params = new URLSearchParams();
  if (canvasName) params.set("canvas", canvasName);
  if (cardQuery) params.set("card", cardQuery);
  return `${CANVAS_LINK_SCHEME}open?${params.toString()}`;
}

export function parseCanvasLinkHref(href) {
  if (typeof href !== "string" || !href.startsWith(CANVAS_LINK_SCHEME)) return null;
  try {
    const queryIdx = href.indexOf("?");
    const queryStr = queryIdx >= 0 ? href.slice(queryIdx + 1) : "";
    const params = new URLSearchParams(queryStr);
    const canvasName = (params.get("canvas") || "").trim();
    const cardQuery = (params.get("card") || "").trim();
    if (!canvasName && !cardQuery) return null;
    return { canvasName, cardQuery };
  } catch {
    return null;
  }
}

function parseWikiInner(inner) {
  const raw = String(inner || "").trim();
  if (!raw) return null;
  const pipeIdx = raw.indexOf("|");
  const targetPart = (pipeIdx >= 0 ? raw.slice(0, pipeIdx) : raw).trim();
  const aliasPart = (pipeIdx >= 0 ? raw.slice(pipeIdx + 1) : "").trim();
  if (!targetPart) return null;
  const hashIdx = targetPart.indexOf("#");
  const canvasName = (hashIdx >= 0 ? targetPart.slice(0, hashIdx) : targetPart).trim();
  const cardQuery = (hashIdx >= 0 ? targetPart.slice(hashIdx + 1) : "").trim();
  if (!canvasName && !cardQuery) return null;
  const label = aliasPart || (canvasName && cardQuery ? `${canvasName} · ${cardQuery}` : (canvasName || cardQuery));
  return { canvasName, cardQuery, label };
}

function escapeMarkdownLabel(text) {
  return String(text || "").replace(/\\/g, "\\\\").replace(/\[/g, "\\[").replace(/\]/g, "\\]");
}

function replaceLineWikiLinks(line, onMatch) {
  let out = "";
  let i = 0;
  const len = line.length;
  while (i < len) {
    // Skip inline code spans (`...` or ``...``)
    if (line[i] === "`") {
      let tickEnd = i;
      while (tickEnd < len && line[tickEnd] === "`") tickEnd += 1;
      const tickCount = tickEnd - i;
      const fence = "`".repeat(tickCount);
      const closeIdx = line.indexOf(fence, tickEnd);
      if (closeIdx >= 0) {
        out += line.slice(i, closeIdx + tickCount);
        i = closeIdx + tickCount;
        continue;
      }
      out += line.slice(i, tickEnd);
      i = tickEnd;
      continue;
    }

    // Skip image embed ![[...]]
    if (line[i] === "!" && line[i + 1] === "[" && line[i + 2] === "[") {
      out += "![[";
      i += 3;
      continue;
    }

    // Match [[...]]
    if (line[i] === "[" && line[i + 1] === "[" && line[i + 2] !== "[") {
      const closeIdx = line.indexOf("]]", i + 2);
      if (closeIdx > i + 2) {
        const inner = line.slice(i + 2, closeIdx);
        if (!inner.includes("[") && !inner.includes("]")) {
          const parsed = parseWikiInner(inner);
          if (parsed) {
            const href = buildCanvasLinkHref(parsed.canvasName, parsed.cardQuery);
            onMatch?.({ raw: line.slice(i, closeIdx + 2), ...parsed, href });
            out += `[${escapeMarkdownLabel(parsed.label)}](${href})`;
            i = closeIdx + 2;
            continue;
          }
        }
      }
    }

    out += line[i];
    i += 1;
  }
  return out;
}

export function transformWikiLinks(markdown) {
  const source = String(markdown || "");
  if (!source.includes("[[")) return source;
  const lines = source.split("\n");
  let activeFenceChar = "";
  let activeFenceLen = 0;
  const out = lines.map((line) => {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const ch = marker[0];
      if (!activeFenceChar) {
        activeFenceChar = ch;
        activeFenceLen = marker.length;
      } else if (ch === activeFenceChar && marker.length >= activeFenceLen && /^\s*$/.test(line.slice(fenceMatch[0].length))) {
        activeFenceChar = "";
        activeFenceLen = 0;
      }
      return line;
    }
    if (activeFenceChar || !line.includes("[[")) return line;
    return replaceLineWikiLinks(line);
  });
  return out.join("\n");
}

export function extractWikiLinks(markdown) {
  const source = String(markdown || "");
  if (!source.includes("[[")) return [];
  const found = [];
  const lines = source.split("\n");
  let activeFenceChar = "";
  let activeFenceLen = 0;
  for (const line of lines) {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const ch = marker[0];
      if (!activeFenceChar) {
        activeFenceChar = ch;
        activeFenceLen = marker.length;
      } else if (ch === activeFenceChar && marker.length >= activeFenceLen && /^\s*$/.test(line.slice(fenceMatch[0].length))) {
        activeFenceChar = "";
        activeFenceLen = 0;
      }
      continue;
    }
    if (activeFenceChar || !line.includes("[[")) continue;
    replaceLineWikiLinks(line, (match) => found.push(match));
  }
  return found;
}

export function resolveCanvasLink(canvases, canvasName, activeCanvasId = "") {
  const list = Array.isArray(canvases) ? canvases : [];
  const target = String(canvasName || "").trim();
  if (!target) {
    return list.find((item) => item.id === activeCanvasId) || null;
  }
  const lower = target.toLowerCase();
  const byId = list.find((item) => item.id === target);
  if (byId) return byId;
  const exactName = list.find((item) => String(item.name || "").trim() === target);
  if (exactName) return exactName;
  const ciName = list.find((item) => String(item.name || "").trim().toLowerCase() === lower);
  if (ciName) return ciName;
  const partials = list
    .filter((item) => String(item.name || "").toLowerCase().includes(lower))
    .sort((a, b) => String(a.name || "").length - String(b.name || "").length);
  return partials[0] || null;
}

export function resolveNodeInCanvas(nodes, cardQuery) {
  const list = Array.isArray(nodes) ? nodes : [];
  const target = String(cardQuery || "").trim();
  if (!target) return null;
  const lower = target.toLowerCase();
  const byId = list.find((item) => item.id === target);
  if (byId) return byId;
  const exactTitle = list.find((item) => String(item.title || "").trim().toLowerCase() === lower);
  if (exactTitle) return exactTitle;
  const titlePartial = list.find((item) => String(item.title || "").toLowerCase().includes(lower));
  if (titlePartial) return titlePartial;
  const promptPartial = list.find((item) => String(item.prompt || "").toLowerCase().includes(lower));
  if (promptPartial) return promptPartial;
  const contentPartial = list.find((item) => String(item.content || "").toLowerCase().includes(lower));
  return contentPartial || null;
}
