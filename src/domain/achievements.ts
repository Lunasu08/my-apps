import { addDaysToDateKey } from '@/src/domain/pointRate';
import type {
  AvatarItem,
  DayClosing,
  TaskSubmission,
  Wish,
} from '@/src/types/domain';

export interface DailyEarningsChartPoint {
  day: string;
  label: string;
  baseMnt: number;
  amountMnt: number;
  isRecord: boolean;
  multiplier: 1 | 2;
  hasClosing: boolean;
}

/**
 * 7 эсвэл 30 хоногийн орлогын графикийн цэгүүдийг дарааллаар бэлдэнэ.
 */
export function buildDailyEarningsSeries(
  dayClosings: readonly DayClosing[],
  todayDateKey: string,
  days: 7 | 30,
): DailyEarningsChartPoint[] {
  const closingByDay = new Map<string, DayClosing>();
  for (const closing of dayClosings) {
    closingByDay.set(closing.day, closing);
  }

  const points: DailyEarningsChartPoint[] = [];
  for (let offset = -(days - 1); offset <= 0; offset++) {
    const day = addDaysToDateKey(todayDateKey, offset);
    const closing = closingByDay.get(day);
    const [, mm, dd] = day.split('-');
    const label = `${Number(mm)}/${Number(dd)}`;
    points.push({
      day,
      label,
      baseMnt: closing?.baseMnt ?? 0,
      amountMnt: closing?.amountMnt ?? 0,
      isRecord: Boolean(closing?.isRecord),
      multiplier: closing?.multiplier ?? 1,
      hasClosing: Boolean(closing),
    });
  }

  return points;
}

/**
 * Рекорд тогтоосон өдрүүдийг шинээс хуучин руу эрэмбэлж буцаана.
 */
export function getRecordHistory(
  dayClosings: readonly DayClosing[],
): DayClosing[] {
  return dayClosings
    .filter((c) => c.isRecord && c.baseMnt > 0)
    .sort((a, b) => b.day.localeCompare(a.day));
}

export interface BadgeEligibilityInput {
  submissions: readonly Pick<TaskSubmission, 'status' | 'rating'>[];
  dayClosings: readonly Pick<DayClosing, 'isRecord' | 'baseMnt'>[];
  wishes: readonly Pick<Wish, 'status'>[];
  streakDays: number;
  totalStars: number;
}

/**
 * §8. 17 тэмдгийн болзол шалгагч.
 * Сервер/adapter талд давхар шалгаж зөвхөн анх удаа биелэхэд олгоно.
 */
export function evaluateEligibleBadgeCodes(
  input: BadgeEligibilityInput,
): string[] {
  const approved = input.submissions.filter((s) => s.status === 'approved');
  const approvedCount = approved.length;
  const excellentCount = approved.filter(
    (s) => s.rating === 'excellent',
  ).length;
  const recordCount = input.dayClosings.filter(
    (c) => c.isRecord && c.baseMnt > 0,
  ).length;
  const deliveredWishes = input.wishes.filter(
    (w) => w.status === 'delivered',
  ).length;

  const earned: string[] = [];

  if (approvedCount >= 1) earned.push('first_task');
  if (approvedCount >= 5) earned.push('five_tasks');
  if (approvedCount >= 10) earned.push('ten_tasks');
  if (approvedCount >= 25) earned.push('twentyfive_tasks');
  if (approvedCount >= 50) earned.push('fifty_tasks');
  if (approvedCount >= 100) earned.push('hundred_tasks');

  if (input.streakDays >= 3) earned.push('three_days_streak');
  if (input.streakDays >= 7) earned.push('seven_days_active');
  if (input.streakDays >= 14) earned.push('fourteen_days_streak');
  if (input.streakDays >= 30) earned.push('thirty_days_streak');

  if (recordCount >= 1) earned.push('first_record');
  if (recordCount >= 3) earned.push('three_records');

  if (excellentCount >= 5) earned.push('five_excellent');
  if (input.totalStars >= 10) earned.push('ten_stars');
  if (input.totalStars >= 50) earned.push('fifty_stars');

  if (deliveredWishes >= 1) earned.push('first_wish');
  if (deliveredWishes >= 5) earned.push('five_wishes');

  return earned;
}

/**
 * Аватарын гоёл нээгдсэн эсэхийг шалгана.
 */
export function isAvatarItemUnlocked(
  item: Pick<AvatarItem, 'unlockLevel' | 'requiredBadgeCode'>,
  childLevel: number,
  earnedBadgeCodes: ReadonlySet<string>,
): boolean {
  if (childLevel < item.unlockLevel) {
    return false;
  }
  if (item.requiredBadgeCode && !earnedBadgeCodes.has(item.requiredBadgeCode)) {
    return false;
  }
  return true;
}
