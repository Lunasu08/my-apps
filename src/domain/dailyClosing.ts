export interface DailySubmissionEntry {
  status: 'approved' | 'pending' | 'redo' | 'rejected';
  awardedMnt: number;
  bonusMnt?: number;
}

export interface DailyClosingInput {
  baseMnt: number;
  previousBestMnt: number;
  allowedMultiplier?: 1 | 2;
}

export interface DailyClosingResult {
  baseMnt: number;
  previousBestMnt: number;
  newBestMnt: number;
  isRecord: boolean;
  isFirstRecord: boolean;
  multiplier: 1 | 2;
  amountMnt: number;
  shouldCreateWalletTx: boolean;
}

/**
 * Өдрийн суурь орлого = зөвхөн батлагдсан илгээлтийн (awardedMnt + bonusMnt) нийлбэр.
 * Мөнгөн бус урамшуулал орохгүй.
 */
export function calculateDailyBaseEarnings(
  submissions: readonly DailySubmissionEntry[],
): number {
  let total = 0;
  for (const sub of submissions) {
    if (sub.status !== 'approved') {
      continue;
    }
    const awarded = Number.isFinite(sub.awardedMnt) ? sub.awardedMnt : 0;
    const bonus = Number.isFinite(sub.bonusMnt ?? 0) ? (sub.bonusMnt ?? 0) : 0;
    if (awarded < 0 || bonus < 0) {
      throw new Error('Submission earning amounts cannot be negative');
    }
    total += awarded + bonus;
  }
  return Math.round(total);
}

/**
 * Өдрийн хаалт, рекорд, ×2 үржвэрийн тооцоо (§5):
 * - 0₮ өдөр рекорд болохгүй, гүйлгээ үүсэхгүй.
 * - Эхний эерэг орлоготой өдөр (previousBestMnt === 0): анхны рекорд тогтоох боловч ×1 олгоно.
 * - Өмнөх эерэг рекордоос их бол: шинэ рекорд (×2-оос өмнөх дүн) тогтоож ×allowedMultiplier (анхдагч 2).
 * - Тэнцүү буюу бага бол: ×1, рекорд өөрчлөгдөхгүй.
 */
export function calculateDailyClosing(
  input: DailyClosingInput,
): DailyClosingResult {
  const { baseMnt, previousBestMnt, allowedMultiplier = 2 } = input;

  if (!Number.isInteger(baseMnt) || baseMnt < 0) {
    throw new Error('baseMnt must be a non-negative integer');
  }
  if (!Number.isInteger(previousBestMnt) || previousBestMnt < 0) {
    throw new Error('previousBestMnt must be a non-negative integer');
  }
  if (allowedMultiplier !== 1 && allowedMultiplier !== 2) {
    throw new Error('allowedMultiplier must be 1 or 2');
  }

  if (baseMnt === 0) {
    return {
      baseMnt: 0,
      previousBestMnt,
      newBestMnt: previousBestMnt,
      isRecord: false,
      isFirstRecord: false,
      multiplier: 1,
      amountMnt: 0,
      shouldCreateWalletTx: false,
    };
  }

  if (previousBestMnt === 0) {
    return {
      baseMnt,
      previousBestMnt: 0,
      newBestMnt: baseMnt,
      isRecord: true,
      isFirstRecord: true,
      multiplier: 1,
      amountMnt: baseMnt,
      shouldCreateWalletTx: true,
    };
  }

  if (baseMnt > previousBestMnt) {
    const multiplier = allowedMultiplier;
    return {
      baseMnt,
      previousBestMnt,
      newBestMnt: baseMnt,
      isRecord: true,
      isFirstRecord: false,
      multiplier,
      amountMnt: baseMnt * multiplier,
      shouldCreateWalletTx: true,
    };
  }

  return {
    baseMnt,
    previousBestMnt,
    newBestMnt: previousBestMnt,
    isRecord: false,
    isFirstRecord: false,
    multiplier: 1,
    amountMnt: baseMnt,
    shouldCreateWalletTx: true,
  };
}
