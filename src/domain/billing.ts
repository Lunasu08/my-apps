import type {
  FamilySubscription,
  SubscriptionEntitlement,
  SubscriptionStatus,
  SubscriptionTrialClaim,
} from '../types/domain';

export const TRIAL_DURATION_DAYS = 7;
export const PAST_DUE_GRACE_DAYS = 3;
export const INVOICE_EXPIRY_MINUTES = 30;
export const SANDBOX_QPAY_PROVIDER = 'qpay_sandbox';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  trialing: 'Үнэгүй туршилт',
  active: 'Идэвхтэй',
  past_due: 'Төлбөр хүлээгдэж байна',
  expired: 'Хугацаа дууссан',
  cancelled: 'Цуцлагдсан',
  suspended: 'Түр түдгэлзүүлсэн',
  pending_payment: 'Төлбөр баталгаажаагүй',
};

function parseTimestamp(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ts = Date.parse(iso);
  return Number.isNaN(ts) ? null : ts;
}

function ceilDaysDiff(targetMs: number, nowMs: number): number {
  if (targetMs <= nowMs) return 0;
  return Math.max(1, Math.ceil((targetMs - nowMs) / MS_PER_DAY));
}

/**
 * §18 — Гэр бүлийн захиалгын эрхийн төлөв ба «Зөвхөн унших горим»-ын дүрэм.
 *
 * - `trialing`: 7 хоногийн туршилт хүчинтэй үед бүх үйлдэл нээлттэй; хугацаа дуусвал `expired` (зөвхөн унших).
 * - `active`: хугацаа хүчинтэй үед бүх үйлдэл нээлттэй; хугацаа өнгөрвөл 3 хоногийн уучлал (`past_due`), түүнээс цааш `expired`.
 * - `past_due`: 3 хоногийн уучлалын хугацаанд бичих нээлттэй (анхааруулгатай), өнгөрвөл `expired` (зөвхөн унших).
 * - `cancelled`: одоогийн хугацаа дуусах хүртэл нээлттэй, дууссаны дараа `cancelled` (зөвхөн унших).
 * - `pending_payment`: туршилт эсвэл идэвхтэй хугацаа үлдсэн бол нээлттэй, үгүй бол зөвхөн унших.
 * - `expired`, `suspended`: шууд «Зөвхөн унших горим».
 *
 * Зөвхөн унших горимд:
 * - НЭЭЛТТЭЙ: түүх/хэтэвч/хүсэл/тайлан харах, өмнө нь олгогдсон мөнгө/хүслийг хүлээн авснаа баталгаажуулах, маргаан шийдэх, төлбөр төлөх.
 * - ХААЛТТАЙ: шинэ даалгавар үүсгэх/засах, шинэ илгээлт явуулах, үнэлгээ өгөх, өдөр хаах, шинэ мөнгө/хүслийн хүсэлт үүсгэх, гишүүн нэмэх.
 */
export function evaluateSubscriptionEntitlement(
  subscription: FamilySubscription,
  now: Date = new Date(),
): SubscriptionEntitlement {
  const nowMs = now.getTime();
  const trialEndMs = parseTimestamp(subscription.trialEndsAt);
  const periodEndMs = parseTimestamp(subscription.currentPeriodEnd);

  let effectiveStatus: SubscriptionStatus = subscription.status;
  let isReadOnly = false;
  let isPastDueGrace = false;
  let daysRemaining = 0;
  let graceDaysRemaining = 0;
  let readOnlyReason: string | null = null;

  switch (subscription.status) {
    case 'trialing': {
      if (trialEndMs !== null && nowMs < trialEndMs) {
        effectiveStatus = 'trialing';
        daysRemaining = ceilDaysDiff(trialEndMs, nowMs);
        isReadOnly = false;
      } else {
        effectiveStatus = 'expired';
        isReadOnly = true;
        readOnlyReason =
          '7 хоногийн үнэгүй туршилтын хугацаа дууссан тул зөвхөн унших горимд шилжлээ.';
      }
      break;
    }

    case 'active': {
      if (periodEndMs === null || nowMs < periodEndMs) {
        effectiveStatus = 'active';
        daysRemaining = periodEndMs ? ceilDaysDiff(periodEndMs, nowMs) : 30;
        isReadOnly = false;
      } else {
        const graceEndMs = periodEndMs + PAST_DUE_GRACE_DAYS * MS_PER_DAY;
        if (nowMs < graceEndMs) {
          effectiveStatus = 'past_due';
          isPastDueGrace = true;
          graceDaysRemaining = ceilDaysDiff(graceEndMs, nowMs);
          isReadOnly = false;
        } else {
          effectiveStatus = 'expired';
          isReadOnly = true;
          readOnlyReason =
            'Захиалгын хугацаа болон 3 хоногийн хүлээлгийн хугацаа дууссан тул зөвхөн унших горимд шилжлээ.';
        }
      }
      break;
    }

    case 'past_due': {
      const anchorMs = periodEndMs ?? trialEndMs ?? nowMs - PAST_DUE_GRACE_DAYS * MS_PER_DAY;
      const graceEndMs = anchorMs + PAST_DUE_GRACE_DAYS * MS_PER_DAY;
      if (nowMs < graceEndMs) {
        effectiveStatus = 'past_due';
        isPastDueGrace = true;
        graceDaysRemaining = ceilDaysDiff(graceEndMs, nowMs);
        isReadOnly = false;
      } else {
        effectiveStatus = 'expired';
        isReadOnly = true;
        readOnlyReason =
          'Төлбөр хугацаандаа баталгаажаагүй тул зөвхөн унших горимд шилжлээ.';
      }
      break;
    }

    case 'pending_payment': {
      const activeUntilMs = Math.max(trialEndMs ?? 0, periodEndMs ?? 0);
      if (activeUntilMs > nowMs) {
        effectiveStatus = 'pending_payment';
        daysRemaining = ceilDaysDiff(activeUntilMs, nowMs);
        isReadOnly = false;
      } else {
        effectiveStatus = 'pending_payment';
        isReadOnly = true;
        readOnlyReason =
          'Нэхэмжлэхийн төлбөр баталгаажих хүртэл зөвхөн унших горимд байна.';
      }
      break;
    }

    case 'cancelled': {
      if (periodEndMs !== null && nowMs < periodEndMs) {
        effectiveStatus = 'cancelled';
        daysRemaining = ceilDaysDiff(periodEndMs, nowMs);
        isReadOnly = false;
      } else {
        effectiveStatus = 'cancelled';
        isReadOnly = true;
        readOnlyReason =
          'Захиалга цуцлагдсан тул зөвхөн унших горимд байна. Хуучин түүх бүрэн хадгалагдана.';
      }
      break;
    }

    case 'suspended': {
      effectiveStatus = 'suspended';
      isReadOnly = true;
      readOnlyReason =
        'Энэ гэр бүлийн эрхийг системийн удирдлагаас түр түдгэлзүүлсэн байна.';
      break;
    }

    case 'expired':
    default: {
      effectiveStatus = 'expired';
      isReadOnly = true;
      readOnlyReason =
        'Захиалгын хугацаа дууссан тул зөвхөн унших горимд байна. Өмнөх бүх түүх хадгалагдсан.';
      break;
    }
  }

  return {
    effectiveStatus,
    isReadOnly,
    isPastDueGrace,
    canWriteTasks: !isReadOnly,
    canReviewAndClose: !isReadOnly,
    canCreateWishesAndCashRequests: !isReadOnly,
    canManageMembers: !isReadOnly,
    canConfirmExistingPayouts: true,
    daysRemaining,
    graceDaysRemaining,
    statusLabel: SUBSCRIPTION_STATUS_LABELS[effectiveStatus],
    readOnlyReason,
  };
}

export function assertWriteEntitlement(
  subscription: FamilySubscription,
  now: Date = new Date(),
): SubscriptionEntitlement {
  const entitlement = evaluateSubscriptionEntitlement(subscription, now);
  if (entitlement.isReadOnly) {
    throw new Error(
      entitlement.readOnlyReason ??
        'Захиалгын хугацаа дууссан тул зөвхөн унших горимд байна. Гэр бүлийн эзэмшигч эрхээ сунгаснаар үргэлжлүүлэх боломжтой.',
    );
  }
  return entitlement;
}

/**
 * §18 — Давтан туршилт ашиглах эрсдэл илрүүлэх (нэг эзэмшигч өмнө нь туршилт авсан эсэх).
 */
export function detectRepeatTrialRisk(
  ownerUserId: string,
  existingClaims: SubscriptionTrialClaim[],
  excludeFamilyId?: string,
): { riskFlag: boolean; riskReason: string | null } {
  const priorClaims = existingClaims.filter(
    (claim) =>
      claim.ownerUserId === ownerUserId &&
      (!excludeFamilyId || claim.familyId !== excludeFamilyId),
  );
  if (priorClaims.length === 0) {
    return { riskFlag: false, riskReason: null };
  }
  return {
    riskFlag: true,
    riskReason: `Энэ эзэмшигч өмнө нь ${priorClaims.length} гэр бүлд үнэгүй туршилт идэвхжүүлсэн байна.`,
  };
}

/**
 * QPay sandbox/mock нэхэмжлэхийн QR ачаалал ба холбоос бэлдэх.
 */
export function buildSandboxQPayPayload(input: {
  invoiceRef: string;
  amountMnt: number;
  planName: string;
}): { qrPayload: string; checkoutUrl: string } {
  const safeRef = input.invoiceRef.replace(/[^A-Za-z0-9_-]/g, '');
  return {
    qrPayload: `QPAY_SANDBOX|REF=${safeRef}|AMOUNT=${Math.round(input.amountMnt)}|CUR=MNT`,
    checkoutUrl: `sandbox://qpay/invoice/${safeRef}?amount=${Math.round(input.amountMnt)}`,
  };
}

/**
 * Тогтмол хугацааны тэмдэгт мөр харьцуулалт (timing-attack хамгаалалт).
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Туршилтын webhook болон payload хэш тооцоолох детерминист гарын үсгийн функц.
 * Бодит серверийн `qpay-webhook` Edge Function дээр WebCrypto HMAC-SHA256 ашиглана.
 */
export function computeDeterministicSandboxSignature(
  payload: string,
  secret: string,
): string {
  const input = `${secret}::${payload}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i + 1) * 31);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `sbx_${part1}${part2}`;
}

export function addMonthsIso(baseIso: string, months: number): string {
  const d = new Date(baseIso);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString();
}

export function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(baseIso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}
