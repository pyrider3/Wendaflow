// Copies the finished installers to release/desktop/ under plain names, and on Linux also packs a
// portable archive for systems without deb or rpm (unpack anywhere, run bin/wendaflow).
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const target = path.join(here, 'src-tauri', 'target');
const out = path.join(here, '..', 'release', 'desktop');
const { version } = JSON.parse(await readFile(path.join(here, 'src-tauri', 'version.json'), 'utf8'));
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

for (const bundle of [path.join(target, 'release', 'bundle'), path.join(target, 'universal-apple-darwin', 'release', 'bundle')]) {
  for (const [folder, ending, name] of [['nsis', '.exe', 'windows-x64-setup.exe'], ['deb', '.deb', 'linux-x64.deb'], ['rpm', '.rpm', 'linux-x64.rpm'], ['dmg', '.dmg', 'mac-universal.dmg']]) {
    const files = await readdir(path.join(bundle, folder)).catch(() => []);
    for (const file of files.filter((item) => item.endsWith(ending) && item.includes(version))) await cp(path.join(bundle, folder, file), path.join(out, `Wendaflow-${version}-${name}`));
  }
  const deb = (await readdir(path.join(bundle, 'deb')).catch(() => [])).find((item) => item.includes(version) && !item.endsWith('.deb'));
  if (deb) execFileSync('tar', ['-cJf', path.join(out, `Wendaflow-${version}-linux-x64.tar.xz`), '--transform', 's,^usr,Wendaflow,', '-C', path.join(bundle, 'deb', deb, 'data'), 'usr']);
}
const files = await readdir(out);
if (!files.length) throw new Error('No installers found; run `npm run build` first.');
for (const file of files) console.log(`${((await stat(path.join(out, file))).size / 1048576).toFixed(1)} MB  ${file}`);
