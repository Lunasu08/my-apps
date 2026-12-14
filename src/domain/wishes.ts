import type { WishStatus } from '@/src/domain/wallet';

export const MAX_ACTIVE_WISHES = 10;

export function isActiveWishStatus(status: WishStatus): boolean {
  return (
    status === 'awaiting_price' ||
    status === 'goal' ||
    status === 'requested' ||
    status === 'purchased'
  );
}

export function sanitizeWishLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export interface WishShareResult {
  priceMnt: number;
  parentSharePct: number;
  parentShareMnt: number;
  childShareMnt: number;
  requiresWalletTx: boolean;
}

export interface WishSavingsInput {
  priceMnt: number;
  parentSharePct: number;
  availableMnt: number;
  estimatedTaskRewardMnt?: number;
  estimatedDailyIncomeMnt?: number;
  previousBestDailyMnt?: number;
  recordMultiplier?: number;
}

export interface WishSavingsProjection {
  priceMnt: number;
  parentSharePct: number;
  parentShareMnt: number;
  childShareMnt: number;
  savedMnt: number;
  remainingMnt: number;
  progressPct: number;
  estimatedTasksNeeded: number | null;
  estimatedDaysNeeded: number | null;
  canRequestNow: boolean;
  requiresWalletTx: boolean;
}

export function calculateRecordBreakDaysNeeded(
  remainingMnt: number,
  estimatedDailyIncomeMnt: number,
  previousBestDailyMnt = 0,
  recordMultiplier = 2,
): number | null {
  if (remainingMnt <= 0) {
    return 0;
  }
  const recordBase = Math.max(
    estimatedDailyIncomeMnt,
    previousBestDailyMnt > 0 ? previousBestDailyMnt : 0,
  );
  const mult = recordMultiplier > 1 ? recordMultiplier : 2;
  if (recordBase <= 0) {
    return null;
  }
  return Math.ceil(remainingMnt / (recordBase * mult));
}

/**
 * Хүслийн хүүхдийн төлөх дүн = ceil(үнэ × (100 − эцэг эхийн хувь) / 100) (§7).
 */
export function calculateChildWishShare(
  priceMnt: number,
  parentSharePct: number,
): WishShareResult {
  if (!Number.isInteger(priceMnt) || priceMnt < 1) {
    throw new Error('priceMnt must be an integer >= 1');
  }
  if (
    !Number.isInteger(parentSharePct) ||
    parentSharePct < 0 ||
    parentSharePct > 100
  ) {
    throw new Error('parentSharePct must be an integer between 0 and 100');
  }

  const childShareMnt = Math.ceil((priceMnt * (100 - parentSharePct)) / 100);
  const parentShareMnt = priceMnt - childShareMnt;

  return {
    priceMnt,
    parentSharePct,
    parentShareMnt,
    childShareMnt,
    requiresWalletTx: childShareMnt > 0,
  };
}

/**
 * Хүслийн хуримтлалын тооцоо: хүүхдийн төлөх дүн, дутуу мөнгө, ойролцоогоор хэдэн даалгавар/өдөр (§7).
 */
export function calculateWishSavingsProjection(
  input: WishSavingsInput,
): WishSavingsProjection {
  const {
    priceMnt,
    parentSharePct,
    availableMnt,
    estimatedTaskRewardMnt = 0,
    estimatedDailyIncomeMnt = 0,
  } = input;

  if (!Number.isFinite(availableMnt)) {
    throw new Error('availableMnt must be a finite number');
  }

  const share = calculateChildWishShare(priceMnt, parentSharePct);
  const effectiveAvailable = Math.max(0, Math.floor(availableMnt));
  const savedMnt = Math.min(effectiveAvailable, share.childShareMnt);
  const remainingMnt = Math.max(0, share.childShareMnt - savedMnt);

  const progressPct =
    share.childShareMnt === 0
      ? 100
      : Math.min(100, Math.floor((savedMnt / share.childShareMnt) * 100));

  let estimatedTasksNeeded: number | null = null;
  if (remainingMnt === 0) {
    estimatedTasksNeeded = 0;
  } else if (estimatedTaskRewardMnt > 0) {
    estimatedTasksNeeded = Math.ceil(remainingMnt / estimatedTaskRewardMnt);
  }

  let estimatedDaysNeeded: number | null = null;
  if (remainingMnt === 0) {
    estimatedDaysNeeded = 0;
  } else if (estimatedDailyIncomeMnt > 0) {
    estimatedDaysNeeded = Math.ceil(remainingMnt / estimatedDailyIncomeMnt);
  }

  return {
    ...share,
    savedMnt,
    remainingMnt,
    progressPct,
    estimatedTasksNeeded,
    estimatedDaysNeeded,
    canRequestNow: effectiveAvailable >= share.childShareMnt,
  };
}
