export const DEFAULT_POINT_RATE_MNT = 500;
const UB_TIMEZONE = 'Asia/Ulaanbaatar';

export interface PointRateScheduleEntry {
  rateMnt: number;
  /** YYYY-MM-DD (Asia/Ulaanbaatar) огнооноос эхлэн хүчинтэй */
  effectiveFromDate: string;
}

const UB_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: UB_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function assertValidDateKey(dateKey: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    throw new Error(`Invalid YYYY-MM-DD date key: ${dateKey}`);
  }
}

/**
 * Огноог Asia/Ulaanbaatar бүсийн YYYY-MM-DD түлхүүр рүү хөрвүүлнэ.
 */
export function getDateKeyUB(input: Date | string | number): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid date input');
  }
  return UB_DATE_FORMATTER.format(date);
}

/**
 * YYYY-MM-DD огноон дээр хоног нэмнэ.
 */
export function addDaysToDateKey(dateKey: string, days: number): string {
  assertValidDateKey(dateKey);
  if (!Number.isInteger(days)) {
    throw new Error('days must be an integer');
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d + days);
  const dt = new Date(utc);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * 1 онооны үнийг өөрчлөхөд маргааш (Asia/Ulaanbaatar +1 өдөр)-аас эхлэн хүчинтэй болгоно.
 */
export function schedulePointRateFromTomorrow(
  newRateMnt: number,
  now: Date | string | number = new Date(),
): PointRateScheduleEntry {
  if (!Number.isInteger(newRateMnt) || newRateMnt < 1) {
    throw new Error('newRateMnt must be an integer >= 1');
  }
  const todayUB = getDateKeyUB(now);
  const tomorrowUB = addDaysToDateKey(todayUB, 1);
  return {
    rateMnt: newRateMnt,
    effectiveFromDate: tomorrowUB,
  };
}

/**
 * Тухайн өдрийн (targetDateKey) хүчинтэй 1 онооны ханшийг түүхээс олж буцаана.
 * Өнөөдөр өөрчилсөн ханш маргаашаас эхлэх тул өнөөдөр өмнөх ханш хэвээр үйлчилнэ.
 */
export function getEffectivePointRateForDate(
  targetDateKey: string,
  schedule: readonly PointRateScheduleEntry[],
  defaultRateMnt = DEFAULT_POINT_RATE_MNT,
): number {
  assertValidDateKey(targetDateKey);
  if (!Number.isInteger(defaultRateMnt) || defaultRateMnt < 1) {
    throw new Error('defaultRateMnt must be an integer >= 1');
  }

  let activeRate = defaultRateMnt;
  let latestEffectiveDate = '';

  for (const entry of schedule) {
    assertValidDateKey(entry.effectiveFromDate);
    if (!Number.isInteger(entry.rateMnt) || entry.rateMnt < 1) {
      throw new Error('Schedule rateMnt must be an integer >= 1');
    }
    if (
      entry.effectiveFromDate <= targetDateKey &&
      entry.effectiveFromDate >= latestEffectiveDate
    ) {
      latestEffectiveDate = entry.effectiveFromDate;
      activeRate = entry.rateMnt;
    }
  }

  return activeRate;
}
