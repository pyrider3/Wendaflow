import common from './common.mjs';
import actions from './actions.mjs';
import settings from './settings.mjs';
import workflow from './workflow.mjs';
import comfyui from '../plugins/comfyui/i18n.mjs';
import aiControl from '../plugins/ai-control/i18n.mjs';
import debate from '../plugins/debate/i18n.mjs';
import vaultBridge from '../plugins/vault-bridge/i18n.mjs';
import { locales, compileTemplate, formatTemplate, applyLocaleAliases, localizeKnown, translate } from './core.mjs';

export { locales, compileTemplate, formatTemplate, localizeKnown, translate };

export function buildCatalog(copy, phrases, complete, extras = []) {
  const catalog = Object.fromEntries(locales.map(locale => [locale, {}]));
  for (const locale of locales) {
    for (const [key, value] of Object.entries(copy[locale] || {})) if (copy.en[key]) catalog[locale][copy.en[key]] = value;
    Object.assign(catalog[locale], phrases[locale], complete[locale]);
  }
  for (const section of [common, actions, settings, workflow, comfyui, aiControl, debate, vaultBridge, ...extras]) {
    for (const line of section.split('\n').filter(line => line.trim())) {
      const row = line.split('|');
      if (row.length !== locales.length + 1 || row.some(value => !value.trim())) throw new Error(`Invalid localization row: ${row[0]}`);
      locales.forEach((locale, index) => { catalog[locale][row[0]] = row[index + 1]; });
    }
  }
  for (const locale of locales) applyLocaleAliases(catalog[locale]);
  return catalog;
}
