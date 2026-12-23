'use client';

import { useTranslations } from 'next-intl';
import { LANGUAGE_LABELS, SUPPORTED_LOCALES } from '@/i18n/locales';

interface LanguageSelectorProps {
  currentLang: string;
  onSelect: (lang: string) => void;
  disabled?: boolean;
}

export default function LanguageSelector({
  currentLang,
  onSelect,
  disabled,
}: LanguageSelectorProps) {
  const t = useTranslations('language');

  return (
    <div className="flex flex-col">
      <label className="text-xs font-semibold text-slate-400 mb-1">
        {t('languageSelectorLabel')}
      </label>

      <select
        value={currentLang}
        onChange={(e) => onSelect(e.target.value)}
        disabled={disabled}
        className="px-3 py-2 border border-white/10 rounded-xl bg-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:opacity-50 text-slate-100"
      >
        {SUPPORTED_LOCALES.map((code) => (
          <option key={code} value={code}>
            {LANGUAGE_LABELS[code]}
          </option>
        ))}
      </select>
    </div>
  );
}
