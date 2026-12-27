// Collects what the installers ship into desktop/staged/:
//   ui/   the built front end plus the start-up page (embedded in the program)
//   app/  the backend and a trimmed Pi (installed next to it as plain files)
// Run `npm ci && npm run build` in the repository root first.
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const out = path.join(here, 'staged');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

await stat(path.join(root, 'dist', 'index.html')).catch(() => { throw new Error('Run `npm run build` in the repository root first.'); });
await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, 'app'), { recursive: true });

const PROMO = /^(promo-|wendaflow-ending)/;
await cp(path.join(root, 'dist'), path.join(out, 'ui'), { recursive: true, filter: (file) => !PROMO.test(path.basename(file)) && path.basename(file) !== 'sw.js' });
await cp(path.join(here, 'boot.html'), path.join(out, 'ui', 'boot.html'));

const copy = (relative, filter) => cp(path.join(root, relative), path.join(out, 'app', relative), { recursive: true, dereference: true, filter });
const modules = async (file) => (await stat(file)).isDirectory() || (/\.m?js$/.test(file) && !file.endsWith('.test.mjs'));
for (const file of ['server.mjs', 'canvas-storage.mjs', 'LICENSE', 'deployment/public-policy.mjs', 'scripts/wendaflow.mjs', 'scripts/wendaflow-mcp.mjs']) await copy(file);
await copy('src', modules);
await copy('cloud', modules);

// Pi runs from its own bundle; it only loads these packages from outside it.
const runtime = (file) => !/\.(map|d\.ts|d\.mts|d\.cts|md)$/.test(file) || /licen[sc]e/i.test(file);
const PI = 'node_modules/@earendil-works/pi-coding-agent';
for (const part of ['package.json', 'dist']) await copy(`${PI}/${part}`, runtime);
for (const name of ['jiti', 'quickjs-wasi', '@silvia-odwyer/photon-node']) await copy(`node_modules/${name}`, runtime);

await cp(path.join(here, 'src-tauri', 'src', 'page.js'), path.join(out, 'app', 'desktop-page.js'));
await writeFile(path.join(out, 'app', 'package.json'), `${JSON.stringify({ name: 'wendaflow', version: pkg.version, private: true, type: 'module', license: pkg.license }, null, 2)}\n`);
await writeFile(path.join(here, 'src-tauri', 'version.json'), `${JSON.stringify({ version: pkg.version })}\n`);
console.log(`Staged Wendaflow ${pkg.version}`);
