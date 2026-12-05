import sourceIndex from './source-index.json' with { type: 'json' };

export const locales = ['zh-TW','ja','ko','es','fr','de','pt-BR','ru','ar'];

export const aliases = {
  'Delete link':'Delete links', 'Create branch from here':'Branch from here',
  merge:'Merge', reference:'Reference', inherit:'Inherit', attachments:'Attachments',
  '★ Favorited':'Favorite', '☆ Favorite':'Favorite', '✓ Completed':'Completed', '✓ Complete':'Done',
};

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function compileTemplate(value) {
  const indexes = []; let offset = 0; let source = '^';
  for (const match of value.matchAll(/\{(\d+)\}/g)) {
    source += escapeRegex(value.slice(offset, match.index)) + '([\\s\\S]*?)';
    indexes.push(Number(match[1]));
    offset = match.index + match[0].length;
  }
  return { regex: new RegExp(source + escapeRegex(value.slice(offset)) + '$'), indexes };
}

export function formatTemplate(value, params) {
  return value.replace(/\{(\d+)\}/g, (match, index) => params[Number(index)] === undefined ? match : String(params[Number(index)]));
}

export function applyLocaleAliases(pack) {
  for (const [alias, target] of Object.entries(aliases)) {
    if (pack[target]) pack[alias] = (alias.match(/^[★☆✓] /)?.[0] || '') + pack[target];
  }
  pack.Wendaflow = 'Wendaflow';
}

const templateCache = new WeakMap();
const sourceCache = new WeakMap();

export function invalidateCatalogCaches(catalog) {
  templateCache.delete(catalog);
  sourceCache.delete(catalog);
}

// Only for app-owned status/error fields, never for user content or model replies.
export function localizeKnown(catalog, locale, value) {
  if (!value || typeof value !== 'string') return value;
  if (!sourceCache.has(catalog)) {
    const exact = new Map(), patterns = [];
    for (const [zh, en] of sourceIndex) {
      for (const phrase of new Set([zh, en, ...locales.map(lang => catalog[lang]?.[en]).filter(Boolean)])) {
        const rule = { zh, en };
        if (/\{\d+\}/.test(phrase)) patterns.push({ ...rule, ...compileTemplate(phrase), length: phrase.length });
        else if (!exact.has(phrase)) exact.set(phrase, rule);
      }
    }
    patterns.sort((a, b) => b.length - a.length);
    sourceCache.set(catalog, { exact, patterns });
  }
  const { exact, patterns } = sourceCache.get(catalog);
  const hit = exact.get(value);
  if (hit) return translate(catalog, locale, hit.zh, hit.en);
  for (const rule of patterns) {
    const match = rule.regex.exec(value);
    if (match) {
      const params = [];
      rule.indexes.forEach((index, i) => { params[index] = match[i + 1]; });
      return formatTemplate(locale === 'zh-CN' ? rule.zh : locale === 'en' ? rule.en : catalog[locale]?.[rule.en] || rule.en, params);
    }
  }
  return value;
}

export function translate(catalog, locale, chinese, english) {
  if (locale === 'zh-CN') return chinese;
  if (locale === 'en') return english;
  const pack = catalog[locale];
  if (!pack) return english;
  if (Object.hasOwn(pack, english)) return pack[english];
  if (!templateCache.has(catalog)) {
    const rules = Object.fromEntries(locales.map(lang => [lang,
      Object.entries(catalog[lang] || {}).filter(([key]) => /\{\d+\}/.test(key))
        .map(([key, value]) => ({ ...compileTemplate(key), value, specificity: key.replace(/\{\d+\}/g, '').length }))
        .sort((a, b) => b.specificity - a.specificity),
    ]));
    templateCache.set(catalog, rules);
  }
  for (const rule of templateCache.get(catalog)[locale] || []) {
    const match = rule.regex.exec(english);
    if (match) {
      const params = [];
      rule.indexes.forEach((index, i) => { params[index] = match[i + 1]; });
      return formatTemplate(rule.value, params);
    }
  }
  if (import.meta.env?.DEV) console.warn(`[i18n:${locale}] Missing system text: ${english}`);
  return english;
}
