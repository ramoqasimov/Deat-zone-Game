import en from '../locales/en.js';
import tr from '../locales/tr.js';
import ru from '../locales/ru.js';

export const LANGUAGES = [
  { code: 'tr', label: 'Türkçe' },
  { code: 'en', label: 'English' },
  { code: 'ru', label: 'Русский' }
];

const STORAGE_KEY = 'dz3d_lang';
const dictionaries = { en, tr, ru };
let current = 'en';
const listeners = new Set();

function detect() {
  try {
    const saved = globalThis.localStorage && globalThis.localStorage.getItem(STORAGE_KEY);
    if (saved && dictionaries[saved]) return saved;
  } catch (e) {
    // storage blocked: use the browser language
  }
  const nav = ((typeof navigator !== 'undefined' && navigator.language) || 'en').slice(0, 2).toLowerCase();
  const mapped = nav === 'az' ? 'tr' : nav; // Azerbaijani browsers start in Turkish
  return dictionaries[mapped] ? mapped : 'en';
}

export function t(key, params) {
  let text = dictionaries[current][key] ?? dictionaries.en[key] ?? key;
  if (params) for (const k of Object.keys(params)) text = text.replace(`{${k}}`, params[k]);
  return text;
}

// Fills every element that has a data-i18n="key" attribute.
export function applyDom(root = document) {
  document.documentElement.lang = current;
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
}

export function initLanguage() {
  current = detect();
  applyDom();
}

export function getLanguage() {
  return current;
}

export function setLanguage(code) {
  if (!dictionaries[code]) return;
  current = code;
  try {
    globalThis.localStorage && globalThis.localStorage.setItem(STORAGE_KEY, code);
  } catch (e) {
    // not saved, still applies for this session
  }
  applyDom();
  listeners.forEach((fn) => fn(code));
}

export function onLanguageChange(fn) {
  listeners.add(fn);
}
