// Where command-line agents usually get installed on macOS and Linux. An app opened from Finder or a
// launcher may not have these on PATH, even though they work in the user's terminal.
import path from 'node:path';
import { existsSync } from 'node:fs';

export function toolDirs(home) {
  return [
    ...['.local/bin', '.npm-global/bin', '.bun/bin', '.volta/bin', '.cargo/bin'].map((dir) => path.join(home, dir)),
    '/opt/homebrew/bin', '/usr/local/bin',
  ];
}

// The existing PATH stays first, so whatever the user's shell picks still wins.
export function withToolDirs(current, home, exists = existsSync) {
  const dirs = String(current || '').split(':').filter(Boolean);
  for (const dir of toolDirs(home)) if (!dirs.includes(dir) && exists(dir)) dirs.push(dir);
  return dirs.join(':');
}

// The Antigravity editor is a separate product from its command line (agy); having only the editor is a common mix-up.
export function antigravityAppInstalled(home, platform = process.platform, exists = existsSync) {
  return platform === 'darwin' && ['/Applications', path.join(home, 'Applications')].some((dir) => exists(path.join(dir, 'Antigravity.app')));
}
