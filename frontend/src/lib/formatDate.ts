import { DATE_LOCALES, isAppLocale, type AppLocale } from '@/i18n/locales';
import { getSchoolTimeZone } from '@/lib/clientConfig';

function localeTag(language: string): string {
  return isAppLocale(language) ? DATE_LOCALES[language] : DATE_LOCALES.en;
}

function zonedOptions(
  options: Intl.DateTimeFormatOptions = {},
): Intl.DateTimeFormatOptions {
  return { ...options, timeZone: getSchoolTimeZone() };
}

function parseDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function zonedParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: getSchoolTimeZone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';

  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: Number(read('hour')),
  };
}

export function formatDate(
  value: string | Date | null | undefined,
  language: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
): string {
  if (!value) return '–';
  const date = parseDate(value);
  if (!date) return typeof value === 'string' ? value : '–';
  return date.toLocaleDateString(localeTag(language), zonedOptions(options));
}

export function formatDateTime(
  value: string | Date | null | undefined,
  language: string,
): string {
  if (!value) return '';
  const date = parseDate(value);
  if (!date) return typeof value === 'string' ? value : '';
  return date.toLocaleString(localeTag(language), zonedOptions());
}

export function formatMonthShort(value: Date, language: string): string {
  return value.toLocaleDateString(localeTag(language), zonedOptions({ month: 'short' }));
}

export function formatDayOfMonth(value: Date, language: string): string {
  return value.toLocaleDateString(localeTag(language), zonedOptions({ day: 'numeric' }));
}

export function formatTime(
  value: string | Date | null | undefined,
  language: string,
  options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' },
): string {
  if (!value) return '';
  const date = parseDate(value);
  if (!date) return '';
  return date.toLocaleTimeString(localeTag(language), zonedOptions(options));
}

export function schoolHour(value: Date = new Date()): number {
  return zonedParts(value).hour;
}

export function isSameSchoolDay(left: Date, right: Date): boolean {
  const a = zonedParts(left);
  const b = zonedParts(right);
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

export function asAppLocale(language: string): AppLocale {
  return isAppLocale(language) ? language : 'en';
}
