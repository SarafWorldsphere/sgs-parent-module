'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

export default function TranslationStatus() {
  const t = useTranslations('translationStatus');
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const handleStatus = (event: Event) => {
      const customEvent = event as CustomEvent<{
        unavailable: boolean;
      }>;

      setUnavailable(customEvent.detail?.unavailable === true);
    };

    window.addEventListener(
      'sgs:translation-status',
      handleStatus
    );

    return () => {
      window.removeEventListener(
        'sgs:translation-status',
        handleStatus
      );
    };
  }, []);

  if (!unavailable) return null;

  return (
    <div
      role="alert"
      className="mx-4 mt-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      {t('translationStatusUnavailable')}
    </div>
  );
}
