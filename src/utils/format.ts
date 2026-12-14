import { mn } from '@/src/i18n/mn';

export const APP_TIMEZONE = mn.time.timezone;

type WeekdayKey = keyof typeof mn.time.weekdays;

const DATE_PARTS_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  weekday: 'short',
});

const TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: APP_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const NUMBER_FORMATTER = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

function parseDateInput(input: Date | string | number): Date {
  if (input instanceof Date) {
    return input;
  }
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return new Date(`${input.trim()}T12:00:00+08:00`);
  }
  return new Date(input);
}

function getDatePartsInUlaanbaatar(date: Date): {
  year: string;
  month: string;
  day: string;
  weekday: string;
} {
  const parts = DATE_PARTS_FORMATTER.formatToParts(date);
  let year = '';
  let month = '';
  let day = '';
  let weekdayKey = '';

  for (const part of parts) {
    if (part.type === 'year') year = part.value;
    else if (part.type === 'month') month = part.value;
    else if (part.type === 'day') day = part.value;
    else if (part.type === 'weekday') weekdayKey = part.value;
  }

  const weekday =
    mn.time.weekdays[weekdayKey as WeekdayKey] ?? weekdayKey;

  return { year, month, day, weekday };
}

/**
 * Огноог «2026 оны 12-р сарын 4, Баасан» хэлбэрээр Asia/Ulaanbaatar бүсээр форматлана.
 */
export function formatDateMN(input: Date | string | number): string {
  const date = parseDateInput(input);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const { year, month, day, weekday } = getDatePartsInUlaanbaatar(date);
  return `${year} ${mn.time.yearSuffix} ${month}${mn.time.monthSuffix} ${day}, ${weekday}`;
}

/**
 * Цагийг 24 цагийн «20:45» хэлбэрээр Asia/Ulaanbaatar бүсээр форматлана.
 */
export function formatTimeMN(input: Date | string | number): string {
  const date = parseDateInput(input);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return TIME_FORMATTER.format(date);
}

/**
 * Огноо ба цагийг «2026 оны 12-р сарын 4, Баасан · 20:45» хэлбэрээр форматлана.
 */
export function formatDateTimeMN(input: Date | string | number): string {
  const dateStr = formatDateMN(input);
  const timeStr = formatTimeMN(input);
  if (!dateStr || !timeStr) {
    return dateStr || timeStr;
  }
  return `${dateStr} · ${timeStr}`;
}

/**
 * Мөнгөн дүнг «1,250₮» хэлбэрээр форматлана.
 */
export function formatMoneyMNT(amount: number): string {
  if (!Number.isFinite(amount)) {
    return `0${mn.time.currencySuffix}`;
  }
  const rounded = Math.round(amount);
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return `${NUMBER_FORMATTER.format(normalized)}${mn.time.currencySuffix}`;
}
