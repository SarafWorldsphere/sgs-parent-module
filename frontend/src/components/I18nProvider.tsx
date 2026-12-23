'use client';

import { NextIntlClientProvider } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_LOCALE,
  isAppLocale,
  hasLocalePreference,
  persistLocale,
  readStoredLocale,
  type AppLocale,
} from '@/i18n/locales';
import {
  DEFAULT_TIMEZONE,
  setSchoolTimeZone,
} from '@/lib/clientConfig';
import en from '../../messages/en.json';
import hi from '../../messages/hi.json';
import te from '../../messages/te.json';
import fr from '../../messages/fr.json';
import de from '../../messages/de.json';

const CATALOGS = { en, hi, te, fr, de } as const;

export default function I18nProvider({
  children,
  initialLocale = DEFAULT_LOCALE,
  initialTimeZone = DEFAULT_TIMEZONE,
}: {
  children: React.ReactNode;
  initialLocale?: AppLocale;
  initialTimeZone?: string;
}) {
  const [locale, setLocale] = useState<AppLocale>(initialLocale);
  setSchoolTimeZone(initialTimeZone);

  useEffect(() => {
    const apply = (next: string | undefined) => {
      if (!isAppLocale(next)) return;
      setLocale(next);
      document.documentElement.lang = next;
    };

    const next = hasLocalePreference() ? readStoredLocale() : initialLocale;
    apply(next);
    persistLocale(next);

    const onLanguageChange = (event: Event) => {
      apply((event as CustomEvent<{ language: string }>).detail?.language);
    };

    window.addEventListener('sgs:language-changed', onLanguageChange);
    return () => window.removeEventListener('sgs:language-changed', onLanguageChange);
  }, [initialLocale]);

  const messages = useMemo(() => CATALOGS[locale], [locale]);

  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone={initialTimeZone}>
      {children}
    </NextIntlClientProvider>
  );
}
