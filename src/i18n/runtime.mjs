import { locales, applyLocaleAliases, invalidateCatalogCaches, localizeKnown, translate } from './core.mjs';

export { locales, localizeKnown, translate };

const loadedLocales = new Set();
const inflightLocales = new Map();

export function createLazyCatalog(copy, phrases, complete) {
  const catalog = Object.fromEntries(locales.map(locale => [locale, {}]));
  for (const locale of locales) {
    for (const [key, value] of Object.entries(copy[locale] || {})) {
      if (copy.en[key]) catalog[locale][copy.en[key]] = value;
    }
    Object.assign(catalog[locale], phrases[locale], complete[locale]);
    applyLocaleAliases(catalog[locale]);
  }
  return catalog;
}

function importLocaleChunk(locale) {
  switch (locale) {
    case 'zh-TW': return import('virtual:wendaflow-i18n/zh-TW');
    case 'ja': return import('virtual:wendaflow-i18n/ja');
    case 'ko': return import('virtual:wendaflow-i18n/ko');
    case 'es': return import('virtual:wendaflow-i18n/es');
    case 'fr': return import('virtual:wendaflow-i18n/fr');
    case 'de': return import('virtual:wendaflow-i18n/de');
    case 'pt-BR': return import('virtual:wendaflow-i18n/pt-BR');
    case 'ru': return import('virtual:wendaflow-i18n/ru');
    case 'ar': return import('virtual:wendaflow-i18n/ar');
    default: return null;
  }
}

export function loadLocalePack(catalog, locale) {
  if (!locale || locale === 'zh-CN' || locale === 'en' || loadedLocales.has(locale)) {
    return Promise.resolve(false);
  }
  if (!locales.includes(locale)) return Promise.resolve(false);
  if (inflightLocales.has(locale)) return inflightLocales.get(locale);
  const loader = importLocaleChunk(locale);
  if (!loader) return Promise.resolve(false);
  const promise = loader
    .then((mod) => {
      const entries = mod?.default || {};
      Object.assign(catalog[locale], entries);
      applyLocaleAliases(catalog[locale]);
      loadedLocales.add(locale);
      invalidateCatalogCaches(catalog);
      inflightLocales.delete(locale);
      return true;
    })
    .catch((err) => {
      inflightLocales.delete(locale);
      if (import.meta.env?.DEV) console.warn(`[i18n] Failed to load locale ${locale}:`, err);
      return false;
    });
  inflightLocales.set(locale, promise);
  return promise;
}
