// Translations. Each file in lang/ adds one language to yadLocales; English is the fallback.
// Adding a language: copy lang/en.js, translate it, add a <script> tag for it in index.html.
const yadLocales = {};
let yadLang = 'en';

function yadResolve(pref, languages) {
  const codes = Object.keys(yadLocales);
  if (pref && pref !== 'auto' && yadLocales[pref]) return pref;
  for (const tag of languages || []) {
    const base = String(tag).toLowerCase().split('-')[0];
    if (yadLocales[base]) return base;
  }
  return 'en' in yadLocales ? 'en' : codes[0];
}
function tr(key, vars) {
  let text = yadLocales[yadLang]?.strings[key] ?? yadLocales.en?.strings[key] ?? key;
  if (vars) text = text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? vars[name] : m));
  return text;
}
const yadDir = () => yadLocales[yadLang]?.dir || 'ltr';
const yadNumber = (n, options) => new Intl.NumberFormat(yadLang, options).format(n);

// Fills every element that carries a data-i18n* attribute. Safe to run again after a language change.
function yadTranslate(root) {
  const scope = root || document;
  const each = (attribute, apply) => {
    for (const el of scope.querySelectorAll('[' + attribute + ']')) apply(el, el.getAttribute(attribute));
  };
  each('data-i18n', (el, key) => { el.textContent = tr(key); });
  each('data-i18n-title', (el, key) => {
    const text = tr(key) + (el.dataset.kbd ? '  ' + el.dataset.kbd : '');
    el.title = text;
    el.setAttribute('aria-label', tr(key));
  });
  each('data-i18n-tip', (el, key) => { el.title = tr(key); });
  each('data-i18n-placeholder', (el, key) => { el.placeholder = tr(key); });
  each('data-i18n-label', (el, key) => { el.setAttribute('aria-label', tr(key)); });
}
function yadSetLanguage(pref) {
  yadLang = yadResolve(pref, typeof navigator !== 'undefined' ? navigator.languages || [navigator.language] : []);
  const root = typeof document !== 'undefined' ? document.documentElement : null;
  if (root) {
    root.lang = yadLang;
    root.dir = yadDir();
    document.title = tr('app.name');
    yadTranslate();
    const url = JSON.stringify(tr('models.empty'));
    root.style.setProperty('--models-empty', url);
  }
  return yadLang;
}
if (typeof module !== 'undefined') module.exports = { yadLocales, yadResolve };
