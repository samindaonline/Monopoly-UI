import en from './en.json';
import si from './si.json';

export type AppLanguage = 'en' | 'si';

export const LANGUAGE_STORAGE_KEY = 'monivo_lang_v1';

type TranslationDict = Record<string, unknown>;

const dictionaries: Record<AppLanguage, TranslationDict> = {
  en: en as TranslationDict,
  si: si as TranslationDict,
};

let currentLanguage: AppLanguage = 'en';

export function getStoredLanguage(): AppLanguage {
  try {
    const raw = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (raw === 'si' || raw === 'en') {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'en';
}

export function applyLanguage(lang: AppLanguage): void {
  currentLanguage = lang;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
  }
}

export function setLanguagePref(lang: AppLanguage): void {
  applyLanguage(lang);
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage access errors
  }
}

export function getCurrentLanguage(): AppLanguage {
  return currentLanguage;
}

function lookup(dict: TranslationDict, key: string): string | undefined {
  const parts = key.split('.');
  let node: unknown = dict;
  for (const part of parts) {
    if (node && typeof node === 'object' && part in (node as Record<string, unknown>)) {
      node = (node as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof node === 'string' ? node : undefined;
}

export function translate(
  lang: AppLanguage,
  key: string,
  vars?: Record<string, string | number>
): string {
  const template = lookup(dictionaries[lang], key) ?? lookup(dictionaries.en, key) ?? key;
  if (!vars) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (match, token: string) => {
    return Object.prototype.hasOwnProperty.call(vars, token) ? String(vars[token]) : match;
  });
}

export function t(key: string, vars?: Record<string, string | number>): string {
  return translate(currentLanguage, key, vars);
}

// Initialize immediately on module load
applyLanguage(getStoredLanguage());
