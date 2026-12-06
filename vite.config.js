import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const I18N_LOCALES = ['zh-TW', 'ja', 'ko', 'es', 'fr', 'de', 'pt-BR', 'ru', 'ar'];
const I18N_SOURCES = [
  'src/i18n/common.mjs',
  'src/i18n/actions.mjs',
  'src/i18n/settings.mjs',
  'src/i18n/workflow.mjs',
  'src/plugins/comfyui/i18n.mjs',
  'src/plugins/ai-control/i18n.mjs',
  'src/plugins/debate/i18n.mjs',
  'src/plugins/vault-bridge/i18n.mjs',
];
const VIRTUAL_PREFIX = 'virtual:wendaflow-i18n/';
const RESOLVED_PREFIX = '\0' + VIRTUAL_PREFIX;

function parsePipeTable(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const start = raw.indexOf('`');
  const end = raw.lastIndexOf('`');
  if (start === -1 || end <= start) return [];
  return raw.slice(start + 1, end).split('\n').filter((line) => line.trim());
}

// Emits one lazy chunk per non-base locale from the canonical pipe-delimited tables
// so zh-CN / en users pay 0 KB for the other 9 languages on first load.
function wendaflowLazyI18n() {
  return {
    name: 'wendaflow-lazy-i18n',
    resolveId(id) {
      if (id.startsWith(VIRTUAL_PREFIX)) return '\0' + id;
      return null;
    },
    load(id) {
      if (!id.startsWith(RESOLVED_PREFIX)) return null;
      const locale = id.slice(RESOLVED_PREFIX.length);
      const col = I18N_LOCALES.indexOf(locale);
      if (col === -1) return 'export default {};';
      const dict = Object.create(null);
      for (const rel of I18N_SOURCES) {
        const abs = path.join(ROOT_DIR, rel);
        this.addWatchFile(abs);
        for (const line of parsePipeTable(abs)) {
          const row = line.split('|');
          if (row.length === I18N_LOCALES.length + 1 && row[0] && row[col + 1]) {
            dict[row[0]] = row[col + 1];
          }
        }
      }
      return `export default ${JSON.stringify(dict)};`;
    },
  };
}

// Relative assets are required when the packaged Electron app loads index.html
// directly from disk instead of through the Vite development server.
export default defineConfig({
  base: './',
  server: {proxy: {'/api': {target:process.env.WENDAFLOW_DEV_PROXY_TARGET||'http://127.0.0.1:4318',changeOrigin:false,rewrite:p=>p.replace(/^\/api/,'')}}},
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30 },
            { name: 'markdown-vendor', test: /node_modules[\\/](react-markdown|remark-gfm|remark-parse|remark-rehype|remark-stringify|unified|unist-|mdast-util-(?!math)|hast-|micromark(?!-extension-math)|vfile|property-information|space-separated-tokens|comma-separated-tokens|decode-named-character-reference|character-entities|bail|trough|is-plain-obj|devlop|ccount|escape-string-regexp|markdown-table|longest-streak|trim-lines)/, priority: 20 },
          ],
        },
      },
    },
  },
  plugins: [wendaflowLazyI18n(), react()],
});
