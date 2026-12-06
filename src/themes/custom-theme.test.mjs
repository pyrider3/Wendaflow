import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CUSTOM_PRESETS, DEFAULT_CUSTOM_THEME, customThemeVars, normalizeCustomTheme } from './custom-theme.mjs';
import { resolveThemeAttributes } from './themeMeta.mjs';

test('old five-colour custom themes carry over', () => {
  const t = normalizeCustomTheme({ background: '#101010', surface: '#202020', text: '#eeeeee', accent: '#ff0066', grid: '#333333' });
  assert.equal(t.version, 2);
  assert.equal(t.background, '#101010');
  assert.equal(t.card, '#202020');
  assert.equal(t.text, '#eeeeee');
  assert.equal(t.body, '#eeeeee');
  assert.equal(t.accent, '#ff0066');
  assert.equal(t.selection, '#ff0066');
  assert.equal(t.grid, '#333333');
});

test('bad values fall back to defaults and numbers are clamped', () => {
  const t = normalizeCustomTheme({ version: 2, background: 'red', radius: 99, borderWidth: -2, shadow: 'weird', font: 'comic', gridSize: '30' });
  assert.equal(t.background, DEFAULT_CUSTOM_THEME.background);
  assert.equal(t.radius, 24);
  assert.equal(t.borderWidth, 0);
  assert.equal(t.shadow, 'soft');
  assert.equal(t.font, 'system');
  assert.equal(t.gridSize, 30);
  assert.deepEqual(normalizeCustomTheme(null), DEFAULT_CUSTOM_THEME);
});

test('tone follows the background and every preset is complete', () => {
  assert.equal(customThemeVars(DEFAULT_CUSTOM_THEME).tone, 'light');
  assert.equal(customThemeVars({ version: 2, ...CUSTOM_PRESETS.night }).tone, 'dark');
  for (const preset of Object.values(CUSTOM_PRESETS)) assert.deepEqual(normalizeCustomTheme({ version: 2, ...preset }), { ...DEFAULT_CUSTOM_THEME, ...preset });
});

test('variables reflect shape choices', () => {
  const { vars, grid } = customThemeVars({ version: 2, radius: 4, cardOpacity: 80, shadow: 'none', gridStyle: 'lines', font: 'mono' });
  assert.equal(vars['--custom-radius'], '4px');
  assert.match(vars['--custom-card'], /^rgba\(.*0\.8\)$/);
  assert.notEqual(vars['--custom-blur'], 'none');
  assert.equal(vars['--custom-shadow'], 'none');
  assert.equal(grid, 'lines');
  assert.match(vars['--custom-font'], /monospace/);
});

test('blueprint theme uses cyanotype crosshairs, square drafting frames, oklab fallback, and forced-colors fallback', () => {
  const css = fs.readFileSync(new URL('./gallery.css', import.meta.url), 'utf8');
  assert.match(css, /:root\[data-theme="blueprint"\]\s*\{[^}]*--bp-oklab:/s);
  assert.match(css, /@supports\s*\(background:\s*linear-gradient\(in oklab, white, black\)\)/);
  assert.match(css, /:root\[data-theme="blueprint"\]\s+\.canvas\s*\{[^}]*conic-gradient\(from 270deg at 9px 1px/s);
  assert.match(css, /:root\[data-theme="blueprint"\]\s+\.canvas:not\(\.file-drag-active\)::before/);
  assert.match(css, /:root\[data-theme="blueprint"\]\s+\.canvas\s+\.node,\s*:root\[data-theme="blueprint"\]\s+\.canvas\s+\.node\.thought\.text-thought:not\(\.inline-editing\)/);
  assert.match(css, /:root\[data-theme="blueprint"\]\s+\.canvas\s+\.node::before\s*\{[^}]*inset:\s*-7px;/s);
  assert.match(css, /:root\[data-theme="blueprint"\]\s+\.canvas\s+\.node::after\s*\{[^}]*inset:\s*3px;/s);
  assert.match(css, /@media \(forced-colors: active\)\s*\{[^}]*:root\[data-theme="blueprint"\]/s);
});

test('dark theme card and swatch coloring avoids Chromium oklch(from ...) powerless-hue red shift', () => {
  const darkPopovers = fs.readFileSync(new URL('./dark-popovers.css', import.meta.url), 'utf8');
  const darkControls = fs.readFileSync(new URL('./dark-controls.css', import.meta.url), 'utf8');
  assert.doesNotMatch(darkPopovers, /oklch\(from\s+var\(--(?:node-tint|swatch)\)/);
  assert.match(darkPopovers, /var\(--node-accent,\s*var\(--node-tint\)\)/);
  assert.match(darkPopovers, /var\(--swatch-dark,\s*var\(--swatch\)\)/);
  assert.match(darkControls, /var\(--node-accent,\s*var\(--node-tint\)\)/);
});

test('resolveThemeAttributes classifies light, dark, base, gallery, and custom themes cleanly', () => {
  assert.deepEqual(resolveThemeAttributes('contrast-light'), { theme: 'contrast-light', tone: 'light', themeKind: 'base' });
  assert.deepEqual(resolveThemeAttributes('contrast-black'), { theme: 'contrast-black', tone: 'dark', themeKind: 'base' });
  assert.deepEqual(resolveThemeAttributes('obsidian'), { theme: 'obsidian', tone: 'dark', themeKind: 'gallery' });
  assert.deepEqual(resolveThemeAttributes('fog'), { theme: 'fog', tone: 'light', themeKind: 'gallery' });
  assert.deepEqual(resolveThemeAttributes('custom', 'dark'), { theme: 'custom', tone: 'dark', themeKind: 'gallery' });
  assert.deepEqual(resolveThemeAttributes('custom', 'light'), { theme: 'custom', tone: 'light', themeKind: 'gallery' });
});

test('dark theme fallback button rules stay at zero specificity so styled controls never get outer hover boxes', () => {
  const presets = fs.readFileSync(new URL('./presets.css', import.meta.url), 'utf8');
  const gallery = fs.readFileSync(new URL('./gallery.css', import.meta.url), 'utf8');
  assert.doesNotMatch(presets, /:where\([^)]+\)\s+button\b/);
  assert.match(presets, /:where\(:root\[data-theme\]\[data-tone="dark"\]\s+button:hover\)/);
  assert.match(presets, /:where\(:root\[data-theme\]\[data-tone="dark"\]\s+:is\(button,\s*input,\s*select,\s*textarea\)\)/);
  assert.match(gallery, /:where\(:root\[data-theme-kind="gallery"\]\s+:is\(button,\s*input,\s*select,\s*textarea\)\)/);
});
