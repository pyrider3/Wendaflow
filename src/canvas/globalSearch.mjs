function singleLine(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

export function buildSearchSnippet(text, term, maxLen = 110) {
  const clean = singleLine(text);
  if (!clean) return "";
  if (!term) return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
  const idx = clean.toLowerCase().indexOf(term);
  if (idx < 0) return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
  const lead = Math.max(0, idx - 28);
  const tail = Math.min(clean.length, lead + maxLen);
  const prefix = lead > 0 ? "…" : "";
  const suffix = tail < clean.length ? "…" : "";
  return `${prefix}${clean.slice(lead, tail)}${suffix}`;
}

export function searchCanvasNodes(nodes, query, canvasMeta = {}) {
  const list = Array.isArray(nodes) ? nodes : [];
  const term = String(query || "").trim().toLowerCase();
  const canvasId = canvasMeta.canvasId || "";
  const canvasName = canvasMeta.canvasName || "";
  const isCurrentCanvas = Boolean(canvasMeta.isCurrentCanvas);

  const hits = [];
  for (const node of list) {
    if (!node || !node.id) continue;
    const title = String(node.title || "");
    const prompt = String(node.prompt || "");
    const content = String(node.content || "");
    const model = String(node.model || "");
    const tags = Array.isArray(node.tags) ? node.tags.join(" ") : "";
    const vaultPath = String(node.vault?.relativePath || "");

    const titleLow = title.toLowerCase();
    const promptLow = prompt.toLowerCase();
    const contentLow = content.toLowerCase();
    const modelLow = model.toLowerCase();
    const tagsLow = tags.toLowerCase();
    const vaultLow = vaultPath.toLowerCase();

    let score = 0;
    let snippetSource = prompt || content || vaultPath;

    if (!term) {
      score = 1;
    } else {
      if (titleLow === term) score += 120;
      else if (titleLow.startsWith(term)) score += 85;
      else if (titleLow.includes(term)) score += 60;

      if (tagsLow.includes(term)) score += 42;
      if (vaultLow.includes(term)) {
        score += 36;
        if (!promptLow.includes(term) && !contentLow.includes(term)) snippetSource = vaultPath;
      }
      if (promptLow.includes(term)) {
        score += 34;
        snippetSource = prompt;
      }
      if (contentLow.includes(term)) {
        score += 22;
        if (!promptLow.includes(term)) snippetSource = content;
      }
      if (modelLow.includes(term)) score += 12;

      if (score <= 0) continue;
    }

    if (isCurrentCanvas) score += 6;

    hits.push({
      key: `${canvasId}:${node.id}`,
      canvasId,
      canvasName,
      isCurrentCanvas,
      nodeId: node.id,
      nodeType: node.type || "thought",
      title: title || singleLine(prompt || content).slice(0, 48),
      snippet: buildSearchSnippet(snippetSource, term),
      model,
      score,
      order: Number(node.order || 0),
    });
  }

  return hits;
}

export function searchAllCanvases({
  canvases = [],
  activeCanvasId = "",
  activeNodes = [],
  draftsMap = null,
  readCanvasState = null,
  query = "",
  limit = 60,
}) {
  const list = Array.isArray(canvases) ? canvases.filter((c) => c && c.id && !c.trashed && !c.deletedAt) : [];
  const allHits = [];
  let searchedCanvasCount = 0;

  for (const canvas of list) {
    let nodes = null;
    const isCurrentCanvas = canvas.id === activeCanvasId;
    if (isCurrentCanvas) {
      nodes = Array.isArray(activeNodes) ? activeNodes : [];
    } else {
      const draft = draftsMap instanceof Map ? draftsMap.get(canvas.id) : draftsMap?.[canvas.id];
      if (draft && Array.isArray(draft.nodes)) {
        nodes = draft.nodes;
      } else if (typeof readCanvasState === "function") {
        try {
          const stored = readCanvasState(canvas.id);
          nodes = Array.isArray(stored?.nodes) ? stored.nodes : [];
        } catch {
          nodes = [];
        }
      } else {
        nodes = [];
      }
    }
    searchedCanvasCount += 1;
    const hits = searchCanvasNodes(nodes, query, {
      canvasId: canvas.id,
      canvasName: canvas.name || "",
      isCurrentCanvas,
    });
    for (const hit of hits) allHits.push(hit);
  }

  allHits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.isCurrentCanvas !== b.isCurrentCanvas) return a.isCurrentCanvas ? -1 : 1;
    return b.order - a.order;
  });

  return {
    hits: allHits.slice(0, Math.max(1, limit)),
    searchedCanvasCount,
  };
}
