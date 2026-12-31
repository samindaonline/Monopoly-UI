import { useCallback } from 'react';
import { useAppDispatch, useAppSelector } from '../store';
import { setLanguage as setLanguageAction } from '../store/slices/uiSlice';
import {
  applyLanguage,
  getCurrentLanguage,
  getStoredLanguage,
  LANGUAGE_STORAGE_KEY,
  setLanguagePref,
  t,
  translate,
  type AppLanguage,
} from './core';

export {
  applyLanguage,
  getCurrentLanguage,
  getStoredLanguage,
  LANGUAGE_STORAGE_KEY,
  setLanguagePref,
  t,
  translate,
  type AppLanguage,
};

export function useTranslation() {
  const lang = useAppSelector((s) => s.ui.language);
  const dispatch = useAppDispatch();

  const tr = useCallback(
    (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang]
  );

  const setLanguage = useCallback(
    (next: AppLanguage) => {
      dispatch(setLanguageAction(next));
    },
    [dispatch]
  );

  return { t: tr, lang, setLanguage };
}
