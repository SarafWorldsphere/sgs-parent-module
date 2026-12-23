export const SUPPORTED_LOCALES = ['en', 'hi', 'te', 'fr', 'de'] as const;

export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = 'en';

export const LANGUAGE_STORAGE_KEY = 'saraswati_language';

export const CONTENT_TRANSLATE_LOCALES = ['hi', 'te', 'fr', 'de'] as const;

export type ContentTranslateLocale = (typeof CONTENT_TRANSLATE_LOCALES)[number];

export const DATE_LOCALES: Record<AppLocale, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  te: 'te-IN',
  fr: 'fr-FR',
  de: 'de-DE',
};

export const SPEECH_LANG_MAP: Record<AppLocale, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  te: 'te-IN',
  fr: 'fr-FR',
  de: 'de-DE',
};

export const LANGUAGE_LABELS: Record<AppLocale, string> = {
  en: 'English',
  hi: 'हिन्दी',
  te: 'తెలుగు',
  fr: 'Français',
  de: 'Deutsch',
};

export function isAppLocale(value: string | null | undefined): value is AppLocale {
  return !!value && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function isContentTranslateLocale(
  value: string | null | undefined,
): value is ContentTranslateLocale {
  return !!value && (CONTENT_TRANSLATE_LOCALES as readonly string[]).includes(value);
}

export function readLocalePreference(
  value: string | null | undefined,
): AppLocale {
  return isAppLocale(value) ? value : DEFAULT_LOCALE;
}

function readBrowserCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export function hasLocalePreference(): boolean {
  if (typeof window === 'undefined') return false;
  return isAppLocale(localStorage.getItem(LANGUAGE_STORAGE_KEY))
    || isAppLocale(readBrowserCookie(LANGUAGE_STORAGE_KEY));
}

export function readStoredLocale(): AppLocale {
  if (typeof window === 'undefined') return DEFAULT_LOCALE;
  return readLocalePreference(
    localStorage.getItem(LANGUAGE_STORAGE_KEY) ?? readBrowserCookie(LANGUAGE_STORAGE_KEY),
  );
}

export function persistLocale(locale: AppLocale) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(LANGUAGE_STORAGE_KEY, locale);
  document.cookie = `${LANGUAGE_STORAGE_KEY}=${locale}; path=/; max-age=31536000; samesite=lax`;
}
