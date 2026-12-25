import test from 'node:test';
import assert from 'node:assert/strict';
import { withToolDirs, antigravityAppInstalled } from './tool-path.mjs';

test('usual install folders are added after the existing PATH, once, and only if they exist', () => {
  const there = new Set(['/Users/a/.local/bin', '/opt/homebrew/bin', '/usr/local/bin']);
  assert.equal(withToolDirs('/usr/local/bin:/usr/bin', '/Users/a', (dir) => there.has(dir)), '/usr/local/bin:/usr/bin:/Users/a/.local/bin:/opt/homebrew/bin');
});

test('the Antigravity app is told apart from its command line on macOS only', () => {
  const exists = (file) => file === '/Applications/Antigravity.app';
  assert.equal(antigravityAppInstalled('/Users/a', 'darwin', exists), true);
  assert.equal(antigravityAppInstalled('/Users/a', 'linux', exists), false);
  assert.equal(antigravityAppInstalled('/Users/a', 'darwin', () => false), false);
});
