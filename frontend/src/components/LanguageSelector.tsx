
'use client';

interface LanguageSelectorProps {
  currentLang: string;
  onSelect: (lang: string) => void;
  disabled?: boolean;
}

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'te', label: 'తెలుగు' },
];

const LABELS: Record<string, string> = {
  en: 'Translate To',
  hi: 'इस भाषा में अनुवाद करें',
  te: 'ఈ భాషలోకి అనువదించండి',
};

export default function LanguageSelector({
  currentLang,
  onSelect,
  disabled,
}: LanguageSelectorProps) {
  const label = LABELS[currentLang] || LABELS.en;

  return (
    <div className="flex flex-col">
      <label className="text-sm font-semibold text-gray-600 mb-1">
        {label}
      </label>

      <select
        value={currentLang}
        onChange={(e) => onSelect(e.target.value)}
        disabled={disabled}
        className="px-4 py-2 border rounded-xl bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 text-gray-800"
      >
        {LANGUAGES.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.label}
          </option>
        ))}
      </select>
    </div>
  );
}
