import type { Task, TaskAssignment, TaskSubmission } from '@/src/types/domain';
import { addDaysToDateKey } from '@/src/domain/pointRate';

/**
 * YYYY-MM-DD огнооноос ISO гараг (1=Даваа .. 7=Ням) тооцно.
 */
export function getIsoWeekdayFromDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return utcDay === 0 ? 7 : utcDay;
}

/**
 * §4.1–4.2: Тухайн өдөр (Asia/Ulaanbaatar YYYY-MM-DD) даалгавар боломжтой эсэхийг шалгана.
 */
export function isTaskScheduledForDate(
  task: Pick<
    Task,
    'isActive' | 'recurrence' | 'selectedWeekdays' | 'scheduledDate'
  >,
  assignment: Pick<TaskAssignment, 'assignedDate' | 'endDate'> | undefined,
  dateKeyUB: string,
): boolean {
  if (!task.isActive || !assignment) {
    return false;
  }
  if (assignment.assignedDate > dateKeyUB) {
    return false;
  }
  if (assignment.endDate && assignment.endDate < dateKeyUB) {
    return false;
  }

  const isoWeekday = getIsoWeekdayFromDateKey(dateKeyUB);
  switch (task.recurrence) {
    case 'daily':
      return true;
    case 'weekdays':
      return isoWeekday >= 1 && isoWeekday <= 5;
    case 'weekends':
      return isoWeekday === 6 || isoWeekday === 7;
    case 'selected_days':
      return task.selectedWeekdays.includes(isoWeekday);
    case 'once':
      return task.scheduledDate === dateKeyUB;
    default:
      return false;
  }
}

/**
 * §4.2: Тухайн өдрийн идэвхтэй илгээлтийн тоо (Зөвхөн pending ба approved тоологдоно; redo/rejected тоологдохгүй).
 */
export function countTodaySubmissionsForLimit(
  submissions: readonly Pick<
    TaskSubmission,
    'childId' | 'taskId' | 'taskDate' | 'status'
  >[],
  childId: string,
  taskId: string,
  dateKeyUB: string,
): number {
  return submissions.filter(
    (s) =>
      s.childId === childId &&
      s.taskId === taskId &&
      s.taskDate === dateKeyUB &&
      (s.status === 'pending' || s.status === 'approved'),
  ).length;
}

/**
 * Өнөөдөр болон өмнөх дараалсан идэвхтэй өдрүүдийн цувралыг (streak) тооцно.
 */
export function calculateActiveStreakDays(
  submissions: readonly Pick<TaskSubmission, 'childId' | 'taskDate' | 'status'>[],
  childId: string,
  todayUB: string,
  lookbackDays = 30,
): number {
  const activeDates = new Set<string>();
  for (const s of submissions) {
    if (
      s.childId === childId &&
      (s.status === 'approved' || s.status === 'pending')
    ) {
      activeDates.add(s.taskDate);
    }
  }

  let streak = 0;
  // Өнөөдөр илгээгээгүй ч өчигдрөөс үргэлжилж буй цувралыг алдахгүйн тулд эхлэх цэгийг шалгана
  let cursor = activeDates.has(todayUB)
    ? todayUB
    : addDaysToDateKey(todayUB, -1);

  for (let i = 0; i < lookbackDays; i++) {
    if (activeDates.has(cursor)) {
      streak += 1;
      cursor = addDaysToDateKey(cursor, -1);
    } else {
      break;
    }
  }
  return streak;
}
