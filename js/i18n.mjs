// Expense Splitter in Dutch (the page is written in English). Only the interface: names, amounts and notes you type stay as they are.
// The page strings are keyed in i18n-strings.mjs and drawn with t(); what stays here is only what carries its own numbers or dates (patterns) and the DOM pass for static markup.
import { appI18n, startDomTranslation } from '/shared/js/i18n-app.mjs';
import { STRINGS } from './i18n-strings.mjs';

export const { t, i18n, locale, words } = appI18n(STRINGS);
const patterns = [
  [/^Saved (.*)$/, (_, t) => `Opgeslagen ${t}`], [/^Not saved: (.*)$/, (_, t) => `Niet opgeslagen: ${t}`], [/^Error: (.*)$/, (_, t) => `Fout: ${t}`],
  [/^Remove (.+)$/, (_, n) => `${n} verwijderen`],
];
await startDomTranslation({ t, base: 'en', words, patterns, skip: ['.brand__game', 'h1', '.app-links', '.apps-menu'] });
