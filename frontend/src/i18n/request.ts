import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { loadSchoolConfig } from '@saraswati/tenant-kit';
import { LANGUAGE_STORAGE_KEY, readLocalePreference } from './locales';
import { timeZoneFromSchoolConfig } from '@/lib/clientConfig';

export default getRequestConfig(async () => {
  const store = await cookies();
  const locale = readLocalePreference(store.get(LANGUAGE_STORAGE_KEY)?.value);
  const host = (await headers()).get('host') ?? '';
  const config = await loadSchoolConfig(host);
  const timeZone = timeZoneFromSchoolConfig(config);

  return {
    locale,
    timeZone,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
