import { addDaysToDateKey } from '@/src/domain/pointRate';
import { getIsoWeekdayFromDateKey } from '@/src/domain/tasks';

export type WalletTxType =
  | 'day_earning'
  | 'cash_out'
  | 'wish_purchase'
  | 'adjustment';

export interface WalletTxEntry {
  type: WalletTxType;
  amountMnt: number;
}

export type CashRequestStatus =
  | 'pending'
  | 'approved'
  | 'paid'
  | 'received'
  | 'declined'
  | 'cancelled'
  | 'disputed'
  | 'resolved';

export interface CashRequestReservationEntry {
  status: CashRequestStatus;
  amountMnt: number;
}

export type WishStatus =
  | 'awaiting_price'
  | 'goal'
  | 'requested'
  | 'purchased'
  | 'delivered'
  | 'rejected'
  | 'deleted';

export interface WishReservationEntry {
  status: WishStatus;
  childShareMnt: number;
}

export interface WalletSummary {
  totalEarned: number;
  totalCashedOut: number;
  totalWishSpent: number;
  balance: number;
  reserved: number;
  available: number;
}

/**
 * Хэтэвчний үзүүлэлтүүдийг immutable гүйлгээ ба түгжээний бүртгэлээс тооцно (§6):
 * - Үлдэгдэл = бүх гүйлгээний нийлбэр
 * - Түгжигдсэн = зөвшөөрөгдсөн мөнгө авах хүсэлт + хүсэлт гаргасан хүслийн хүүхдийн төлөх дүн
 * - Ашиглах боломжтой = үлдэгдэл − түгжигдсэн
 */
export function calculateWalletSummary(
  transactions: readonly WalletTxEntry[],
  cashRequests: readonly CashRequestReservationEntry[] = [],
  wishes: readonly WishReservationEntry[] = [],
): WalletSummary {
  let totalEarned = 0;
  let totalCashedOut = 0;
  let totalWishSpent = 0;
  let balance = 0;

  for (const tx of transactions) {
    if (!Number.isInteger(tx.amountMnt) || tx.amountMnt === 0) {
      throw new Error('Wallet transaction amountMnt must be a non-zero integer');
    }
    if (tx.type === 'day_earning') {
      if (tx.amountMnt <= 0) {
        throw new Error('day_earning must be positive');
      }
      totalEarned += tx.amountMnt;
    } else if (tx.type === 'cash_out') {
      if (tx.amountMnt >= 0) {
        throw new Error('cash_out must be negative');
      }
      totalCashedOut += Math.abs(tx.amountMnt);
    } else if (tx.type === 'wish_purchase') {
      if (tx.amountMnt >= 0) {
        throw new Error('wish_purchase must be negative');
      }
      totalWishSpent += Math.abs(tx.amountMnt);
    }
    balance += tx.amountMnt;
  }

  let reserved = 0;
  for (const req of cashRequests) {
    if (req.status === 'approved') {
      if (!Number.isInteger(req.amountMnt) || req.amountMnt <= 0) {
        throw new Error('Approved cash request amountMnt must be positive');
      }
      reserved += req.amountMnt;
    }
  }

  for (const wish of wishes) {
    if (wish.status === 'requested') {
      if (!Number.isInteger(wish.childShareMnt) || wish.childShareMnt < 0) {
        throw new Error('Requested wish childShareMnt must be non-negative');
      }
      reserved += wish.childShareMnt;
    }
  }

  return {
    totalEarned,
    totalCashedOut,
    totalWishSpent,
    balance,
    reserved,
    available: balance - reserved,
  };
}

export function validateCashRequestAmount(
  requestedAmountMnt: number,
  availableMnt: number,
  hasOpenCashRequest: boolean,
): { valid: true } | { valid: false; reason: string } {
  if (hasOpenCashRequest) {
    return { valid: false, reason: 'open_request_exists' };
  }
  if (!Number.isInteger(requestedAmountMnt) || requestedAmountMnt < 1) {
    return { valid: false, reason: 'amount_must_be_at_least_1' };
  }
  if (requestedAmountMnt > availableMnt) {
    return { valid: false, reason: 'exceeds_available_balance' };
  }
  return { valid: true };
}

export const DISPUTE_WINDOW_HOURS = 72;
export const DEFAULT_CASH_REQUEST_WEEKDAY = 6; // Бямба

export function validateWalletAdjustment(
  currentBalanceMnt: number,
  adjustmentMnt: number,
  note: string,
): { valid: true; newBalance: number } | { valid: false; reason: string } {
  if (!note || note.trim().length === 0) {
    return { valid: false, reason: 'note_required' };
  }
  if (!Number.isInteger(adjustmentMnt) || adjustmentMnt === 0) {
    return { valid: false, reason: 'adjustment_must_be_non_zero' };
  }
  const newBalance = currentBalanceMnt + adjustmentMnt;
  if (newBalance < 0) {
    return { valid: false, reason: 'negative_balance_forbidden' };
  }
  return { valid: true, newBalance };
}

/**
 * Тогтоосон гарагт (ISO 1..7) мөнгө авах хүсэлт гаргаж болох эсэхийг шалгана.
 * Туршилтын горимд simulateSaturday=true үед өнөөдрийг Бямба (6) гэж үзнэ.
 */
export function getEffectiveCashWeekday(
  todayDateKeyUB: string,
  simulateSaturday = false,
): number {
  if (simulateSaturday) {
    return 6;
  }
  return getIsoWeekdayFromDateKey(todayDateKeyUB);
}

export function isCashRequestAllowedOnWeekday(
  todayDateKeyUB: string,
  configuredIsoWeekday: number,
  simulateSaturday = false,
): boolean {
  const effectiveWeekday = getEffectiveCashWeekday(
    todayDateKeyUB,
    simulateSaturday,
  );
  return effectiveWeekday === configuredIsoWeekday;
}

/**
 * Сүүлийн 7 хоногийн дотор (өнөөдөр болон өмнөх 6 өдөр) цуцлаагүй/татгалзаагүй
 * мөнгө авах хүсэлт гаргасан эсэхийг шалгана.
 */
export function hasWeeklyCashRequestUsed(
  requests: readonly {
    status: CashRequestStatus;
    requestedDateKeyUB: string;
  }[],
  todayDateKeyUB: string,
): boolean {
  const windowStart = addDaysToDateKey(todayDateKeyUB, -6);
  return requests.some((req) => {
    if (req.status === 'cancelled' || req.status === 'declined') {
      return false;
    }
    return (
      req.requestedDateKeyUB >= windowStart &&
      req.requestedDateKeyUB <= todayDateKeyUB
    );
  });
}

export function isWithinDisputeWindow(
  paidAtIso: string,
  now: Date = new Date(),
): boolean {
  const paidMs = new Date(paidAtIso).getTime();
  if (Number.isNaN(paidMs)) return false;
  const diffMs = now.getTime() - paidMs;
  return diffMs >= 0 && diffMs <= DISPUTE_WINDOW_HOURS * 60 * 60 * 1000;
}

export function getDisputeHoursRemaining(
  paidAtIso: string,
  now: Date = new Date(),
): number {
  const paidMs = new Date(paidAtIso).getTime();
  if (Number.isNaN(paidMs)) return 0;
  const deadlineMs = paidMs + DISPUTE_WINDOW_HOURS * 60 * 60 * 1000;
  const diffMs = deadlineMs - now.getTime();
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / (60 * 60 * 1000));
}
