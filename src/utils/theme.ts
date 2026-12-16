export type ThemeMode = 'light' | 'dark';

const THEME_PREF_KEY = 'monovault_theme_v1';

export function getStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem(THEME_PREF_KEY);
    return raw === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyTheme(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function setThemePref(theme: ThemeMode): void {
  applyTheme(theme);
  try {
    window.localStorage.setItem(THEME_PREF_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}
