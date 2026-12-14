import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Info,
  Lock,
  ShieldAlert,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  calculateWalletSummary,
  DEFAULT_CASH_REQUEST_WEEKDAY,
  getDateKeyUB,
  getDisputeHoursRemaining,
  getEffectiveCashWeekday,
  hasWeeklyCashRequestUsed,
  isCashRequestAllowedOnWeekday,
  isWithinDisputeWindow,
  validateCashRequestAmount,
  type CashRequestStatus,
  type WalletTxType,
} from '@/src/domain';
import { useData } from '@/src/context/DataContext';
import { formatDateTimeMN, formatMoneyMNT } from '@/src/utils/format';
import type { CashRequest } from '@/src/types/domain';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';
import {
  ConfirmDialog,
  type ConfirmDialogDetailRow,
} from '@/src/components/ui/ConfirmDialog';

interface ChildWalletScreenProps {
  activeChildId: string;
}

type TxFilter = 'all' | WalletTxType;

type PendingDialogAction =
  | {
      type: 'submit_request';
      amountMnt: number;
      purposeCode: string;
      purposeLabel: string;
      reason: string;
    }
  | {
      type: 'cancel_request';
      request: CashRequest;
    }
  | {
      type: 'confirm_received';
      request: CashRequest;
    }
  | {
      type: 'dispute_request';
      request: CashRequest;
    };

function getStatusColorClass(status: CashRequestStatus): string {
  switch (status) {
    case 'pending':
      return 'text-amber-700 dark:text-amber-300';
    case 'approved':
      return 'text-teal-700 dark:text-teal-300';
    case 'paid':
      return 'text-amber-800 dark:text-amber-300';
    case 'received':
    case 'resolved':
      return 'text-teal-700 dark:text-teal-400';
    case 'disputed':
    case 'declined':
      return 'text-red-700 dark:text-red-400';
    case 'cancelled':
      return 'text-slate-500 dark:text-slate-400';
    default:
      return 'text-slate-700 dark:text-slate-300';
  }
}

function getWeekdayNameByIso(iso: number): string {
  return (
    mn.time.weekdaysByIso[iso as keyof typeof mn.time.weekdaysByIso] ??
    String(iso)
  );
}

export function ChildWalletScreen({ activeChildId }: ChildWalletScreenProps) {
  const { adapter, catalog, snapshot } = useData();
  const [txFilter, setTxFilter] = useState<TxFilter>('all');
  const [amountInput, setAmountInput] = useState('');
  const [purposeCode, setPurposeCode] = useState('');
  const [reasonInput, setReasonInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [dialogAction, setDialogAction] = useState<PendingDialogAction | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const child = useMemo(() => {
    if (!snapshot) return null;
    return (
      snapshot.children.find((c) => c.id === activeChildId) ??
      snapshot.children[0] ??
      null
    );
  }, [snapshot, activeChildId]);

  if (!snapshot || !child) {
    return (
      <Card tone="warm">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.common.loading}
        </p>
      </Card>
    );
  }

  const childTransactions = snapshot.walletTx
    .filter((tx) => tx.childId === child.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const childRequests = snapshot.cashRequests
    .filter((r) => r.childId === child.id)
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));

  const childWishes = snapshot.wishes.filter(
    (w) => w.childId === child.id && w.childShareMnt !== null,
  );

  const wallet = calculateWalletSummary(
    childTransactions,
    childRequests,
    childWishes.map((w) => ({
      status: w.status,
      childShareMnt: w.childShareMnt ?? 0,
    })),
  );

  const now = new Date();
  const todayUB = getDateKeyUB(now);
  const configuredWeekday =
    snapshot.family.cashRequestWeekday ?? DEFAULT_CASH_REQUEST_WEEKDAY;
  const simulateSaturday = Boolean(
    snapshot.isDemo && snapshot.family.demoSimulateSaturday,
  );
  const effectiveWeekday = getEffectiveCashWeekday(todayUB, simulateSaturday);
  const weekdayAllowed = isCashRequestAllowedOnWeekday(
    todayUB,
    configuredWeekday,
    simulateSaturday,
  );

  const hasOpenRequest = childRequests.some(
    (r) => r.status === 'pending' || r.status === 'approved',
  );
  const weeklyUsed = hasWeeklyCashRequestUsed(
    childRequests.map((r) => ({
      status: r.status,
      requestedDateKeyUB: getDateKeyUB(r.requestedAt),
    })),
    todayUB,
  );

  const canSubmitNewRequest =
    weekdayAllowed && !hasOpenRequest && !weeklyUsed && wallet.available > 0;

  const activeAttentionRequests = childRequests.filter(
    (r) =>
      r.status === 'pending' ||
      r.status === 'approved' ||
      r.status === 'paid' ||
      r.status === 'disputed',
  );

  const filteredTx =
    txFilter === 'all'
      ? childTransactions
      : childTransactions.filter((tx) => tx.type === txFilter);

  const cashPurposeOptions =
    snapshot.family.cashPurposes && snapshot.family.cashPurposes.length > 0
      ? snapshot.family.cashPurposes
      : catalog.cashPurposes;
  const purposeMap = new Map(
    cashPurposeOptions.map((p) => [p.code, p.label]),
  );

  const handlePrepareRequest = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBannerSuccess(null);
    setBannerError(null);

    if (!purposeCode) {
      setFormError(mn.childUI.wallet.purposeRequiredError);
      return;
    }

    const parsed = Number(amountInput.replaceAll(',', '').trim());
    const check = validateCashRequestAmount(
      parsed,
      wallet.available,
      hasOpenRequest,
    );
    if (!check.valid) {
      setFormError(mn.childUI.wallet.amountInvalidError);
      return;
    }

    setDialogAction({
      type: 'submit_request',
      amountMnt: parsed,
      purposeCode,
      purposeLabel: purposeMap.get(purposeCode) ?? purposeCode,
      reason: reasonInput.trim(),
    });
  };

  const handleConfirmDialog = async (payload: {
    note: string;
    channel: 'cash' | 'bank';
    resolutionType: 'confirmed_paid' | 'refund_adjustment';
  }) => {
    if (!dialogAction) return;
    setIsSubmitting(true);
    setBannerError(null);
    setBannerSuccess(null);

    try {
      const idemKey = `child_wallet_${dialogAction.type}_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      if (dialogAction.type === 'submit_request') {
        await adapter.requestCash({
          childId: child.id,
          amountMnt: dialogAction.amountMnt,
          purposeCode: dialogAction.purposeCode,
          reason: dialogAction.reason,
          idempotencyKey: idemKey,
        });
        setAmountInput('');
        setPurposeCode('');
        setReasonInput('');
        setBannerSuccess(mn.childUI.wallet.requestSubmittedSuccess);
      } else if (dialogAction.type === 'cancel_request') {
        await adapter.cancelCashRequest({
          actorId: child.id,
          cashRequestId: dialogAction.request.id,
          idempotencyKey: idemKey,
        });
        setBannerSuccess(mn.parentUI.requests.actionSuccessCancelled);
      } else if (dialogAction.type === 'confirm_received') {
        await adapter.confirmCashReceived(child.id, dialogAction.request.id);
        setBannerSuccess(mn.common.successDefault);
      } else if (dialogAction.type === 'dispute_request') {
        await adapter.disputeCash(
          child.id,
          dialogAction.request.id,
          payload.note,
        );
        setBannerSuccess(mn.common.successDefault);
      }
      setDialogAction(null);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
      setDialogAction(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const getDialogProps = (): {
    title: string;
    description: string;
    variant: 'primary' | 'warm' | 'danger';
    details: ConfirmDialogDetailRow[];
    noteConfig?: {
      label: string;
      placeholder?: string;
      required?: boolean;
    };
  } | null => {
    if (!dialogAction) return null;
    if (dialogAction.type === 'submit_request') {
      return {
        title: mn.childUI.wallet.confirmSubmitTitle,
        description: mn.childUI.wallet.confirmSubmitDesc,
        variant: 'warm',
        details: [
          {
            label: mn.childUI.wallet.amountLabel,
            value: formatMoneyMNT(dialogAction.amountMnt),
          },
          {
            label: mn.childUI.wallet.purposeLabel,
            value: dialogAction.purposeLabel,
          },
        ],
      };
    }
    if (dialogAction.type === 'cancel_request') {
      return {
        title: mn.childUI.wallet.confirmCancelTitle,
        description: mn.childUI.wallet.confirmCancelDesc,
        variant: 'danger',
        details: [
          {
            label: mn.childUI.wallet.amountLabel,
            value: formatMoneyMNT(dialogAction.request.amountMnt),
          },
          {
            label: mn.childUI.wallet.purposeLabel,
            value:
              purposeMap.get(dialogAction.request.purposeCode) ??
              dialogAction.request.purposeCode,
          },
        ],
      };
    }
    if (dialogAction.type === 'confirm_received') {
      return {
        title: mn.childUI.wallet.confirmReceivedTitle,
        description: mn.childUI.wallet.confirmReceivedDesc,
        variant: 'primary',
        details: [
          {
            label: mn.childUI.wallet.amountLabel,
            value: formatMoneyMNT(dialogAction.request.amountMnt),
          },
          {
            label: mn.parentUI.requests.channelLabel,
            value:
              dialogAction.request.payoutChannel === 'bank'
                ? mn.childUI.wallet.channelBank
                : mn.childUI.wallet.channelCash,
          },
        ],
      };
    }
    return {
      title: mn.childUI.wallet.confirmDisputeTitle,
      description: mn.childUI.wallet.confirmDisputeDesc,
      variant: 'danger',
      details: [
        {
          label: mn.childUI.wallet.amountLabel,
          value: formatMoneyMNT(dialogAction.request.amountMnt),
        },
      ],
      noteConfig: {
        label: mn.childUI.wallet.disputeNoteLabel,
        placeholder: mn.childUI.wallet.disputeNotePlaceholder,
        required: true,
      },
    };
  };

  const dialogProps = getDialogProps();

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
          {mn.childUI.wallet.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.childUI.wallet.subtitle}
        </p>
      </header>

      <div className="rounded-2xl border border-amber-200 dark:border-slate-700 bg-amber-50/70 dark:bg-slate-900 px-4 py-3 flex items-start gap-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
        <Info
          className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <span>{mn.common.realMoneyNotice}</span>
      </div>

      {bannerSuccess ? (
        <div
          role="status"
          className="rounded-2xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 px-4 py-3 text-sm font-semibold text-teal-900 dark:text-teal-200 flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{bannerSuccess}</span>
        </div>
      ) : null}

      {bannerError ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-semibold text-red-800 dark:text-red-200 flex items-center gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{bannerError}</span>
        </div>
      ) : null}

      {/* Хэтэвчний 3 гол дүн (§6) */}
      <section aria-label={mn.glossary.walletTitle} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <Card tone="warm" className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>{mn.childUI.wallet.balanceCardTitle}</span>
              <Wallet className="h-4 w-4 text-amber-600" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono tabular-nums text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
              {formatMoneyMNT(wallet.balance)}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {mn.childUI.wallet.balanceCardDesc}
            </p>
          </Card>

          <Card tone="warm" className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>{mn.childUI.wallet.lockedCardTitle}</span>
              <Lock className="h-4 w-4 text-slate-500" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono tabular-nums text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
              {formatMoneyMNT(wallet.reserved)}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {mn.childUI.wallet.lockedCardDesc}
            </p>
          </Card>

          <Card tone="warm" className="p-4 sm:p-5 border-teal-300 dark:border-teal-700">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-teal-700 dark:text-teal-300">
              <span>{mn.childUI.wallet.availableCardTitle}</span>
              <CheckCircle2
                className="h-4 w-4 text-teal-600 dark:text-teal-400"
                aria-hidden="true"
              />
            </div>
            <div className="mt-2 font-mono tabular-nums text-2xl sm:text-3xl font-extrabold text-teal-700 dark:text-teal-300">
              {formatMoneyMNT(wallet.available)}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {mn.childUI.wallet.availableCardDesc}
            </p>
          </Card>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="flex items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400">
              {mn.childUI.wallet.summaryTotalEarned}:
            </span>
            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
              {formatMoneyMNT(wallet.totalEarned)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400">
              {mn.childUI.wallet.summaryTotalCashedOut}:
            </span>
            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
              {formatMoneyMNT(wallet.totalCashedOut)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400">
              {mn.childUI.wallet.summaryTotalWishSpent}:
            </span>
            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
              {formatMoneyMNT(wallet.totalWishSpent)}
            </span>
          </div>
        </div>
      </section>

      {/* Анхаарах хүсэлтүүд (цуцлах, батлах, маргаан нээх) */}
      {activeAttentionRequests.length > 0 ? (
        <Card tone="warm">
          <CardHeader>
            <CardTitle>{mn.childUI.wallet.activeRequestsTitle}</CardTitle>
          </CardHeader>
          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {activeAttentionRequests.map((req) => {
              const withinDispute =
                req.status === 'paid' && req.paidAt
                  ? isWithinDisputeWindow(req.paidAt, now)
                  : false;
              const hoursLeft =
                req.status === 'paid' && req.paidAt
                  ? getDisputeHoursRemaining(req.paidAt, now)
                  : 0;

              return (
                <div key={req.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-mono tabular-nums font-extrabold text-base text-slate-900 dark:text-slate-100">
                          {formatMoneyMNT(req.amountMnt)}
                        </span>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className={`font-bold ${getStatusColorClass(req.status)}`}>
                          {mn.cashRequestStates[req.status]}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        <span>
                          {purposeMap.get(req.purposeCode) ?? req.purposeCode}
                        </span>
                        {req.payoutChannel ? (
                          <>
                            {' · '}
                            <span>
                              {req.payoutChannel === 'bank'
                                ? mn.childUI.wallet.channelBank
                                : mn.childUI.wallet.channelCash}
                            </span>
                          </>
                        ) : null}
                        {' · '}
                        <span className="tabular-nums">
                          {formatDateTimeMN(req.requestedAt)}
                        </span>
                      </div>
                      {req.reason ? (
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {req.reason}
                        </p>
                      ) : null}
                      {req.note ? (
                        <p className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                          {req.note}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {req.status === 'pending' ? (
                    <div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setDialogAction({
                            type: 'cancel_request',
                            request: req,
                          })
                        }
                      >
                        {mn.childUI.wallet.cancelRequestButton}
                      </Button>
                    </div>
                  ) : null}

                  {req.status === 'paid' ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="primary"
                          size="md"
                          onClick={() =>
                            setDialogAction({
                              type: 'confirm_received',
                              request: req,
                            })
                          }
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          <span>{mn.childUI.wallet.confirmReceivedButton}</span>
                        </Button>
                        <Button
                          variant="danger"
                          size="md"
                          disabled={!withinDispute}
                          onClick={() =>
                            setDialogAction({
                              type: 'dispute_request',
                              request: req,
                            })
                          }
                        >
                          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                          <span>{mn.childUI.wallet.disputeButton}</span>
                        </Button>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {withinDispute
                          ? `${mn.childUI.wallet.disputeDeadlinePrefix} ${hoursLeft} ${mn.childUI.wallet.disputeHoursUnit}`
                          : mn.childUI.wallet.disputeExpiredNotice}
                      </p>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      {/* Мөнгө авах шинэ хүсэлтийн маягт */}
      <Card tone="warm">
        <CardHeader>
          <CardTitle>{mn.childUI.wallet.requestSectionTitle}</CardTitle>
          <CardDescription>{mn.childUI.wallet.requestRuleNote}</CardDescription>
        </CardHeader>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span>
            {mn.childUI.wallet.configuredWeekdayPrefix}{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {getWeekdayNameByIso(configuredWeekday)}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {mn.childUI.wallet.todayWeekdayPrefix}{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {getWeekdayNameByIso(effectiveWeekday)}
            </strong>
          </span>
          {simulateSaturday ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-teal-700 dark:text-teal-300">
                {mn.childUI.wallet.simulatedSaturdayNotice}
              </span>
            </>
          ) : null}
        </div>

        {!weekdayAllowed || hasOpenRequest || weeklyUsed || wallet.available <= 0 ? (
          <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 p-4 space-y-3 text-sm text-slate-700 dark:text-slate-300">
            <div className="flex items-start gap-2.5">
              <Clock
                className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1">
                {!weekdayAllowed ? (
                  <p>{mn.childUI.wallet.weekdayBlockedNotice}</p>
                ) : null}
                {weeklyUsed ? (
                  <p>{mn.childUI.wallet.weeklyLimitBlockedNotice}</p>
                ) : null}
                {hasOpenRequest ? (
                  <p>{mn.childUI.wallet.openRequestBlockedNotice}</p>
                ) : null}
                {wallet.available <= 0 ? (
                  <p>{mn.childUI.wallet.zeroAvailableNotice}</p>
                ) : null}
              </div>
            </div>
            {snapshot.isDemo && !weekdayAllowed ? (
              <div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void adapter.setDemoSaturdayMode(true)}
                >
                  <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
                  <span>{mn.demo.simulateSaturdayButton}</span>
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}

        {canSubmitNewRequest ? (
          <form onSubmit={handlePrepareRequest} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="child-cash-amount"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.childUI.wallet.amountLabel}
                </label>
                <input
                  id="child-cash-amount"
                  type="number"
                  min={1}
                  max={wallet.available}
                  step={1}
                  inputMode="numeric"
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder={mn.childUI.wallet.amountPlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="child-cash-purpose"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.childUI.wallet.purposeLabel}
                </label>
                <select
                  id="child-cash-purpose"
                  value={purposeCode}
                  onChange={(e) => {
                    setPurposeCode(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-amber-500"
                >
                  <option value="">
                    {mn.childUI.wallet.purposePlaceholder}
                  </option>
                  {cashPurposeOptions.map((purpose) => (
                    <option key={purpose.code} value={purpose.code}>
                      {purpose.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="child-cash-reason"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {mn.childUI.wallet.reasonLabel}
              </label>
              <input
                id="child-cash-reason"
                type="text"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder={mn.childUI.wallet.reasonPlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-amber-500"
              />
            </div>

            {formError ? (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                {formError}
              </p>
            ) : null}

            <Button type="submit" variant="warm" size="child">
              {mn.childUI.wallet.submitRequestButton}
            </Button>
          </form>
        ) : null}
      </Card>

      {/* Бүх хүсэлтийн түүх */}
      <Card>
        <CardHeader>
          <CardTitle>{mn.childUI.wallet.requestsHistoryTitle}</CardTitle>
        </CardHeader>
        {childRequests.length === 0 ? (
          <div className="mt-4 py-6 text-center space-y-1">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              {mn.childUI.wallet.requestsEmptyTitle}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {mn.childUI.wallet.requestsEmptyDesc}
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {childRequests.map((req) => (
              <div
                key={req.id}
                className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {formatMoneyMNT(req.amountMnt)}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className={`font-semibold ${getStatusColorClass(req.status)}`}>
                      {mn.cashRequestStates[req.status]}
                    </span>
                    {req.payoutChannel ? (
                      <>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="text-xs text-slate-600 dark:text-slate-400">
                          {req.payoutChannel === 'bank'
                            ? mn.childUI.wallet.channelBank
                            : mn.childUI.wallet.channelCash}
                        </span>
                      </>
                    ) : null}
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {req.method === 'instant_handover'
                        ? mn.childUI.wallet.methodInstant
                        : mn.childUI.wallet.methodRequest}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {purposeMap.get(req.purposeCode) ?? req.purposeCode}
                    {req.reason ? ` — ${req.reason}` : ''}
                  </div>
                  {req.resolutionType ? (
                    <div className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                      {req.resolutionType === 'refund_adjustment'
                        ? mn.childUI.wallet.resolutionRefunded
                        : mn.childUI.wallet.resolutionConfirmedPaid}
                    </div>
                  ) : null}
                  {req.note ? (
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {req.note}
                    </div>
                  ) : null}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  {formatDateTimeMN(req.requestedAt)}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Өөрчлөгддөггүй гүйлгээний түүх (walletTx) */}
      <Card>
        <CardHeader>
          <CardTitle>{mn.childUI.wallet.ledgerTitle}</CardTitle>
          <CardDescription>
            {mn.childUI.wallet.ledgerImmutableNote}
          </CardDescription>
        </CardHeader>

        <div className="mt-4 flex flex-wrap gap-2">
          {(
            [
              'all',
              'day_earning',
              'cash_out',
              'wish_purchase',
              'adjustment',
            ] as const
          ).map((filterKey) => {
            const active = txFilter === filterKey;
            return (
              <button
                key={filterKey}
                type="button"
                onClick={() => setTxFilter(filterKey)}
                className={[
                  'min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer',
                  active
                    ? 'bg-amber-500 text-slate-950 border-amber-500 dark:bg-amber-400 dark:border-amber-400'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800',
                ].join(' ')}
              >
                {mn.childUI.wallet.txFilters[filterKey]}
              </button>
            );
          })}
        </div>

        {filteredTx.length === 0 ? (
          <div className="mt-4 py-6 text-center space-y-1">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              {mn.childUI.wallet.ledgerEmptyTitle}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {mn.childUI.wallet.ledgerEmptyDesc}
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {filteredTx.map((tx) => {
              const isPositive = tx.amountMnt > 0;
              return (
                <div
                  key={tx.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={[
                        'h-9 w-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                        isPositive
                          ? 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
                      ].join(' ')}
                    >
                      {tx.type === 'adjustment' ? (
                        <SlidersHorizontal
                          className="h-4 w-4"
                          aria-hidden="true"
                        />
                      ) : isPositive ? (
                        <ArrowDownLeft
                          className="h-4 w-4"
                          aria-hidden="true"
                        />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {mn.childUI.wallet.txTypeLabels[tx.type]}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 break-words">
                        {tx.note}
                      </div>
                      <div className="text-xs text-slate-400 dark:text-slate-500 tabular-nums mt-0.5">
                        {formatDateTimeMN(tx.createdAt)}
                      </div>
                    </div>
                  </div>
                  <div
                    className={[
                      'font-mono tabular-nums text-sm sm:text-base font-extrabold shrink-0',
                      isPositive
                        ? 'text-teal-700 dark:text-teal-400'
                        : 'text-slate-900 dark:text-slate-100',
                    ].join(' ')}
                  >
                    {isPositive ? '+' : ''}
                    {formatMoneyMNT(tx.amountMnt)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={dialogProps !== null}
        title={dialogProps?.title ?? ''}
        description={dialogProps?.description ?? ''}
        variant={dialogProps?.variant ?? 'primary'}
        details={dialogProps?.details}
        noteConfig={dialogProps?.noteConfig}
        isSubmitting={isSubmitting}
        onCancel={() => setDialogAction(null)}
        onConfirm={handleConfirmDialog}
      />
    </div>
  );
}
