import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Gift,
  PencilLine,
  ShoppingBag,
  X,
  XCircle,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  calculateChildWishShare,
  getParentCapabilities,
  sanitizeWishLinkUrl,
  type WishStatus,
} from '@/src/domain';
import { useData } from '@/src/context/DataContext';
import { formatDateMN, formatMoneyMNT } from '@/src/utils/format';
import type { AuthenticatedParentMember } from '@/src/components/parent/ParentPinLockScreen';
import type { Wish } from '@/src/types/domain';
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

interface ParentWishesPanelProps {
  activeMember: AuthenticatedParentMember;
  childFilter: string;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

type WishConfirmAction =
  | { type: 'purchase'; wish: Wish; childName: string }
  | { type: 'reject'; wish: Wish; childName: string };

function getWishStatusColor(status: WishStatus): string {
  switch (status) {
    case 'awaiting_price':
      return 'text-amber-700 dark:text-amber-300';
    case 'goal':
      return 'text-slate-700 dark:text-slate-200';
    case 'requested':
      return 'text-amber-800 dark:text-amber-300';
    case 'purchased':
    case 'delivered':
      return 'text-teal-700 dark:text-teal-300';
    case 'rejected':
      return 'text-red-700 dark:text-red-400';
    case 'deleted':
      return 'text-slate-500 dark:text-slate-400';
  }
}

export function ParentWishesPanel({
  activeMember,
  childFilter,
  onSuccess,
  onError,
}: ParentWishesPanelProps) {
  const { adapter, snapshot } = useData();
  const caps = getParentCapabilities(activeMember.role);

  const [editingWish, setEditingWish] = useState<Wish | null>(null);
  const [priceInput, setPriceInput] = useState('');
  const [sharePctInput, setSharePctInput] = useState('0');
  const [noteInput, setNoteInput] = useState('');
  const [priceError, setPriceError] = useState<string | null>(null);
  const [isSavingPrice, setIsSavingPrice] = useState(false);

  const [confirmAction, setConfirmAction] = useState<WishConfirmAction | null>(
    null,
  );
  const [isConfirming, setIsConfirming] = useState(false);

  if (!snapshot) return null;

  const childMap = new Map(snapshot.children.map((c) => [c.id, c]));
  const filteredWishes = snapshot.wishes
    .filter((w) => childFilter === 'all' || w.childId === childFilter)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const awaitingPrice = filteredWishes.filter(
    (w) => w.status === 'awaiting_price',
  );
  const requestedBuy = filteredWishes.filter((w) => w.status === 'requested');
  const goalsAndPurchased = filteredWishes.filter(
    (w) => w.status === 'goal' || w.status === 'purchased',
  );
  const closedWishes = filteredWishes.filter(
    (w) =>
      w.status === 'delivered' ||
      w.status === 'rejected' ||
      w.status === 'deleted',
  );

  const openPriceEditor = (wish: Wish) => {
    setEditingWish(wish);
    setPriceInput(wish.priceMnt !== null ? String(wish.priceMnt) : '');
    setSharePctInput(String(wish.parentSharePct ?? 0));
    setNoteInput(wish.note ?? '');
    setPriceError(null);
  };

  const parsedPrice = Number(priceInput.replaceAll(',', '').trim());
  const parsedSharePct = Number(sharePctInput);
  let liveShare: ReturnType<typeof calculateChildWishShare> | null = null;
  if (
    Number.isInteger(parsedPrice) &&
    parsedPrice >= 1 &&
    Number.isInteger(parsedSharePct) &&
    parsedSharePct >= 0 &&
    parsedSharePct <= 100
  ) {
    liveShare = calculateChildWishShare(parsedPrice, parsedSharePct);
  }

  const handleSavePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWish || !caps.canManageCashAndWishes) return;
    setPriceError(null);

    if (!Number.isInteger(parsedPrice) || parsedPrice < 1) {
      setPriceError(mn.childUI.wallet.amountInvalidError);
      return;
    }
    if (
      !Number.isInteger(parsedSharePct) ||
      parsedSharePct < 0 ||
      parsedSharePct > 100
    ) {
      setPriceError(mn.parentUI.wishes.parentSharePctLabel);
      return;
    }

    setIsSavingPrice(true);
    try {
      await adapter.setWishPrice({
        actorId: activeMember.userId,
        wishId: editingWish.id,
        priceMnt: parsedPrice,
        parentSharePct: parsedSharePct,
        note: noteInput.trim(),
        idempotencyKey: `set_wish_price_${editingWish.id}_${Date.now()}`,
      });
      setEditingWish(null);
      onSuccess(mn.parentUI.wishes.priceSavedSuccess);
    } catch (err) {
      setPriceError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setIsSavingPrice(false);
    }
  };

  const handleConfirmDialog = async (payload: { note: string }) => {
    if (!confirmAction || !caps.canManageCashAndWishes) return;
    setIsConfirming(true);
    try {
      const idemKey = `parent_wish_${confirmAction.type}_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      if (confirmAction.type === 'purchase') {
        await adapter.purchaseWish({
          actorId: activeMember.userId,
          wishId: confirmAction.wish.id,
          idempotencyKey: idemKey,
        });
        onSuccess(mn.parentUI.wishes.purchaseSuccess);
      } else {
        await adapter.rejectWish({
          actorId: activeMember.userId,
          wishId: confirmAction.wish.id,
          note: payload.note,
          idempotencyKey: idemKey,
        });
        onSuccess(mn.parentUI.wishes.rejectSuccess);
      }
      setConfirmAction(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : mn.common.unknownError);
      setConfirmAction(null);
    } finally {
      setIsConfirming(false);
    }
  };

  const renderWishRow = (wish: Wish) => {
    const child = childMap.get(wish.childId);
    const childName = child?.name ?? wish.childId;
    const safeLink = wish.linkUrl ? sanitizeWishLinkUrl(wish.linkUrl) : null;
    const canEditPrice =
      wish.status === 'awaiting_price' ||
      wish.status === 'goal' ||
      wish.status === 'requested' ||
      wish.status === 'rejected';
    const canReject =
      wish.status === 'awaiting_price' ||
      wish.status === 'goal' ||
      wish.status === 'requested';

    return (
      <div
        key={wish.id}
        className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="h-14 w-14 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-amber-50 dark:bg-slate-800 flex items-center justify-center shrink-0">
            {wish.imageUrl ? (
              <img
                src={wish.imageUrl}
                alt={wish.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <Gift className="h-5 w-5 text-amber-600" aria-hidden="true" />
            )}
          </div>

          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {child ? `${child.avatarEmoji} ${childName}` : childName}
              </span>
              <span aria-hidden="true" className="text-slate-400">
                ·
              </span>
              <span className="font-extrabold text-slate-900 dark:text-slate-100">
                {wish.title}
              </span>
              <span aria-hidden="true" className="text-slate-400">
                ·
              </span>
              <span className={`font-semibold ${getWishStatusColor(wish.status)}`}>
                {mn.wishStates[wish.status]}
              </span>
            </div>

            {wish.description ? (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {wish.description}
              </p>
            ) : null}

            {wish.priceMnt !== null ? (
              <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {mn.childUI.wishes.totalPriceLabel}:{' '}
                <strong>{formatMoneyMNT(wish.priceMnt)}</strong> ·{' '}
                {mn.childUI.wishes.parentShareLabel}: {wish.parentSharePct}% ·{' '}
                {mn.childUI.wishes.childShareLabel}:{' '}
                <strong className="text-teal-700 dark:text-teal-300">
                  {formatMoneyMNT(wish.childShareMnt ?? 0)}
                </strong>
                {wish.childShareMnt === 0
                  ? ` · ${mn.parentUI.wishes.parentFundedBadge}`
                  : ''}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="tabular-nums">{formatDateMN(wish.createdAt)}</span>
              {safeLink ? (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-300 hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    <span>{mn.childUI.wishes.openLinkLabel}</span>
                  </a>
                </>
              ) : null}
            </div>

            {wish.note ? (
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {wish.note}
              </p>
            ) : null}
          </div>
        </div>

        {caps.canManageCashAndWishes ? (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {wish.status === 'requested' ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  setConfirmAction({ type: 'purchase', wish, childName })
                }
              >
                <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{mn.parentUI.wishes.purchaseButton}</span>
              </Button>
            ) : null}

            {canEditPrice ? (
              <Button
                variant={wish.status === 'awaiting_price' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => openPriceEditor(wish)}
              >
                <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {wish.priceMnt === null
                    ? mn.parentUI.wishes.setPriceButton
                    : mn.parentUI.wishes.editPriceButton}
                </span>
              </Button>
            ) : null}

            {canReject ? (
              <Button
                variant="danger"
                size="sm"
                onClick={() =>
                  setConfirmAction({ type: 'reject', wish, childName })
                }
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{mn.parentUI.wishes.rejectButton}</span>
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  const confirmDetails: ConfirmDialogDetailRow[] = confirmAction
    ? [
        { label: mn.app.switchToChild, value: confirmAction.childName },
        { label: mn.glossary.wish, value: confirmAction.wish.title },
        ...(confirmAction.wish.priceMnt !== null
          ? [
              {
                label: mn.childUI.wishes.childShareLabel,
                value: formatMoneyMNT(confirmAction.wish.childShareMnt ?? 0),
              },
            ]
          : []),
      ]
    : [];

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>{mn.parentUI.wishes.sectionTitle}</CardTitle>
          <CardDescription>
            {mn.parentUI.wishes.sectionSubtitle}
          </CardDescription>
        </CardHeader>
      </Card>

      {/* Үнэ ба эцэг эхийн хувь тогтоох маягт */}
      {editingWish && caps.canManageCashAndWishes ? (
        <Card className="border-teal-300 dark:border-teal-700">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>{mn.parentUI.wishes.priceModalTitle}</CardTitle>
              <button
                type="button"
                onClick={() => setEditingWish(null)}
                aria-label={mn.common.close}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <CardDescription>
              {childMap.get(editingWish.childId)?.name ?? ''} ·{' '}
              <strong>{editingWish.title}</strong>
            </CardDescription>
          </CardHeader>

          {editingWish.status === 'requested' ? (
            <div className="mt-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
              {mn.parentUI.wishes.priceUnlockWarning}
            </div>
          ) : null}

          <form onSubmit={handleSavePrice} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="parent-wish-price"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.wishes.priceLabel}
                </label>
                <input
                  id="parent-wish-price"
                  type="number"
                  min={1}
                  step={1}
                  value={priceInput}
                  onChange={(e) => {
                    setPriceInput(e.target.value);
                    if (priceError) setPriceError(null);
                  }}
                  placeholder="40000"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="parent-wish-share"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.wishes.parentSharePctLabel} ({sharePctInput}%)
                </label>
                <div className="flex items-center gap-3 min-h-[44px]">
                  <input
                    id="parent-wish-share"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={sharePctInput}
                    onChange={(e) => setSharePctInput(e.target.value)}
                    className="flex-1 accent-teal-700"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    aria-label={mn.parentUI.wishes.parentSharePctLabel}
                    value={sharePctInput}
                    onChange={(e) => setSharePctInput(e.target.value)}
                    className="w-20 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono tabular-nums text-center text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

            {liveShare ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums">
                <span>
                  {mn.parentUI.wishes.parentPayPreviewLabel}{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {formatMoneyMNT(liveShare.parentShareMnt)}
                  </strong>
                </span>
                <span>
                  {mn.parentUI.wishes.childPayPreviewLabel}{' '}
                  <strong className="text-teal-700 dark:text-teal-300">
                    {formatMoneyMNT(liveShare.childShareMnt)}
                  </strong>
                </span>
                {liveShare.childShareMnt === 0 ? (
                  <span className="text-teal-700 dark:text-teal-300 font-semibold">
                    {mn.parentUI.wishes.parentFundedBadge}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label
                htmlFor="parent-wish-note"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {mn.parentUI.wishes.priceNoteLabel}
              </label>
              <input
                id="parent-wish-note"
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder={mn.parentUI.wishes.priceNotePlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            {priceError ? (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                {priceError}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={isSavingPrice}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSavingPrice
                    ? mn.common.loading
                    : mn.parentUI.wishes.savePriceButton}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => setEditingWish(null)}
              >
                {mn.common.cancel}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {requestedBuy.length > 0 ? (
        <Card className="border-amber-300 dark:border-amber-700">
          <CardHeader>
            <CardTitle>{mn.parentUI.wishes.queueRequestedBuy}</CardTitle>
          </CardHeader>
          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {requestedBuy.map(renderWishRow)}
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{mn.parentUI.wishes.queueAwaitingPrice}</CardTitle>
        </CardHeader>
        {awaitingPrice.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
            {mn.parentUI.wishes.emptyTitle}
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {awaitingPrice.map(renderWishRow)}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{mn.parentUI.wishes.queueGoals}</CardTitle>
        </CardHeader>
        {goalsAndPurchased.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
            {mn.parentUI.wishes.emptyTitle}
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {goalsAndPurchased.map(renderWishRow)}
          </div>
        )}
      </Card>

      {closedWishes.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{mn.parentUI.wishes.queueFulfilled}</CardTitle>
          </CardHeader>
          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {closedWishes.map(renderWishRow)}
          </div>
        </Card>
      ) : null}

      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction?.type === 'purchase'
            ? mn.parentUI.wishes.confirmPurchaseTitle
            : mn.parentUI.wishes.confirmRejectTitle
        }
        description={
          confirmAction?.type === 'purchase'
            ? mn.parentUI.wishes.confirmPurchaseDesc
            : mn.parentUI.wishes.confirmRejectDesc
        }
        variant={confirmAction?.type === 'reject' ? 'danger' : 'primary'}
        details={confirmDetails}
        noteConfig={
          confirmAction?.type === 'reject'
            ? {
                label: mn.parentUI.wishes.rejectReasonLabel,
                placeholder: mn.parentUI.wishes.rejectReasonPlaceholder,
                required: true,
              }
            : undefined
        }
        isSubmitting={isConfirming}
        onCancel={() => setConfirmAction(null)}
        onConfirm={(payload) => void handleConfirmDialog(payload)}
      />
    </div>
  );
}
