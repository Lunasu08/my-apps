import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  HandCoins,
  ShieldAlert,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  calculateWalletSummary,
  getParentCapabilities,
  validateWalletAdjustment,
  type CashRequestStatus,
} from '@/src/domain';
import { useData } from '@/src/context/DataContext';
import { formatDateTimeMN, formatMoneyMNT } from '@/src/utils/format';
import type { AuthenticatedParentMember } from '@/src/components/parent/ParentPinLockScreen';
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
import { ParentWishesPanel } from '@/src/components/parent/ParentWishesPanel';
import { ParentRewardsPanel } from '@/src/components/parent/ParentRewardsPanel';

interface ParentRequestsScreenProps {
  activeMember: AuthenticatedParentMember;
}

type ParentRequestsTab =
  | 'queue'
  | 'wishes'
  | 'rewards'
  | 'pay_now'
  | 'adjust'
  | 'history';

type PendingParentDialog =
  | {
      type: 'approve';
      request: CashRequest;
      childName: string;
    }
  | {
      type: 'decline';
      request: CashRequest;
      childName: string;
    }
  | {
      type: 'mark_paid';
      request: CashRequest;
      childName: string;
    }
  | {
      type: 'cancel';
      request: CashRequest;
      childName: string;
    }
  | {
      type: 'resolve_dispute';
      request: CashRequest;
      childName: string;
    }
  | {
      type: 'pay_now';
      childId: string;
      childName: string;
      amountMnt: number;
      purposeCode: string;
      purposeLabel: string;
      reason: string;
      channel: 'cash' | 'bank';
    }
  | {
      type: 'adjust_wallet';
      childId: string;
      childName: string;
      signedAmountMnt: number;
      projectedBalanceMnt: number;
      reason: string;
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

export function ParentRequestsScreen({
  activeMember,
}: ParentRequestsScreenProps) {
  const { adapter, catalog, snapshot } = useData();
  const caps = getParentCapabilities(activeMember.role);

  const [activeTab, setActiveTab] = useState<ParentRequestsTab>('queue');
  const [childFilter, setChildFilter] = useState<string>('all');

  const [payNowChildId, setPayNowChildId] = useState<string>('');
  const [payNowAmount, setPayNowAmount] = useState<string>('');
  const [payNowPurpose, setPayNowPurpose] = useState<string>('');
  const [payNowReason, setPayNowReason] = useState<string>('');
  const [payNowChannel, setPayNowChannel] = useState<'cash' | 'bank'>('cash');
  const [payNowError, setPayNowError] = useState<string | null>(null);

  const [adjustChildId, setAdjustChildId] = useState<string>('');
  const [adjustDirection, setAdjustDirection] = useState<'add' | 'sub'>('add');
  const [adjustAmount, setAdjustAmount] = useState<string>('');
  const [adjustReason, setAdjustReason] = useState<string>('');
  const [adjustError, setAdjustError] = useState<string | null>(null);

  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [dialogAction, setDialogAction] = useState<PendingParentDialog | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const children = snapshot?.children ?? [];
  const defaultChildId = children[0]?.id ?? '';
  const effectivePayNowChildId =
    payNowChildId && children.some((c) => c.id === payNowChildId)
      ? payNowChildId
      : defaultChildId;
  const effectiveAdjustChildId =
    adjustChildId && children.some((c) => c.id === adjustChildId)
      ? adjustChildId
      : defaultChildId;

  const walletsByChildId = useMemo(() => {
    const map = new Map<
      string,
      ReturnType<typeof calculateWalletSummary>
    >();
    if (!snapshot) return map;
    for (const c of snapshot.children) {
      map.set(
        c.id,
        calculateWalletSummary(
          snapshot.walletTx.filter((tx) => tx.childId === c.id),
          snapshot.cashRequests.filter((r) => r.childId === c.id),
          snapshot.wishes
            .filter((w) => w.childId === c.id && w.childShareMnt !== null)
            .map((w) => ({
              status: w.status,
              childShareMnt: w.childShareMnt ?? 0,
            })),
        ),
      );
    }
    return map;
  }, [snapshot]);

  if (!snapshot) {
    return (
      <Card>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.common.loading}
        </p>
      </Card>
    );
  }

  const childMap = new Map(snapshot.children.map((c) => [c.id, c]));
  const cashPurposeOptions =
    snapshot.family.cashPurposes && snapshot.family.cashPurposes.length > 0
      ? snapshot.family.cashPurposes
      : catalog.cashPurposes;
  const purposeMap = new Map(
    cashPurposeOptions.map((p) => [p.code, p.label]),
  );

  const filteredRequests = snapshot.cashRequests
    .filter((r) => childFilter === 'all' || r.childId === childFilter)
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));

  const disputedRequests = filteredRequests.filter(
    (r) => r.status === 'disputed',
  );
  const approvedRequests = filteredRequests.filter(
    (r) => r.status === 'approved',
  );
  const pendingRequests = filteredRequests.filter(
    (r) => r.status === 'pending',
  );
  const paidAwaitingRequests = filteredRequests.filter(
    (r) => r.status === 'paid',
  );

  const queueTotalCount =
    disputedRequests.length +
    approvedRequests.length +
    pendingRequests.length +
    paidAwaitingRequests.length;

  const pendingWishActionCount = snapshot.wishes.filter(
    (w) =>
      (childFilter === 'all' || w.childId === childFilter) &&
      (w.status === 'awaiting_price' || w.status === 'requested'),
  ).length;

  const requestedRewardsCount = snapshot.nonCashRewards.filter(
    (r) =>
      (childFilter === 'all' || r.childId === childFilter) &&
      r.status === 'requested',
  ).length;

  const filteredWalletTx = snapshot.walletTx
    .filter((tx) => childFilter === 'all' || tx.childId === childFilter)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const payNowWallet = walletsByChildId.get(effectivePayNowChildId);
  const adjustWallet = walletsByChildId.get(effectiveAdjustChildId);
  const parsedAdjustAbs = Number(adjustAmount.replaceAll(',', '').trim());
  const signedAdjustPreview =
    Number.isInteger(parsedAdjustAbs) && parsedAdjustAbs > 0
      ? adjustDirection === 'add'
        ? parsedAdjustAbs
        : -parsedAdjustAbs
      : 0;
  const projectedBalance =
    (adjustWallet?.balance ?? 0) + signedAdjustPreview;

  const handlePreparePayNow = (e: React.FormEvent) => {
    e.preventDefault();
    setPayNowError(null);
    setBannerError(null);
    setBannerSuccess(null);

    if (!caps.canManageCashAndWishes) return;
    if (!effectivePayNowChildId) return;

    const amount = Number(payNowAmount.replaceAll(',', '').trim());
    if (!Number.isInteger(amount) || amount < 1) {
      setPayNowError(mn.childUI.wallet.amountInvalidError);
      return;
    }
    if (payNowWallet && amount > payNowWallet.available) {
      setPayNowError(mn.childUI.wallet.amountInvalidError);
      return;
    }
    if (!payNowPurpose) {
      setPayNowError(mn.childUI.wallet.purposeRequiredError);
      return;
    }

    const child = childMap.get(effectivePayNowChildId);
    setDialogAction({
      type: 'pay_now',
      childId: effectivePayNowChildId,
      childName: child?.name ?? '',
      amountMnt: amount,
      purposeCode: payNowPurpose,
      purposeLabel: purposeMap.get(payNowPurpose) ?? payNowPurpose,
      reason: payNowReason.trim(),
      channel: payNowChannel,
    });
  };

  const handlePrepareAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    setAdjustError(null);
    setBannerError(null);
    setBannerSuccess(null);

    if (!caps.canAdjustWallet) return;
    if (!effectiveAdjustChildId || !adjustWallet) return;

    const absAmount = Number(adjustAmount.replaceAll(',', '').trim());
    const signedAmount =
      adjustDirection === 'add' ? absAmount : -Math.abs(absAmount);
    const check = validateWalletAdjustment(
      adjustWallet.balance,
      signedAmount,
      adjustReason,
    );

    if (!check.valid) {
      if (check.reason === 'negative_balance_forbidden') {
        setAdjustError(mn.parentUI.requests.adjustNegativeError);
      } else if (check.reason === 'note_required') {
        setAdjustError(mn.parentUI.requests.adjustReasonLabel);
      } else {
        setAdjustError(mn.childUI.wallet.amountInvalidError);
      }
      return;
    }

    const child = childMap.get(effectiveAdjustChildId);
    setDialogAction({
      type: 'adjust_wallet',
      childId: effectiveAdjustChildId,
      childName: child?.name ?? '',
      signedAmountMnt: signedAmount,
      projectedBalanceMnt: check.newBalance,
      reason: adjustReason.trim(),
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
      const idemKey = `parent_req_${dialogAction.type}_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      if (dialogAction.type === 'approve') {
        await adapter.approveCashRequest({
          actorId: activeMember.userId,
          cashRequestId: dialogAction.request.id,
          note: payload.note || undefined,
          idempotencyKey: idemKey,
        });
        setBannerSuccess(mn.parentUI.requests.actionSuccessApproved);
      } else if (dialogAction.type === 'decline') {
        await adapter.declineCashRequest({
          actorId: activeMember.userId,
          cashRequestId: dialogAction.request.id,
          note: payload.note,
          idempotencyKey: idemKey,
        });
        setBannerSuccess(mn.parentUI.requests.actionSuccessDeclined);
      } else if (dialogAction.type === 'mark_paid') {
        await adapter.markCashPaid({
          actorId: activeMember.userId,
          cashRequestId: dialogAction.request.id,
          payoutChannel: payload.channel,
          idempotencyKey: idemKey,
        });
        setBannerSuccess(mn.parentUI.requests.actionSuccessPaid);
      } else if (dialogAction.type === 'cancel') {
        await adapter.cancelCashRequest({
          actorId: activeMember.userId,
          cashRequestId: dialogAction.request.id,
          note: payload.note || undefined,
          idempotencyKey: idemKey,
        });
        setBannerSuccess(mn.parentUI.requests.actionSuccessCancelled);
      } else if (dialogAction.type === 'resolve_dispute') {
        await adapter.resolveCashDispute({
          actorId: activeMember.userId,
          cashRequestId: dialogAction.request.id,
          resolutionType: payload.resolutionType,
          note: payload.note,
          idempotencyKey: idemKey,
        });
        setBannerSuccess(mn.parentUI.requests.actionSuccessResolved);
      } else if (dialogAction.type === 'pay_now') {
        await adapter.payCashNow({
          actorId: activeMember.userId,
          childId: dialogAction.childId,
          amountMnt: dialogAction.amountMnt,
          purposeCode: dialogAction.purposeCode,
          reason: dialogAction.reason,
          payoutChannel: dialogAction.channel,
          idempotencyKey: idemKey,
        });
        setPayNowAmount('');
        setPayNowPurpose('');
        setPayNowReason('');
        setBannerSuccess(mn.parentUI.requests.payNowSuccess);
      } else if (dialogAction.type === 'adjust_wallet') {
        await adapter.adjustWallet({
          actorId: activeMember.userId,
          childId: dialogAction.childId,
          amountMnt: dialogAction.signedAmountMnt,
          note: dialogAction.reason,
          idempotencyKey: idemKey,
        });
        setAdjustAmount('');
        setAdjustReason('');
        setBannerSuccess(mn.parentUI.requests.adjustSuccess);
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

  const getDialogConfig = (): {
    title: string;
    description: string;
    variant: 'primary' | 'warm' | 'danger';
    details: ConfirmDialogDetailRow[];
    showChannelPicker?: boolean;
    noteConfig?: {
      label: string;
      placeholder?: string;
      required?: boolean;
    };
    resolutionPicker?: {
      label: string;
      confirmedLabel: string;
      refundLabel: string;
    };
  } | null => {
    if (!dialogAction) return null;
    if (dialogAction.type === 'approve') {
      return {
        title: mn.parentUI.requests.confirmApproveTitle,
        description: mn.parentUI.requests.confirmApproveDesc,
        variant: 'primary',
        details: [
          { label: mn.app.switchToChild, value: dialogAction.childName },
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
    if (dialogAction.type === 'decline') {
      return {
        title: mn.parentUI.requests.confirmDeclineTitle,
        description: mn.parentUI.requests.confirmDeclineDesc,
        variant: 'danger',
        details: [
          { label: mn.app.switchToChild, value: dialogAction.childName },
          {
            label: mn.childUI.wallet.amountLabel,
            value: formatMoneyMNT(dialogAction.request.amountMnt),
          },
        ],
        noteConfig: {
          label: mn.parentUI.requests.declineReasonLabel,
          placeholder: mn.parentUI.requests.declineReasonPlaceholder,
          required: true,
        },
      };
    }
    if (dialogAction.type === 'mark_paid') {
      return {
        title: mn.parentUI.requests.confirmMarkPaidTitle,
        description: mn.parentUI.requests.confirmMarkPaidDesc,
        variant: 'primary',
        showChannelPicker: true,
        details: [
          { label: mn.app.switchToChild, value: dialogAction.childName },
          {
            label: mn.childUI.wallet.amountLabel,
            value: formatMoneyMNT(dialogAction.request.amountMnt),
          },
        ],
      };
    }
    if (dialogAction.type === 'cancel') {
      return {
        title: mn.parentUI.requests.confirmCancelTitle,
        description: mn.parentUI.requests.confirmCancelDesc,
        variant: 'danger',
        details: [
          { label: mn.app.switchToChild, value: dialogAction.childName },
          {
            label: mn.childUI.wallet.amountLabel,
            value: formatMoneyMNT(dialogAction.request.amountMnt),
          },
        ],
        noteConfig: {
          label: mn.parentUI.requests.cancelReasonLabel,
          placeholder: mn.parentUI.requests.cancelReasonPlaceholder,
          required: false,
        },
      };
    }
    if (dialogAction.type === 'resolve_dispute') {
      return {
        title: mn.parentUI.requests.confirmResolveTitle,
        description: mn.parentUI.requests.confirmResolveDesc,
        variant: 'primary',
        details: [
          { label: mn.app.switchToChild, value: dialogAction.childName },
          {
            label: mn.childUI.wallet.amountLabel,
            value: formatMoneyMNT(dialogAction.request.amountMnt),
          },
        ],
        resolutionPicker: {
          label: mn.parentUI.requests.resolveModeLabel,
          confirmedLabel: mn.parentUI.requests.resolveConfirmedPaidLabel,
          refundLabel: mn.parentUI.requests.resolveRefundLabel,
        },
        noteConfig: {
          label: mn.parentUI.requests.resolveNoteLabel,
          placeholder: mn.parentUI.requests.resolveNotePlaceholder,
          required: true,
        },
      };
    }
    if (dialogAction.type === 'pay_now') {
      return {
        title: mn.parentUI.requests.confirmPayNowTitle,
        description: mn.parentUI.requests.confirmPayNowDesc,
        variant: 'primary',
        details: [
          { label: mn.app.switchToChild, value: dialogAction.childName },
          {
            label: mn.parentUI.requests.payNowAmountLabel,
            value: formatMoneyMNT(dialogAction.amountMnt),
          },
          {
            label: mn.parentUI.requests.payNowPurposeLabel,
            value: dialogAction.purposeLabel,
          },
          {
            label: mn.parentUI.requests.channelLabel,
            value:
              dialogAction.channel === 'bank'
                ? mn.parentUI.requests.channelBank
                : mn.parentUI.requests.channelCash,
          },
        ],
      };
    }
    return {
      title: mn.parentUI.requests.confirmAdjustTitle,
      description: mn.parentUI.requests.confirmAdjustDesc,
      variant: dialogAction.signedAmountMnt < 0 ? 'danger' : 'primary',
      details: [
        { label: mn.app.switchToChild, value: dialogAction.childName },
        {
          label: mn.parentUI.requests.adjustAmountLabel,
          value: `${dialogAction.signedAmountMnt > 0 ? '+' : ''}${formatMoneyMNT(dialogAction.signedAmountMnt)}`,
        },
        {
          label: mn.parentUI.requests.adjustPreviewAfter,
          value: formatMoneyMNT(dialogAction.projectedBalanceMnt),
        },
        {
          label: mn.parentUI.requests.adjustReasonLabel,
          value: dialogAction.reason,
        },
      ],
    };
  };

  const dialogConfig = getDialogConfig();

  const renderRequestRow = (req: CashRequest) => {
    const child = childMap.get(req.childId);
    const childName = child?.name ?? req.childId;
    return (
      <div
        key={req.id}
        className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
            <span className="font-bold text-slate-900 dark:text-slate-100">
              {child ? `${child.avatarEmoji} ${childName}` : childName}
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span className="font-mono tabular-nums font-extrabold text-slate-900 dark:text-slate-100">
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
                    ? mn.parentUI.requests.channelBank
                    : mn.parentUI.requests.channelCash}
                </span>
              </>
            ) : null}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            <span>{purposeMap.get(req.purposeCode) ?? req.purposeCode}</span>
            {req.reason ? ` — ${req.reason}` : ''}
            {' · '}
            <span className="tabular-nums">{formatDateTimeMN(req.requestedAt)}</span>
          </div>
          {req.note ? (
            <div className="text-xs text-slate-700 dark:text-slate-300 font-medium">
              {req.note}
            </div>
          ) : null}
        </div>

        {caps.canManageCashAndWishes ? (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {req.status === 'pending' ? (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    setDialogAction({
                      type: 'approve',
                      request: req,
                      childName,
                    })
                  }
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{mn.parentUI.requests.approveButton}</span>
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() =>
                    setDialogAction({
                      type: 'decline',
                      request: req,
                      childName,
                    })
                  }
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{mn.parentUI.requests.declineButton}</span>
                </Button>
              </>
            ) : null}

            {req.status === 'approved' ? (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    setDialogAction({
                      type: 'mark_paid',
                      request: req,
                      childName,
                    })
                  }
                >
                  <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{mn.parentUI.requests.markPaidButton}</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setDialogAction({
                      type: 'cancel',
                      request: req,
                      childName,
                    })
                  }
                >
                  {mn.parentUI.requests.cancelButton}
                </Button>
              </>
            ) : null}

            {req.status === 'disputed' ? (
              <Button
                variant="danger"
                size="sm"
                onClick={() =>
                  setDialogAction({
                    type: 'resolve_dispute',
                    request: req,
                    childName,
                  })
                }
              >
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{mn.parentUI.requests.resolveDisputeButton}</span>
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
          {mn.parentUI.requests.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.parentUI.requests.subtitle}
        </p>
      </header>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-4 py-3 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
        {mn.common.realMoneyNotice}
      </div>

      {caps.isReadOnly ? (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200"
        >
          {mn.parentUI.roles.viewerReadOnlyBanner}
        </div>
      ) : null}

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

      {/* Хүүхэд бүрийн хэтэвчний хураангуй */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {snapshot.children.map((c) => {
          const w = walletsByChildId.get(c.id);
          return (
            <Card key={c.id} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  {c.avatarEmoji} {c.name}
                </div>
                <div className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                  {mn.glossary.availableTitle}:{' '}
                  <strong className="text-teal-700 dark:text-teal-300 text-sm">
                    {formatMoneyMNT(w?.available ?? 0)}
                  </strong>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                <span>
                  {mn.glossary.balanceTitle}: {formatMoneyMNT(w?.balance ?? 0)}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {mn.glossary.lockedTitle}: {formatMoneyMNT(w?.reserved ?? 0)}
                </span>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Хэсгийн табууд + хүүхдийн шүүлтүүр */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              {
                id: 'queue' as const,
                label: `${mn.parentUI.requests.tabPending}${
                  queueTotalCount > 0 ? ` (${queueTotalCount})` : ''
                }`,
              },
              {
                id: 'wishes' as const,
                label: `${mn.glossary.wish}${
                  pendingWishActionCount > 0
                    ? ` (${pendingWishActionCount})`
                    : ''
                }`,
              },
              {
                id: 'rewards' as const,
                label: `${mn.parentUI.rewards.tabLabel}${
                  requestedRewardsCount > 0
                    ? ` (${requestedRewardsCount})`
                    : ''
                }`,
              },
              { id: 'pay_now' as const, label: mn.parentUI.requests.tabPayNow },
              { id: 'adjust' as const, label: mn.parentUI.requests.tabAdjust },
              { id: 'history' as const, label: mn.parentUI.requests.tabHistory },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={[
                  'min-h-[44px] rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap',
                  active
                    ? 'bg-teal-700 text-white border-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:border-teal-500'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800',
                ].join(' ')}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {(activeTab === 'queue' ||
          activeTab === 'wishes' ||
          activeTab === 'rewards' ||
          activeTab === 'history') && (
          <select
            aria-label={mn.parentUI.requests.selectChildLabel}
            value={childFilter}
            onChange={(e) => setChildFilter(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="all">{mn.parentUI.requests.childFilterAll}</option>
            {snapshot.children.map((c) => (
              <option key={c.id} value={c.id}>
                {c.avatarEmoji} {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {activeTab === 'wishes' ? (
        <ParentWishesPanel
          activeMember={activeMember}
          childFilter={childFilter}
          onSuccess={(msg) => {
            setBannerError(null);
            setBannerSuccess(msg);
          }}
          onError={(msg) => {
            setBannerSuccess(null);
            setBannerError(msg);
          }}
        />
      ) : null}

      {activeTab === 'rewards' ? (
        <ParentRewardsPanel
          activeMember={activeMember}
          childFilter={childFilter}
          onSuccess={(msg) => {
            setBannerError(null);
            setBannerSuccess(msg);
          }}
          onError={(msg) => {
            setBannerSuccess(null);
            setBannerError(msg);
          }}
        />
      ) : null}

      {/* 1. Шийдвэрлэх ба өгөх дараалал */}
      {activeTab === 'queue' ? (
        queueTotalCount === 0 ? (
          <Card>
            <div className="py-6 text-center space-y-1">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                {mn.parentUI.requests.openQueueEmptyTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mn.parentUI.requests.openQueueEmptyDesc}
              </p>
            </div>
          </Card>
        ) : (
          <div className="space-y-4">
            {disputedRequests.length > 0 ? (
              <Card className="border-red-300 dark:border-red-800">
                <CardHeader>
                  <CardTitle className="text-red-700 dark:text-red-400">
                    {mn.parentUI.requests.sectionDisputed}
                  </CardTitle>
                </CardHeader>
                <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                  {disputedRequests.map(renderRequestRow)}
                </div>
              </Card>
            ) : null}

            {approvedRequests.length > 0 ? (
              <Card>
                <CardHeader>
                  <CardTitle>{mn.parentUI.requests.sectionApproved}</CardTitle>
                </CardHeader>
                <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                  {approvedRequests.map(renderRequestRow)}
                </div>
              </Card>
            ) : null}

            {pendingRequests.length > 0 ? (
              <Card>
                <CardHeader>
                  <CardTitle>{mn.parentUI.requests.sectionPending}</CardTitle>
                </CardHeader>
                <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                  {pendingRequests.map(renderRequestRow)}
                </div>
              </Card>
            ) : null}

            {paidAwaitingRequests.length > 0 ? (
              <Card>
                <CardHeader>
                  <CardTitle>
                    {mn.parentUI.requests.sectionPaidAwaiting}
                  </CardTitle>
                </CardHeader>
                <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                  {paidAwaitingRequests.map(renderRequestRow)}
                </div>
              </Card>
            ) : null}
          </div>
        )
      ) : null}

      {/* 2. Хүсэлтгүйгээр «Одоо өгөх» */}
      {activeTab === 'pay_now' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <HandCoins className="h-5 w-5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              <span>{mn.parentUI.requests.payNowTitle}</span>
            </CardTitle>
            <CardDescription>{mn.parentUI.requests.payNowSubtitle}</CardDescription>
          </CardHeader>

          <form onSubmit={handlePreparePayNow} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="pay-now-child"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.requests.selectChildLabel}
                </label>
                <select
                  id="pay-now-child"
                  disabled={!caps.canManageCashAndWishes}
                  value={effectivePayNowChildId}
                  onChange={(e) => setPayNowChildId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {snapshot.children.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.avatarEmoji} {c.name}
                    </option>
                  ))}
                </select>
                {payNowWallet ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {mn.glossary.availableTitle}:{' '}
                    <strong>{formatMoneyMNT(payNowWallet.available)}</strong>
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="pay-now-amount"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.requests.payNowAmountLabel}
                </label>
                <input
                  id="pay-now-amount"
                  type="number"
                  min={1}
                  max={payNowWallet?.available ?? 0}
                  step={1}
                  disabled={!caps.canManageCashAndWishes}
                  value={payNowAmount}
                  onChange={(e) => {
                    setPayNowAmount(e.target.value);
                    if (payNowError) setPayNowError(null);
                  }}
                  placeholder={mn.childUI.wallet.amountPlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="pay-now-purpose"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.requests.payNowPurposeLabel}
                </label>
                <select
                  id="pay-now-purpose"
                  disabled={!caps.canManageCashAndWishes}
                  value={payNowPurpose}
                  onChange={(e) => {
                    setPayNowPurpose(e.target.value);
                    if (payNowError) setPayNowError(null);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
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

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {mn.parentUI.requests.channelLabel}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(['cash', 'bank'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      disabled={!caps.canManageCashAndWishes}
                      onClick={() => setPayNowChannel(option)}
                      className={[
                        'min-h-[44px] rounded-xl px-3 py-2 text-sm font-semibold border transition-colors cursor-pointer disabled:opacity-50',
                        payNowChannel === option
                          ? 'bg-teal-700 text-white border-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:border-teal-500'
                          : 'bg-white text-slate-700 border-slate-300 dark:bg-slate-950 dark:text-slate-200 dark:border-slate-700',
                      ].join(' ')}
                    >
                      {option === 'cash'
                        ? mn.parentUI.requests.channelCash
                        : mn.parentUI.requests.channelBank}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="pay-now-reason"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {mn.parentUI.requests.payNowReasonLabel}
              </label>
              <input
                id="pay-now-reason"
                type="text"
                disabled={!caps.canManageCashAndWishes}
                value={payNowReason}
                onChange={(e) => setPayNowReason(e.target.value)}
                placeholder={mn.parentUI.requests.payNowReasonPlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            {payNowError ? (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                {payNowError}
              </p>
            ) : null}

            {caps.canManageCashAndWishes ? (
              <Button type="submit" variant="primary" size="md">
                {mn.parentUI.requests.payNowSubmitButton}
              </Button>
            ) : null}
          </form>
        </Card>
      ) : null}

      {/* 3. Хэтэвчний залруулга */}
      {activeTab === 'adjust' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <SlidersHorizontal
                className="h-5 w-5 text-teal-700 dark:text-teal-400"
                aria-hidden="true"
              />
              <span>{mn.parentUI.requests.adjustTitle}</span>
            </CardTitle>
            <CardDescription>{mn.parentUI.requests.adjustSubtitle}</CardDescription>
          </CardHeader>

          <div className="mt-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            {mn.parentUI.requests.adjustImmutableWarning}
          </div>

          <form onSubmit={handlePrepareAdjust} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="adjust-child"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.requests.selectChildLabel}
                </label>
                <select
                  id="adjust-child"
                  disabled={!caps.canAdjustWallet}
                  value={effectiveAdjustChildId}
                  onChange={(e) => setAdjustChildId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {snapshot.children.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.avatarEmoji} {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {mn.parentUI.requests.adjustDirectionLabel}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'add' as const, label: mn.parentUI.requests.adjustAddLabel },
                      {
                        id: 'sub' as const,
                        label: mn.parentUI.requests.adjustSubtractLabel,
                      },
                    ] as const
                  ).map((dir) => (
                    <button
                      key={dir.id}
                      type="button"
                      disabled={!caps.canAdjustWallet}
                      onClick={() => setAdjustDirection(dir.id)}
                      className={[
                        'min-h-[44px] rounded-xl px-3 py-2 text-sm font-semibold border transition-colors cursor-pointer disabled:opacity-50',
                        adjustDirection === dir.id
                          ? dir.id === 'sub'
                            ? 'bg-red-600 text-white border-red-600'
                            : 'bg-teal-700 text-white border-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:border-teal-500'
                          : 'bg-white text-slate-700 border-slate-300 dark:bg-slate-950 dark:text-slate-200 dark:border-slate-700',
                      ].join(' ')}
                    >
                      {dir.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="adjust-amount"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.requests.adjustAmountLabel}
                </label>
                <input
                  id="adjust-amount"
                  type="number"
                  min={1}
                  step={1}
                  disabled={!caps.canAdjustWallet}
                  value={adjustAmount}
                  onChange={(e) => {
                    setAdjustAmount(e.target.value);
                    if (adjustError) setAdjustError(null);
                  }}
                  placeholder={mn.childUI.wallet.amountPlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 px-3.5 py-2.5 flex flex-col justify-center text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {mn.parentUI.requests.adjustPreviewCurrent}
                  </span>
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                    {formatMoneyMNT(adjustWallet?.balance ?? 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {mn.parentUI.requests.adjustPreviewAfter}
                  </span>
                  <span
                    className={[
                      'font-mono tabular-nums font-bold',
                      projectedBalance < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-teal-700 dark:text-teal-300',
                    ].join(' ')}
                  >
                    {formatMoneyMNT(projectedBalance)}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="adjust-reason"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {mn.parentUI.requests.adjustReasonLabel}
              </label>
              <textarea
                id="adjust-reason"
                rows={2}
                disabled={!caps.canAdjustWallet}
                value={adjustReason}
                onChange={(e) => {
                  setAdjustReason(e.target.value);
                  if (adjustError) setAdjustError(null);
                }}
                placeholder={mn.parentUI.requests.adjustReasonPlaceholder}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            {adjustError ? (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                {adjustError}
              </p>
            ) : null}

            {caps.canAdjustWallet ? (
              <Button type="submit" variant="primary" size="md">
                {mn.parentUI.requests.adjustSubmitButton}
              </Button>
            ) : null}
          </form>
        </Card>
      ) : null}

      {/* 4. Бүх хүсэлт ба гүйлгээний түүх */}
      {activeTab === 'history' ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{mn.parentUI.requests.historyRequestsTitle}</CardTitle>
            </CardHeader>
            {filteredRequests.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                {mn.childUI.wallet.requestsEmptyTitle}
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {filteredRequests.map((req) => {
                  const child = childMap.get(req.childId);
                  return (
                    <div
                      key={req.id}
                      className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 text-sm">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {child ? `${child.avatarEmoji} ${child.name}` : req.childId}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">
                            ·
                          </span>
                          <span className="font-mono tabular-nums font-bold">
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
                              <span className="text-xs text-slate-500">
                                {req.payoutChannel === 'bank'
                                  ? mn.parentUI.requests.channelBank
                                  : mn.parentUI.requests.channelCash}
                              </span>
                            </>
                          ) : null}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {purposeMap.get(req.purposeCode) ?? req.purposeCode}
                          {req.note ? ` — ${req.note}` : ''}
                        </div>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {formatDateTimeMN(req.requestedAt)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{mn.parentUI.requests.historyTxTitle}</CardTitle>
              <CardDescription>
                {mn.childUI.wallet.ledgerImmutableNote}
              </CardDescription>
            </CardHeader>
            {filteredWalletTx.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                {mn.childUI.wallet.ledgerEmptyTitle}
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {filteredWalletTx.map((tx) => {
                  const child = childMap.get(tx.childId);
                  const isPos = tx.amountMnt > 0;
                  return (
                    <div
                      key={tx.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {child ? `${child.avatarEmoji} ${child.name}` : tx.childId} ·{' '}
                          {mn.childUI.wallet.txTypeLabels[tx.type]}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 break-words">
                          {tx.note}
                        </div>
                        <div className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                          {formatDateTimeMN(tx.createdAt)}
                        </div>
                      </div>
                      <div
                        className={[
                          'font-mono tabular-nums text-sm font-extrabold shrink-0',
                          isPos
                            ? 'text-teal-700 dark:text-teal-400'
                            : 'text-slate-900 dark:text-slate-100',
                        ].join(' ')}
                      >
                        {isPos ? '+' : ''}
                        {formatMoneyMNT(tx.amountMnt)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      ) : null}

      <ConfirmDialog
        open={dialogConfig !== null}
        title={dialogConfig?.title ?? ''}
        description={dialogConfig?.description ?? ''}
        variant={dialogConfig?.variant ?? 'primary'}
        details={dialogConfig?.details}
        showChannelPicker={dialogConfig?.showChannelPicker}
        noteConfig={dialogConfig?.noteConfig}
        resolutionPicker={dialogConfig?.resolutionPicker}
        isSubmitting={isSubmitting}
        onCancel={() => setDialogAction(null)}
        onConfirm={handleConfirmDialog}
      />
    </div>
  );
}
