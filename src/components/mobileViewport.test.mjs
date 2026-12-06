import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  LONG_PRESS_MS,
  LONG_PRESS_MOVE_PX,
  isPhoneViewport,
  shouldCancelLongPress,
  computeKeyboardInset,
  computeVisualViewportLayout,
  isKeyboardOpen,
  computeMobileFocusViewport,
  stepMobileZoom,
  shouldTouchPanFromCard,
  updatePanVelocity,
  stepPanInertia,
} from './mobileViewport.mjs';
import { shouldSwipeDismiss } from './useSwipeDismiss.js';

test('isPhoneViewport matches 700px mobile breakpoint', () => {
  assert.equal(isPhoneViewport(360), true);
  assert.equal(isPhoneViewport(390), true);
  assert.equal(isPhoneViewport(700), true);
  assert.equal(isPhoneViewport(701), false);
  assert.equal(isPhoneViewport(1280), false);
  assert.equal(isPhoneViewport(0), false);
});

test('long-press movement cancellation threshold works cleanly', () => {
  assert.equal(LONG_PRESS_MS >= 350 && LONG_PRESS_MS <= 600, true);
  assert.equal(shouldCancelLongPress({ x: 100, y: 200 }, { x: 104, y: 205 }), false);
  assert.equal(shouldCancelLongPress({ x: 100, y: 200 }, { x: 100 + LONG_PRESS_MOVE_PX + 1, y: 200 }), true);
  assert.equal(shouldCancelLongPress({ x: 100, y: 200 }, { x: 108, y: 208 }), true);
});

test('computeKeyboardInset ignores small URL-bar shifts and tracks real soft keyboards', () => {
  assert.equal(computeKeyboardInset(844, { height: 844, offsetTop: 0 }), 0);
  assert.equal(computeKeyboardInset(844, { height: 790, offsetTop: 0 }), 0);
  assert.equal(isKeyboardOpen(computeKeyboardInset(844, { height: 790, offsetTop: 0 })), false);

  const kb = computeKeyboardInset(844, { height: 510, offsetTop: 0 });
  assert.equal(kb, 334);
  assert.equal(isKeyboardOpen(kb), true);

  // Account for visualViewport.offsetTop when iOS scrolls the visual viewport.
  assert.equal(computeKeyboardInset(844, { height: 510, offsetTop: 44 }), 290);
});

test('computeVisualViewportLayout stays stable when iOS Safari shifts offsetTop during keyboard open', () => {
  // Safari toolbar collapse (small shrink) must not trigger keyboard open
  const bar = computeVisualViewportLayout(390, 844, { width: 390, height: 790, offsetTop: 0, offsetLeft: 0 }, false);
  assert.equal(bar.keyboardOpen, false);
  assert.equal(bar.height, 790);

  // iOS Safari opens keyboard AND scrolls visualViewport.offsetTop by 300px:
  // keyboardOpen MUST remain true (never drop to false and oscillate!).
  const iosOpen = computeVisualViewportLayout(390, 844, { width: 390, height: 508, offsetTop: 300, offsetLeft: 0 }, false);
  assert.equal(iosOpen.keyboardOpen, true);
  assert.equal(iosOpen.keyboardHeight, 336);
  assert.equal(iosOpen.offsetTop, 300);
  assert.equal(iosOpen.height, 508);

  // Hysteresis keeps keyboardOpen true while animating around 80px shrink, closes below 64px
  const mid = computeVisualViewportLayout(390, 844, { width: 390, height: 760, offsetTop: 0, offsetLeft: 0 }, true);
  assert.equal(mid.keyboardOpen, true);
  const closed = computeVisualViewportLayout(390, 844, { width: 390, height: 800, offsetTop: 0, offsetLeft: 0 }, true);
  assert.equal(closed.keyboardOpen, false);
});

test('computeMobileFocusViewport keeps large canvases readable instead of 0.07x specks', () => {
  const wideNodes = Array.from({ length: 40 }, (_, i) => ({
    id: `n-${i}`,
    type: 'conversation',
    x: (i % 10) * 460,
    y: Math.floor(i / 10) * 320,
    createdAt: 1000 + i,
  }));
  const sizes = new Map(wideNodes.map((n) => [n.id, { width: 290, height: 180 }]));
  const rect = { width: 390, height: 844 };

  const vp = computeMobileFocusViewport(wideNodes, sizes, rect, { preferredId: 'n-5' });
  assert.ok(vp, 'returns a viewport');
  assert.ok(vp.zoom >= 0.72 && vp.zoom <= 1.08, `expected readable mobile zoom, got ${vp.zoom}`);
  // The preferred card center should land right in the middle of the 390px viewport.
  const target = wideNodes[5];
  const screenCenterX = vp.x + (target.x + 145) * vp.zoom;
  assert.ok(Math.abs(screenCenterX - 195) < 2, `card centered horizontally: ${screenCenterX}`);
});

test('computeMobileFocusViewport fits small canvases completely when zoom stays readable', () => {
  const smallNodes = [
    { id: 'a', type: 'thought', x: 0, y: 0 },
    { id: 'b', type: 'thought', x: 260, y: 40 },
  ];
  const sizes = new Map([
    ['a', { width: 200, height: 90 }],
    ['b', { width: 200, height: 90 }],
  ]);
  const vp = computeMobileFocusViewport(smallNodes, sizes, { width: 390, height: 844 });
  assert.ok(vp.zoom >= 0.58 && vp.zoom <= 1, `small graph fits whole at zoom ${vp.zoom}`);
});

test('stepMobileZoom zooms around screen center and clamps within bounds', () => {
  const rect = { width: 390, height: 844 };
  const start = { x: 100, y: 200, zoom: 0.5 };
  const zoomedIn = stepMobileZoom(start, rect, 1);
  assert.ok(zoomedIn.zoom > start.zoom);
  // World coordinate under screen center stays invariant.
  const beforeWorldX = (rect.width / 2 - start.x) / start.zoom;
  const afterWorldX = (rect.width / 2 - zoomedIn.x) / zoomedIn.zoom;
  assert.ok(Math.abs(beforeWorldX - afterWorldX) < 0.01);

  const clampedMax = stepMobileZoom({ x: 0, y: 0, zoom: 2.15 }, rect, 1);
  assert.equal(clampedMax.zoom, 2.2);
});

test('mobile CSS keeps Apple-minimal chrome, eliminates dead gutters, and locks touch panning', () => {
  const mobileCss = fs.readFileSync(new URL('./mobile.css', import.meta.url), 'utf8');
  const ctxCss = fs.readFileSync(new URL('./context-menu.css', import.meta.url), 'utf8');
  assert.match(mobileCss, /mobile-dock/, 'mobile.css styles the single floating bottom capsule');
  assert.match(mobileCss, /mobile-more-menu/, 'mobile.css styles the Apple-style overflow popover menu');
  assert.match(mobileCss, /canvas-manager/, 'mobile.css overrides canvas-manager positioning');
  assert.match(mobileCss, /parallel-pop/, 'mobile.css keeps parallel-pop inside viewport');
  assert.match(mobileCss, /export-menu/, 'mobile.css keeps export-menu inside viewport');
  assert.match(mobileCss, /--vvh/, 'mobile.css pins app-shell to VisualViewport height');
  assert.match(mobileCss, /mobile-composer-plus/, 'mobile.css styles ChatGPT-style compact composer pill');
  assert.match(mobileCss, /100dvh/, 'mobile.css uses dynamic viewport height fallback');
  assert.match(mobileCss, /touch-action:\s*none/, 'mobile.css locks touch-action on canvas descendants');
  assert.match(mobileCss, /overscroll-behavior:\s*none/, 'mobile.css prevents browser pull-to-refresh / overscroll');
  assert.match(ctxCss, /data-mobile-popover="true"/, 'context-menu.css uses compact floating mobile popover instead of full-screen sheet');
});

test('shouldTouchPanFromCard pans from unselected cards, markdown bodies, and group interiors', () => {
  assert.equal(shouldTouchPanFromCard({ isSelected: false, isGroup: false, inMarkdown: false }), true);
  assert.equal(shouldTouchPanFromCard({ isSelected: true, isGroup: false, inMarkdown: true }), true);
  assert.equal(shouldTouchPanFromCard({ isSelected: true, isGroup: false, inMarkdown: false }), false);
  assert.equal(shouldTouchPanFromCard({ isSelected: false, isGroup: true, inGroupHeader: true }), true);
  assert.equal(shouldTouchPanFromCard({ isSelected: true, isGroup: true, inGroupHeader: false }), true);
  assert.equal(shouldTouchPanFromCard({ isSelected: true, isGroup: true, inGroupHeader: true }), false);
});

test('touch pan velocity and time-normalized inertia decay smoothly to rest', () => {
  const pan = { startX: 200, startY: 200, lastX: 200, lastY: 200, lastT: 100, vx: 0, vy: 0 };
  updatePanVelocity(pan, 160, 220, 116);
  updatePanVelocity(pan, 120, 240, 132);
  assert.ok(pan.vx < -1.5, `negative x velocity: ${pan.vx}`);
  assert.ok(pan.vy > 0.7, `positive y velocity: ${pan.vy}`);

  let vp = { x: 0, y: 0, zoom: 1 };
  let vel = { vx: pan.vx, vy: pan.vy };
  let steps = 0;
  while (steps < 160) {
    const out = stepPanInertia(vp, vel, 16.67);
    vp = out.viewport;
    vel = out.velocity;
    steps += 1;
    if (out.settled) break;
  }
  assert.ok(steps > 10 && steps < 120, `inertia settles naturally in ${steps} frames`);
  assert.ok(vp.x < -100 && vp.y > 40, `viewport glided with flick momentum: ${JSON.stringify(vp)}`);
});

test('swipe-to-dismiss threshold and flick velocity behave like native iOS sheets', () => {
  assert.equal(shouldSwipeDismiss(20, 0.2), false);
  assert.equal(shouldSwipeDismiss(75, 0.1), true);
  assert.equal(shouldSwipeDismiss(35, 0.7), true);
  assert.equal(shouldSwipeDismiss(10, 0.9), false);
});

test('PWA index.html uses relative sub-path URLs and service worker avoids caching API routes', () => {
  const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const sw = fs.readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
  assert.match(html, /href="\.\/manifest\.webmanifest"/);
  assert.match(html, /href="\.\/icons\/apple-touch-icon\.png"/);
  assert.match(html, /href="\.\/wonderful-mark\.svg"/);
  assert.match(sw, /api\|cloud\|v1/);
  assert.match(sw, /request\.mode === "navigate"/);
  assert.match(sw, /\\\/icons\\\/[\s\S]*manifest\\\.webmanifest\$[\s\S]*networkFirst\(request\)/);
  assert.doesNotMatch(sw, /\\\/\(assets\|icons\)\\\//);
});
