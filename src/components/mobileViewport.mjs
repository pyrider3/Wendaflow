export const MOBILE_BREAKPOINT = 700;
export const LONG_PRESS_MS = 460;
export const LONG_PRESS_MOVE_PX = 10;
export const KEYBOARD_OPEN_THRESHOLD = 100;

export function isPhoneViewport(width) {
  return Number.isFinite(width) && width > 0 && width <= MOBILE_BREAKPOINT;
}

export function shouldCancelLongPress(start, current, threshold = LONG_PRESS_MOVE_PX) {
  if (!start || !current) return false;
  return Math.hypot((current.x ?? 0) - (start.x ?? 0), (current.y ?? 0) - (start.y ?? 0)) > threshold;
}

/**
 * Estimates soft-keyboard occlusion at the bottom of the viewport using VisualViewport.
 * Ignores tiny chrome fluctuations (< 100px) so URL-bar collapse never flickers keyboard state.
 */
export function computeKeyboardInset(layoutHeight, visualViewport) {
  if (!Number.isFinite(layoutHeight) || layoutHeight <= 0 || !visualViewport) return 0;
  const vvHeight = Number(visualViewport.height);
  const vvOffsetTop = Number(visualViewport.offsetTop || 0);
  if (!Number.isFinite(vvHeight) || vvHeight <= 0) return 0;
  const raw = Math.round(layoutHeight - (vvHeight + vvOffsetTop));
  if (raw < KEYBOARD_OPEN_THRESHOLD) return 0;
  return Math.min(raw, Math.round(layoutHeight * 0.72));
}

export function isKeyboardOpen(inset) {
  return Number.isFinite(inset) && inset >= KEYBOARD_OPEN_THRESHOLD;
}

/**
 * Computes exact VisualViewport box & soft-keyboard state for mobile web (especially iOS Safari).
 * Unlike `layoutHeight - (vv.height + vv.offsetTop)` (which drops to 0 and oscillates whenever
 * iOS Safari scrolls `offsetTop` during keyboard opening), this pins `.app-shell` directly to
 * `(vv.offsetLeft, vv.offsetTop, vv.width, vv.height)` and detects the keyboard with hysteresis
 * from `windowHeight - vv.height` so Safari toolbar shifts never flicker `.kb-open`.
 */
export function computeVisualViewportLayout(windowWidth, windowHeight, visualViewport, prevOpen = false) {
  const safeW = Number.isFinite(windowWidth) && windowWidth > 0 ? Math.round(windowWidth) : 0;
  const safeH = Number.isFinite(windowHeight) && windowHeight > 0 ? Math.round(windowHeight) : 0;
  if (!visualViewport) {
    return { width: safeW, height: safeH, offsetTop: 0, offsetLeft: 0, keyboardHeight: 0, keyboardOpen: false };
  }
  const width = Number.isFinite(visualViewport.width) && visualViewport.width > 0 ? Math.round(visualViewport.width) : safeW;
  const height = Number.isFinite(visualViewport.height) && visualViewport.height > 0 ? Math.round(visualViewport.height) : safeH;
  const offsetTop = Math.max(0, Math.round(Number(visualViewport.offsetTop) || 0));
  const offsetLeft = Math.max(0, Math.round(Number(visualViewport.offsetLeft) || 0));
  const rawShrink = Math.max(0, safeH - height);
  const threshold = prevOpen ? 64 : 115;
  const keyboardOpen = rawShrink >= threshold && rawShrink <= Math.round(safeH * 0.78);
  return {
    width,
    height,
    offsetTop,
    offsetLeft,
    keyboardHeight: keyboardOpen ? rawShrink : 0,
    keyboardOpen,
  };
}

function readNodeBox(node, nodeSizes) {
  const measured = nodeSizes && typeof nodeSizes.get === 'function' ? nodeSizes.get(node.id) : null;
  const isGroup = node.type === 'group';
  const width = measured?.width || node.manualWidth || (isGroup ? 360 : 224);
  const height = measured?.height || node.manualHeight || (isGroup ? 240 : 110);
  return { x: Number(node.x) || 0, y: Number(node.y) || 0, width, height };
}

function pickMobileAnchorNode(nodes, preferredId) {
  if (!Array.isArray(nodes) || !nodes.length) return null;
  if (preferredId) {
    const exact = nodes.find((node) => node.id === preferredId);
    if (exact) return exact;
  }
  const cards = nodes.filter((node) => node.type !== 'group');
  const pool = cards.length ? cards : nodes;
  // Prefer the root or most recently created card so opening a large canvas lands on meaningful content.
  let best = pool[0];
  let bestStamp = Number(best.updatedAt || best.createdAt || 0) || 0;
  for (let i = 1; i < pool.length; i += 1) {
    const candidate = pool[i];
    const stamp = Number(candidate.updatedAt || candidate.createdAt || 0) || 0;
    if (stamp > bestStamp) {
      best = candidate;
      bestStamp = stamp;
    }
  }
  return best;
}

/**
 * Computes a readable initial or focus viewport on narrow phone screens.
 * Small canvases that already fit cleanly (zoom >= 0.58) show the whole graph;
 * larger canvases focus the active/newest card at a readable phone scale instead of
 * shrinking every card into 4px unreadable specks.
 */
export function computeMobileFocusViewport(nodes, nodeSizes, rect, options = {}) {
  if (!Array.isArray(nodes) || !nodes.length || !rect || !rect.width || !rect.height) return null;
  const {
    preferredId = null,
    topInset = 68,
    bottomInset = 132,
    sideInset = 18,
    fitAllMinZoom = 0.58,
  } = options;

  const availW = Math.max(200, rect.width - sideInset * 2);
  const availH = Math.max(180, rect.height - topInset - bottomInset);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    const box = readNodeBox(node, nodeSizes);
    if (box.x < minX) minX = box.x;
    if (box.y < minY) minY = box.y;
    if (box.x + box.width > maxX) maxX = box.x + box.width;
    if (box.y + box.height > maxY) maxY = box.y + box.height;
  }

  const graphW = Math.max(180, maxX - minX);
  const graphH = Math.max(100, maxY - minY);
  const fullZoom = Math.min(1, Math.min(availW / graphW, availH / graphH));

  if (fullZoom >= fitAllMinZoom) {
    return {
      x: sideInset + (availW - graphW * fullZoom) / 2 - minX * fullZoom,
      y: topInset + (availH - graphH * fullZoom) / 2 - minY * fullZoom,
      zoom: fullZoom,
    };
  }

  const anchor = pickMobileAnchorNode(nodes, preferredId);
  if (!anchor) return null;
  const box = readNodeBox(anchor, nodeSizes);
  const isGroup = anchor.type === 'group';
  const targetRatioW = isGroup ? 0.92 : 0.86;
  const rawZoom = Math.min((availW * targetRatioW) / Math.max(120, box.width), (availH * 0.84) / Math.max(80, box.height));
  const minZoom = isGroup ? 0.45 : 0.72;
  const maxZoom = isGroup ? 0.96 : 1.08;
  const zoom = Math.max(minZoom, Math.min(maxZoom, rawZoom));
  const centerX = sideInset + availW / 2;
  const centerY = topInset + availH * 0.46;

  return {
    x: centerX - (box.x + box.width / 2) * zoom,
    y: centerY - (box.y + box.height / 2) * zoom,
    zoom,
  };
}

export function stepMobileZoom(viewport, rect, direction, options = {}) {
  if (!viewport || !rect || !rect.width || !rect.height) return viewport;
  const { min = 0.08, max = 2.2, factor = 1.28 } = options;
  const currentZoom = Number(viewport.zoom) || 1;
  const nextZoom = Math.max(min, Math.min(max, direction > 0 ? currentZoom * factor : currentZoom / factor));
  const cx = rect.width / 2;
  const cy = rect.height / 2;
  const worldX = (cx - viewport.x) / currentZoom;
  const worldY = (cy - viewport.y) / currentZoom;
  return {
    x: cx - worldX * nextZoom,
    y: cy - worldY * nextZoom,
    zoom: nextZoom,
  };
}

/**
 * Decides whether a single-finger touch gesture starting on a card/group should pan
 * the canvas rather than dragging the card. On phones, cards fill most of the viewport,
 * so unselected cards, card markdown bodies, and group interiors always pan smoothly;
 * tapping selects the card and dragging an already-selected card's header moves it.
 */
export function shouldTouchPanFromCard({ isSelected = false, isGroup = false, inMarkdown = false, inGroupHeader = false } = {}) {
  if (inMarkdown) return true;
  if (!isSelected) return true;
  if (isGroup && !inGroupHeader) return true;
  return false;
}

/**
 * Tracks exponentially smoothed touch velocity (px/ms) for natural release momentum.
 */
export function updatePanVelocity(pan, clientX, clientY, now) {
  if (!pan) return;
  const prevX = pan.lastX ?? pan.startX;
  const prevY = pan.lastY ?? pan.startY;
  const prevT = pan.lastT ?? now;
  const dt = now - prevT;
  if (dt >= 4 && dt <= 120) {
    const instVx = (clientX - prevX) / dt;
    const instVy = (clientY - prevY) / dt;
    const blend = 0.55;
    pan.vx = (pan.vx || 0) * (1 - blend) + instVx * blend;
    pan.vy = (pan.vy || 0) * (1 - blend) + instVy * blend;
  } else if (dt > 120) {
    pan.vx = 0;
    pan.vy = 0;
  }
  pan.lastX = clientX;
  pan.lastY = clientY;
  pan.lastT = now;
}

/**
 * Advances one frame of time-normalized touch pan inertia (works consistently at 60/90/120Hz).
 */
export function stepPanInertia(viewport, velocity, elapsedMs = 1000 / 60) {
  const dt = Math.min(48, Math.max(1, Number(elapsedMs) || 1000 / 60));
  const friction = Math.pow(0.935, dt / (1000 / 60));
  const vx = (velocity?.vx || 0) * friction;
  const vy = (velocity?.vy || 0) * friction;
  const next = {
    x: viewport.x + vx * dt,
    y: viewport.y + vy * dt,
    zoom: viewport.zoom,
  };
  const settled = Math.hypot(vx, vy) < 0.035;
  return { viewport: next, velocity: { vx, vy }, settled };
}

