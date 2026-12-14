import { addDaysToDateKey, getDateKeyUB } from '@/src/domain/pointRate';
import type { DataSnapshot } from '@/src/data/DataAdapter';
import type { CashPurposeOption } from '@/src/types/domain';

export type ReportPeriod = 'day' | 'week' | 'month';

export interface ChildReportRow {
  childId: string;
  childName: string;
  avatarEmoji: string;
  level: number;
  totalStars: number;
  approvedTasksCount: number;
  pendingSubmissionsCount: number;
  baseMnt: number;
  bonusMnt: number;
  paidDayEarningMnt: number;
  recordBreaksCount: number;
  highestBaseMnt: number;
  cashRequestedCount: number;
  cashRequestedMnt: number;
  cashPaidMnt: number;
  wishesPurchasedCount: number;
  wishesPurchasedMnt: number;
}

export interface PurposeBreakdownRow {
  purposeCode: string;
  label: string;
  requestCount: number;
  totalRequestedMnt: number;
  paidMnt: number;
}

export interface ParentReportSummary {
  period: ReportPeriod;
  startDateKey: string;
  endDateKey: string;
  selectedChildId: string;
  totals: {
    approvedTasksCount: number;
    pendingSubmissionsCount: number;
    baseMnt: number;
    bonusMnt: number;
    paidDayEarningMnt: number;
    recordBreaksCount: number;
    totalStarsEarnedInPeriod: number;
    cashRequestedCount: number;
    cashRequestedMnt: number;
    cashPaidMnt: number;
    wishesPurchasedCount: number;
    wishesPurchasedMnt: number;
  };
  /**
   * Анхаар: Хүүхэд бүрийн бие даасан мэдээлэл (хооронд нь эрэмбэлж харьцуулахгүй).
   */
  byChild: ChildReportRow[];
  byPurpose: PurposeBreakdownRow[];
}

export function getReportDateRange(
  period: ReportPeriod,
  now: Date | string | number = new Date(),
): { startDateKey: string; endDateKey: string } {
  const endDateKey = getDateKeyUB(now);
  if (period === 'day') {
    return { startDateKey: endDateKey, endDateKey };
  }
  if (period === 'week') {
    return {
      startDateKey: addDaysToDateKey(endDateKey, -6),
      endDateKey,
    };
  }
  return {
    startDateKey: addDaysToDateKey(endDateKey, -29),
    endDateKey,
  };
}

function isDateKeyInRange(
  dateKey: string,
  startDateKey: string,
  endDateKey: string,
): boolean {
  return dateKey >= startDateKey && dateKey <= endDateKey;
}

/**
 * §10 / §14. Эцэг эхийн тайлан тооцоологч:
 * - Өдөр / 7 хоног / Сар
 * - Зориулалт бүрээр
 * - Хүүхдүүдийг хооронд нь эрэмбэлж сөргөөр харьцуулахгүй
 */
export function buildParentReportSummary(params: {
  snapshot: DataSnapshot;
  period: ReportPeriod;
  childId?: string;
  purposesCatalog?: readonly CashPurposeOption[];
  now?: Date | string | number;
}): ParentReportSummary {
  const {
    snapshot,
    period,
    childId = 'all',
    purposesCatalog = snapshot.family.cashPurposes ?? [],
    now = new Date(),
  } = params;

  const { startDateKey, endDateKey } = getReportDateRange(period, now);

  const targetChildren =
    childId === 'all'
      ? snapshot.children
      : snapshot.children.filter((c) => c.id === childId);

  const byChild: ChildReportRow[] = targetChildren.map((child) => {
    const subsInRange = snapshot.submissions.filter(
      (s) =>
        s.childId === child.id &&
        isDateKeyInRange(s.taskDate, startDateKey, endDateKey),
    );
    const approvedSubs = subsInRange.filter((s) => s.status === 'approved');
    const pendingSubmissionsCount = subsInRange.filter(
      (s) => s.status === 'pending',
    ).length;

    const baseMnt = approvedSubs.reduce(
      (sum, s) => sum + s.awardedMnt + s.bonusMnt,
      0,
    );
    const bonusMnt = approvedSubs.reduce((sum, s) => sum + s.bonusMnt, 0);

    const closingsInRange = snapshot.dayClosings.filter(
      (c) =>
        c.childId === child.id &&
        isDateKeyInRange(c.day, startDateKey, endDateKey),
    );
    const paidDayEarningMnt = closingsInRange.reduce(
      (sum, c) => sum + c.amountMnt,
      0,
    );
    const recordBreaksCount = closingsInRange.filter(
      (c) => c.isRecord && c.baseMnt > 0,
    ).length;
    const highestBaseMnt = closingsInRange.reduce(
      (max, c) => Math.max(max, c.baseMnt),
      0,
    );

    const cashInRange = snapshot.cashRequests.filter((r) => {
      if (r.childId !== child.id) return false;
      const dayKey = getDateKeyUB(r.requestedAt);
      return isDateKeyInRange(dayKey, startDateKey, endDateKey);
    });
    const activeOrSettledCash = cashInRange.filter(
      (r) => r.status !== 'declined' && r.status !== 'cancelled',
    );
    const paidCash = cashInRange.filter(
      (r) =>
        r.status === 'paid' ||
        r.status === 'received' ||
        (r.status === 'resolved' && r.resolutionType === 'confirmed_paid'),
    );

    const wishesInRange = snapshot.wishes.filter((w) => {
      if (w.childId !== child.id || !w.purchasedAt) return false;
      const dayKey = getDateKeyUB(w.purchasedAt);
      return isDateKeyInRange(dayKey, startDateKey, endDateKey);
    });

    return {
      childId: child.id,
      childName: child.name,
      avatarEmoji: child.avatarEmoji,
      level: child.level,
      totalStars: child.totalStars,
      approvedTasksCount: approvedSubs.length,
      pendingSubmissionsCount,
      baseMnt,
      bonusMnt,
      paidDayEarningMnt,
      recordBreaksCount,
      highestBaseMnt,
      cashRequestedCount: activeOrSettledCash.length,
      cashRequestedMnt: activeOrSettledCash.reduce(
        (sum, r) => sum + r.amountMnt,
        0,
      ),
      cashPaidMnt: paidCash.reduce((sum, r) => sum + r.amountMnt, 0),
      wishesPurchasedCount: wishesInRange.length,
      wishesPurchasedMnt: wishesInRange.reduce(
        (sum, w) => sum + (w.childShareMnt ?? 0),
        0,
      ),
    };
  });

  const targetChildIds = new Set(targetChildren.map((c) => c.id));
  const totalStarsEarnedInPeriod = snapshot.starTransactions
    .filter((st) => {
      if (!targetChildIds.has(st.childId)) return false;
      return isDateKeyInRange(getDateKeyUB(st.createdAt), startDateKey, endDateKey);
    })
    .reduce((sum, st) => sum + st.deltaStars, 0);

  const purposeLabels = new Map<string, string>(
    purposesCatalog.map((p) => [p.code, p.label]),
  );
  const purposeMap = new Map<string, PurposeBreakdownRow>();
  for (const purpose of purposesCatalog) {
    purposeMap.set(purpose.code, {
      purposeCode: purpose.code,
      label: purpose.label,
      requestCount: 0,
      totalRequestedMnt: 0,
      paidMnt: 0,
    });
  }

  for (const req of snapshot.cashRequests) {
    if (!targetChildIds.has(req.childId)) continue;
    if (req.status === 'declined' || req.status === 'cancelled') continue;
    const reqDay = getDateKeyUB(req.requestedAt);
    if (!isDateKeyInRange(reqDay, startDateKey, endDateKey)) continue;

    const existing = purposeMap.get(req.purposeCode) ?? {
      purposeCode: req.purposeCode,
      label: purposeLabels.get(req.purposeCode) ?? req.purposeCode,
      requestCount: 0,
      totalRequestedMnt: 0,
      paidMnt: 0,
    };
    existing.requestCount += 1;
    existing.totalRequestedMnt += req.amountMnt;
    if (
      req.status === 'paid' ||
      req.status === 'received' ||
      (req.status === 'resolved' && req.resolutionType === 'confirmed_paid')
    ) {
      existing.paidMnt += req.amountMnt;
    }
    purposeMap.set(req.purposeCode, existing);
  }

  const byPurpose = Array.from(purposeMap.values()).filter(
    (p) => p.requestCount > 0,
  );

  const totals = {
    approvedTasksCount: byChild.reduce((s, c) => s + c.approvedTasksCount, 0),
    pendingSubmissionsCount: byChild.reduce(
      (s, c) => s + c.pendingSubmissionsCount,
      0,
    ),
    baseMnt: byChild.reduce((s, c) => s + c.baseMnt, 0),
    bonusMnt: byChild.reduce((s, c) => s + c.bonusMnt, 0),
    paidDayEarningMnt: byChild.reduce((s, c) => s + c.paidDayEarningMnt, 0),
    recordBreaksCount: byChild.reduce((s, c) => s + c.recordBreaksCount, 0),
    totalStarsEarnedInPeriod,
    cashRequestedCount: byChild.reduce((s, c) => s + c.cashRequestedCount, 0),
    cashRequestedMnt: byChild.reduce((s, c) => s + c.cashRequestedMnt, 0),
    cashPaidMnt: byChild.reduce((s, c) => s + c.cashPaidMnt, 0),
    wishesPurchasedCount: byChild.reduce(
      (s, c) => s + c.wishesPurchasedCount,
      0,
    ),
    wishesPurchasedMnt: byChild.reduce((s, c) => s + c.wishesPurchasedMnt, 0),
  };

  return {
    period,
    startDateKey,
    endDateKey,
    selectedChildId: childId,
    totals,
    byChild,
    byPurpose,
  };
}
