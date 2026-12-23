export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

let schoolTimeZone = DEFAULT_TIMEZONE;

export function isValidTimeZone(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function getSchoolTimeZone(): string {
  return schoolTimeZone;
}

export function setSchoolTimeZone(value: string | null | undefined) {
  schoolTimeZone = isValidTimeZone(value) ? value : DEFAULT_TIMEZONE;
}

export function timeZoneFromSchoolConfig(config: object | null | undefined): string {
  const value =
    config && 'timezone' in config && typeof (config as { timezone?: unknown }).timezone === 'string'
      ? (config as { timezone: string }).timezone
      : null;
  return isValidTimeZone(value) ? value : DEFAULT_TIMEZONE;
}
