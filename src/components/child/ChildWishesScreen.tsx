import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Gift,
  ImagePlus,
  Plus,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  calculateRecordBreakDaysNeeded,
  calculateWalletSummary,
  calculateWishSavingsProjection,
  getDateKeyUB,
  isActiveWishStatus,
  isTaskScheduledForDate,
  MAX_ACTIVE_WISHES,
  sanitizeWishLinkUrl,
  type WishStatus,
} from '@/src/domain';
import { compressImageFile } from '@/src/utils/camera';
import { formatDateMN, formatMoneyMNT } from '@/src/utils/format';
import { useData } from '@/src/context/DataContext';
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
import { ConfettiCelebration } from '@/src/components/ui/ConfettiCelebration';

interface ChildWishesScreenProps {
  activeChildId: string;
}

type WishesTab = 'active' | 'fulfilled' | 'archived';

type PendingWishDialog =
  | { type: 'request_wish'; wish: Wish }
  | { type: 'cancel_request'; wish: Wish }
  | { type: 'delete_wish'; wish: Wish }
  | { type: 'confirm_received'; wish: Wish };

function getWishStatusLabel(status: WishStatus): string {
  return mn.wishStates[status] ?? status;
}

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

export function ChildWishesScreen({ activeChildId }: ChildWishesScreenProps) {
  const { adapter, snapshot } = useData();
  const [activeTab, setActiveTab] = useState<WishesTab>('active');
  const [showAddForm, setShowAddForm] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isMainGoal, setIsMainGoal] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSavingNew, setIsSavingNew] = useState(false);

  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [dialogAction, setDialogAction] = useState<PendingWishDialog | null>(
    null,
  );
  const [isConfirming, setIsConfirming] = useState(false);
  const [celebrationWishTitle, setCelebrationWishTitle] = useState<
    string | null
  >(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const wallet = calculateWalletSummary(
    snapshot.walletTx.filter((tx) => tx.childId === child.id),
    snapshot.cashRequests.filter((r) => r.childId === child.id),
    snapshot.wishes
      .filter((w) => w.childId === child.id && w.childShareMnt !== null)
      .map((w) => ({
        status: w.status,
        childShareMnt: w.childShareMnt ?? 0,
      })),
  );

  const childWishes = snapshot.wishes.filter((w) => w.childId === child.id);
  const activeWishes = [...childWishes]
    .filter((w) => isActiveWishStatus(w.status))
    .sort((a, b) => a.priority - b.priority);
  const fulfilledWishes = [...childWishes]
    .filter((w) => w.status === 'delivered')
    .sort((a, b) =>
      (b.deliveredAt ?? b.createdAt).localeCompare(a.deliveredAt ?? a.createdAt),
    );
  const archivedWishes = [...childWishes]
    .filter((w) => w.status === 'rejected' || w.status === 'deleted')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // Тооцооны жишиг даалгавар ба өдрийн орлогын суурь
  const todayUB = getDateKeyUB(new Date());
  const pointRate = snapshot.family.pointValueMnt;
  const childAssignments = snapshot.taskAssignments.filter(
    (a) => a.childId === child.id,
  );
  const assignedTasks = snapshot.tasks.filter((t) => {
    const a = childAssignments.find((item) => item.taskId === t.id);
    return t.isActive && Boolean(a);
  });
  const scheduledTodayTasks = assignedTasks.filter((t) => {
    const a = childAssignments.find((item) => item.taskId === t.id);
    return isTaskScheduledForDate(t, a, todayUB);
  });
  const referenceTask = scheduledTodayTasks[0] ?? assignedTasks[0] ?? null;
  const referenceTaskRewardMnt = Math.max(
    pointRate,
    (referenceTask?.points ?? 2) * pointRate,
  );

  const positiveClosings = snapshot.dayClosings.filter(
    (dc) => dc.childId === child.id && dc.baseMnt > 0,
  );
  const avgClosingBaseMnt =
    positiveClosings.length > 0
      ? Math.round(
          positiveClosings.reduce((sum, dc) => sum + dc.baseMnt, 0) /
            positiveClosings.length,
        )
      : 0;
  const scheduledPotentialMnt = scheduledTodayTasks.reduce(
    (sum, t) => sum + (t.points ?? 2) * pointRate,
    0,
  );
  const estimatedDailyIncomeMnt = Math.max(
    pointRate * 2,
    avgClosingBaseMnt || scheduledPotentialMnt,
  );

  const maxActiveWishes =
    snapshot.family.maxActiveWishes ?? MAX_ACTIVE_WISHES;
  const isMaxActiveReached = activeWishes.length >= maxActiveWishes;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const compressed = await compressImageFile(file);
      setImageUrl(compressed);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleCreateWish = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBannerSuccess(null);
    setBannerError(null);

    if (!title.trim()) {
      setFormError(mn.childUI.wishes.formNameError);
      return;
    }
    if (linkUrl.trim() && !sanitizeWishLinkUrl(linkUrl)) {
      setFormError(mn.childUI.wishes.formLinkError);
      return;
    }

    setIsSavingNew(true);
    try {
      await adapter.createWish({
        childId: child.id,
        title: title.trim(),
        description: description.trim(),
        imageUrl,
        linkUrl: linkUrl.trim() || null,
        isMainGoal,
      });
      setTitle('');
      setDescription('');
      setLinkUrl('');
      setImageUrl(null);
      setIsMainGoal(false);
      setShowAddForm(false);
      setActiveTab('active');
      setBannerSuccess(mn.childUI.wishes.createSuccess);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setIsSavingNew(false);
    }
  };

  const handleMoveWish = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= activeWishes.length) return;
    const nextOrder = activeWishes.map((w) => w.id);
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIdx, 0, moved);
    setBannerError(null);
    try {
      await adapter.reorderWishes({
        actorId: child.id,
        childId: child.id,
        orderedWishIds: nextOrder,
      });
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    }
  };

  const handleSetMainGoal = async (wishId: string) => {
    setBannerError(null);
    try {
      await adapter.setMainGoalWish({
        actorId: child.id,
        childId: child.id,
        wishId,
      });
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    }
  };

  const handleConfirmDialog = async () => {
    if (!dialogAction) return;
    setIsConfirming(true);
    setBannerError(null);
    setBannerSuccess(null);

    try {
      const idemKey = `wish_${dialogAction.type}_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      if (dialogAction.type === 'request_wish') {
        await adapter.requestWish({
          actorId: child.id,
          wishId: dialogAction.wish.id,
          idempotencyKey: idemKey,
        });
        setBannerSuccess(mn.common.successDefault);
      } else if (dialogAction.type === 'cancel_request') {
        await adapter.cancelWishRequest({
          actorId: child.id,
          wishId: dialogAction.wish.id,
          idempotencyKey: idemKey,
        });
        setBannerSuccess(mn.common.successDefault);
      } else if (dialogAction.type === 'delete_wish') {
        await adapter.deleteWish({
          actorId: child.id,
          wishId: dialogAction.wish.id,
        });
        setBannerSuccess(mn.common.successDefault);
      } else if (dialogAction.type === 'confirm_received') {
        const titleDone = dialogAction.wish.title;
        await adapter.confirmWishReceived(child.id, dialogAction.wish.id);
        setActiveTab('fulfilled');
        setCelebrationWishTitle(titleDone);
      }
      setDialogAction(null);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
      setDialogAction(null);
    } finally {
      setIsConfirming(false);
    }
  };

  const getDialogProps = (): {
    title: string;
    description: string;
    variant: 'primary' | 'warm' | 'danger';
    details: ConfirmDialogDetailRow[];
  } | null => {
    if (!dialogAction) return null;
    const { wish } = dialogAction;
    if (dialogAction.type === 'request_wish') {
      return {
        title: mn.childUI.wishes.confirmRequestTitle,
        description: mn.childUI.wishes.confirmRequestDesc,
        variant: 'warm',
        details: [
          { label: mn.glossary.wish, value: wish.title },
          {
            label: mn.childUI.wishes.childShareLabel,
            value: formatMoneyMNT(wish.childShareMnt ?? 0),
          },
        ],
      };
    }
    if (dialogAction.type === 'cancel_request') {
      return {
        title: mn.childUI.wishes.confirmCancelRequestTitle,
        description: mn.childUI.wishes.confirmCancelRequestDesc,
        variant: 'primary',
        details: [
          { label: mn.glossary.wish, value: wish.title },
          {
            label: mn.childUI.wishes.childShareLabel,
            value: formatMoneyMNT(wish.childShareMnt ?? 0),
          },
        ],
      };
    }
    if (dialogAction.type === 'delete_wish') {
      return {
        title: mn.childUI.wishes.confirmDeleteTitle,
        description: mn.childUI.wishes.confirmDeleteDesc,
        variant: 'danger',
        details: [{ label: mn.glossary.wish, value: wish.title }],
      };
    }
    return {
      title: mn.childUI.wishes.confirmReceivedTitle,
      description: mn.childUI.wishes.confirmReceivedDesc,
      variant: 'warm',
      details: [{ label: mn.glossary.wish, value: wish.title }],
    };
  };

  const dialogProps = getDialogProps();

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            {mn.childUI.wishes.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {mn.childUI.wishes.subtitle}
          </p>
        </div>

        <Button
          variant="warm"
          size="child"
          disabled={isMaxActiveReached}
          onClick={() => {
            setShowAddForm((prev) => !prev);
            setFormError(null);
          }}
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
          <span>{mn.childUI.wishes.addWishButton}</span>
        </Button>
      </header>

      <div className="rounded-2xl border border-amber-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
        <div className="font-semibold text-slate-700 dark:text-slate-300 font-mono tabular-nums">
          {mn.childUI.wishes.activeCountPrefix}{' '}
          <strong className="text-slate-900 dark:text-slate-100">
            {activeWishes.length} / {maxActiveWishes}
          </strong>
        </div>
        <div className="font-semibold text-slate-700 dark:text-slate-300 font-mono tabular-nums">
          {mn.glossary.availableTitle}:{' '}
          <strong className="text-teal-700 dark:text-teal-300">
            {formatMoneyMNT(wallet.available)}
          </strong>
        </div>
      </div>

      {isMaxActiveReached ? (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
          {mn.childUI.wishes.maxLimitReached}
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

      {/* Шинэ хүсэл нэмэх маягт */}
      {showAddForm ? (
        <Card tone="warm">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>{mn.childUI.wishes.formTitle}</CardTitle>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                aria-label={mn.common.close}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </CardHeader>

          <form onSubmit={handleCreateWish} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="wish-title-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {mn.childUI.wishes.formNameLabel}
              </label>
              <input
                id="wish-title-input"
                type="text"
                maxLength={80}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder={mn.childUI.wishes.formNamePlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="wish-reason-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {mn.childUI.wishes.formReasonLabel}
              </label>
              <textarea
                id="wish-reason-input"
                rows={2}
                maxLength={240}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={mn.childUI.wishes.formReasonPlaceholder}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="wish-link-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.childUI.wishes.formLinkLabel}
                </label>
                <input
                  id="wish-link-input"
                  type="url"
                  value={linkUrl}
                  onChange={(e) => {
                    setLinkUrl(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder={mn.childUI.wishes.formLinkPlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {mn.childUI.wishes.formPhotoLabel}
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePhotoChange(e)}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    <span>{mn.childUI.wishes.formPhotoUpload}</span>
                  </Button>
                  {imageUrl ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setImageUrl(null)}
                    >
                      {mn.childUI.wishes.formPhotoRemove}
                    </Button>
                  ) : null}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {mn.childUI.wishes.formPhotoPrivacyNote}
                </p>
              </div>
            </div>

            {imageUrl ? (
              <div className="w-28 h-28 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                <img
                  src={imageUrl}
                  alt={title || mn.glossary.wish}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : null}

            <label className="inline-flex items-center gap-2.5 min-h-[44px] text-sm font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isMainGoal}
                onChange={(e) => setIsMainGoal(e.target.checked)}
                className="h-5 w-5 rounded border-slate-300 text-amber-500 focus:ring-amber-500"
              />
              <span>{mn.childUI.wishes.formSetMainGoal}</span>
            </label>

            {formError ? (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                {formError}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                variant="warm"
                size="child"
                disabled={isSavingNew}
              >
                {isSavingNew ? mn.common.loading : mn.childUI.wishes.formSaveButton}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => setShowAddForm(false)}
              >
                {mn.childUI.wishes.formCancelButton}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {/* Хэсгийн табууд */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            {
              id: 'active' as const,
              label: `${mn.childUI.wishes.tabActive} (${activeWishes.length})`,
            },
            {
              id: 'fulfilled' as const,
              label: `${mn.childUI.wishes.tabFulfilled} (${fulfilledWishes.length})`,
            },
            {
              id: 'archived' as const,
              label: `${mn.childUI.wishes.tabArchived} (${archivedWishes.length})`,
            },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={[
                'min-h-[44px] rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold border transition-colors cursor-pointer',
                active
                  ? 'bg-amber-500 text-slate-950 border-amber-500 dark:bg-amber-400 dark:border-amber-400'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800',
              ].join(' ')}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 1. Идэвхтэй хүслүүд */}
      {activeTab === 'active' ? (
        activeWishes.length === 0 ? (
          <Card tone="warm">
            <div className="py-8 text-center space-y-1.5">
              <p className="text-base font-bold text-slate-800 dark:text-slate-200">
                {mn.childUI.wishes.emptyActiveTitle}
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {mn.childUI.wishes.emptyActiveDesc}
              </p>
            </div>
          </Card>
        ) : (
          <div className="space-y-4">
            {activeWishes.map((wish, idx) => {
              const safeLink = wish.linkUrl
                ? sanitizeWishLinkUrl(wish.linkUrl)
                : null;
              const isLockedOrPurchased =
                wish.status === 'requested' || wish.status === 'purchased';

              const projection =
                wish.priceMnt !== null
                  ? calculateWishSavingsProjection({
                      priceMnt: wish.priceMnt,
                      parentSharePct: wish.parentSharePct,
                      availableMnt: isLockedOrPurchased
                        ? (wish.childShareMnt ?? 0)
                        : wallet.available,
                      estimatedTaskRewardMnt: referenceTaskRewardMnt,
                      estimatedDailyIncomeMnt,
                    })
                  : null;
              const recordBreakDaysNeeded = projection
                ? calculateRecordBreakDaysNeeded(
                    projection.remainingMnt,
                    estimatedDailyIncomeMnt,
                    child.bestDailyMnt,
                    snapshot.family.recordMultiplier,
                  )
                : null;

              return (
                <Card
                  key={wish.id}
                  tone={wish.isMainGoal ? 'warm' : 'default'}
                  className={
                    wish.isMainGoal
                      ? 'border-amber-400 dark:border-amber-500'
                      : ''
                  }
                >
                  <div className="flex flex-col sm:flex-row gap-4">
                    <div className="h-24 w-24 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-amber-50 dark:bg-slate-800 flex items-center justify-center shrink-0">
                      {wish.imageUrl ? (
                        <img
                          src={wish.imageUrl}
                          alt={wish.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Gift
                          className="h-9 w-9 text-amber-600 dark:text-amber-400"
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold">
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              #{idx + 1}
                            </span>
                            {wish.isMainGoal ? (
                              <>
                                <span aria-hidden="true" className="text-slate-400">
                                  ·
                                </span>
                                <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300">
                                  <Target className="h-3.5 w-3.5" aria-hidden="true" />
                                  {mn.childUI.wishes.mainGoalBadge}
                                </span>
                              </>
                            ) : null}
                            <span aria-hidden="true" className="text-slate-400">
                              ·
                            </span>
                            <span className={`font-bold ${getWishStatusColor(wish.status)}`}>
                              {getWishStatusLabel(wish.status)}
                            </span>
                          </div>

                          <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100">
                            {wish.title}
                          </h2>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void handleMoveWish(idx, -1)}
                            aria-label={mn.childUI.wishes.moveUpLabel}
                            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === activeWishes.length - 1}
                            onClick={() => void handleMoveWish(idx, 1)}
                            aria-label={mn.childUI.wishes.moveDownLabel}
                            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowDown className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {wish.description ? (
                        <p className="text-sm text-slate-600 dark:text-slate-400">
                          {wish.description}
                        </p>
                      ) : null}

                      {safeLink ? (
                        <div>
                          <a
                            href={safeLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{mn.childUI.wishes.openLinkLabel}</span>
                          </a>
                        </div>
                      ) : null}

                      {wish.note ? (
                        <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          {wish.note}
                        </p>
                      ) : null}

                      {/* Төлөвийн мэдэгдэл ба хуримтлалын тооцоо */}
                      {wish.status === 'awaiting_price' ? (
                        <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                          {mn.childUI.wishes.awaitingPriceNote}
                        </p>
                      ) : null}

                      {projection ? (
                        <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                            <div>
                              <div className="text-slate-500 dark:text-slate-400">
                                {mn.childUI.wishes.totalPriceLabel}
                              </div>
                              <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                                {formatMoneyMNT(projection.priceMnt)}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500 dark:text-slate-400">
                                {mn.childUI.wishes.parentShareLabel} (
                                {projection.parentSharePct}%)
                              </div>
                              <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                                {formatMoneyMNT(projection.parentShareMnt)}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500 dark:text-slate-400">
                                {mn.childUI.wishes.childShareLabel}
                              </div>
                              <div className="font-mono tabular-nums font-extrabold text-teal-700 dark:text-teal-300">
                                {formatMoneyMNT(projection.childShareMnt)}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                              <span className="text-slate-600 dark:text-slate-400">
                                {mn.childUI.wishes.savedLabel}:{' '}
                                <strong className="text-slate-900 dark:text-slate-100">
                                  {formatMoneyMNT(projection.savedMnt)}
                                </strong>
                              </span>
                              <span className="text-slate-600 dark:text-slate-400">
                                {mn.childUI.wishes.remainingLabel}:{' '}
                                <strong className="text-slate-900 dark:text-slate-100">
                                  {formatMoneyMNT(projection.remainingMnt)}
                                </strong>
                              </span>
                            </div>
                            <div
                              role="progressbar"
                              aria-valuenow={projection.progressPct}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={wish.title}
                              className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                            >
                              <div
                                className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all duration-300"
                                style={{ width: `${projection.progressPct}%` }}
                              />
                            </div>
                          </div>

                          {wish.status === 'goal' ? (
                            projection.remainingMnt === 0 ? (
                              <p className="text-xs font-bold text-teal-700 dark:text-teal-300 flex items-center gap-1.5">
                                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{mn.childUI.wishes.readyToRequestNote}</span>
                              </p>
                            ) : (
                              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                                  {projection.estimatedTasksNeeded !== null ? (
                                    <span>
                                      {mn.childUI.wishes.estimateApproxPrefix}{' '}
                                      {projection.estimatedTasksNeeded}{' '}
                                      {mn.childUI.wishes.estimateTimesUnit}{' '}
                                      {referenceTask?.title ?? mn.glossary.task}
                                    </span>
                                  ) : null}
                                  {projection.estimatedDaysNeeded !== null ? (
                                    <>
                                      <span aria-hidden="true" className="text-slate-400">
                                        ·
                                      </span>
                                      <span>
                                        {mn.childUI.wishes.estimateApproxPrefix}{' '}
                                        {projection.estimatedDaysNeeded}{' '}
                                        {mn.childUI.wishes.estimateDaysUnit}
                                      </span>
                                    </>
                                  ) : null}
                                  {recordBreakDaysNeeded !== null ? (
                                    <>
                                      <span aria-hidden="true" className="text-slate-400">
                                        ·
                                      </span>
                                      <span className="text-amber-700 dark:text-amber-300 font-semibold">
                                        {mn.childUI.wishes.estimateRecordPrefix}{' '}
                                        {recordBreakDaysNeeded}{' '}
                                        {mn.childUI.wishes.estimateDaysUnit}
                                      </span>
                                    </>
                                  ) : null}
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {mn.childUI.wishes.estimateDisclaimer}
                                </p>
                              </div>
                            )
                          ) : null}
                        </div>
                      ) : null}

                      {wish.status === 'requested' ? (
                        <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                          {mn.childUI.wishes.requestedLockedNote}
                        </p>
                      ) : null}
                      {wish.status === 'purchased' ? (
                        <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                          {mn.childUI.wishes.purchasedReadyNote}
                        </p>
                      ) : null}

                      {/* Үйлдлүүд */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {!wish.isMainGoal && isActiveWishStatus(wish.status) ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void handleSetMainGoal(wish.id)}
                          >
                            <Target className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{mn.childUI.wishes.setMainGoalButton}</span>
                          </Button>
                        ) : null}

                        {wish.status === 'goal' && projection?.canRequestNow ? (
                          <Button
                            variant="warm"
                            size="md"
                            onClick={() =>
                              setDialogAction({ type: 'request_wish', wish })
                            }
                          >
                            {mn.childUI.wishes.requestWishButton}
                          </Button>
                        ) : null}

                        {wish.status === 'requested' ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setDialogAction({ type: 'cancel_request', wish })
                            }
                          >
                            {mn.childUI.wishes.cancelWishRequestButton}
                          </Button>
                        ) : null}

                        {wish.status === 'purchased' ? (
                          <Button
                            variant="warm"
                            size="child"
                            onClick={() =>
                              setDialogAction({
                                type: 'confirm_received',
                                wish,
                              })
                            }
                          >
                            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                            <span>{mn.childUI.wishes.confirmReceivedButton}</span>
                          </Button>
                        ) : null}

                        {wish.status === 'awaiting_price' ||
                        wish.status === 'goal' ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setDialogAction({ type: 'delete_wish', wish })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{mn.childUI.wishes.deleteWishButton}</span>
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : null}

      {/* 2. Биелсэн хүслүүд цомог */}
      {activeTab === 'fulfilled' ? (
        <Card tone="warm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy
                className="h-5 w-5 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
              <span>{mn.childUI.wishes.albumTitle}</span>
            </CardTitle>
            <CardDescription>{mn.childUI.wishes.albumSubtitle}</CardDescription>
          </CardHeader>

          {fulfilledWishes.length === 0 ? (
            <div className="mt-4 py-8 text-center space-y-1">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                {mn.childUI.wishes.albumEmptyTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mn.childUI.wishes.albumEmptyDesc}
              </p>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {fulfilledWishes.map((wish) => (
                <div
                  key={wish.id}
                  className="rounded-2xl border border-amber-200/80 dark:border-slate-800 bg-amber-50/40 dark:bg-slate-950/40 p-4 space-y-3"
                >
                  <div className="h-36 w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center">
                    {wish.imageUrl ? (
                      <img
                        src={wish.imageUrl}
                        alt={wish.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Trophy
                        className="h-10 w-10 text-amber-500"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                      {wish.title}
                    </h3>
                    {wish.deliveredAt ? (
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        {mn.childUI.wishes.deliveredOnPrefix}{' '}
                        {formatDateMN(wish.deliveredAt)}
                      </div>
                    ) : null}
                    {wish.priceMnt !== null ? (
                      <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {mn.childUI.wishes.totalPriceLabel}:{' '}
                        <strong>{formatMoneyMNT(wish.priceMnt)}</strong> ·{' '}
                        {mn.childUI.wishes.childShareLabel}:{' '}
                        <strong>
                          {formatMoneyMNT(wish.childShareMnt ?? 0)}
                        </strong>
                      </div>
                    ) : null}
                    {wish.note ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {wish.note}
                      </p>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}

      {/* 3. Татгалзсан ба хасагдсан хүслүүд */}
      {activeTab === 'archived' ? (
        <Card>
          {archivedWishes.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
              {mn.childUI.wishes.emptyArchivedTitle}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {archivedWishes.map((wish) => (
                <div
                  key={wish.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 text-sm">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {wish.title}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className={`font-semibold ${getWishStatusColor(wish.status)}`}>
                        {getWishStatusLabel(wish.status)}
                      </span>
                    </div>
                    {wish.note ? (
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {wish.note}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatDateMN(wish.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}

      <ConfirmDialog
        open={dialogProps !== null}
        title={dialogProps?.title ?? ''}
        description={dialogProps?.description ?? ''}
        variant={dialogProps?.variant ?? 'primary'}
        details={dialogProps?.details}
        isSubmitting={isConfirming}
        onCancel={() => setDialogAction(null)}
        onConfirm={() => void handleConfirmDialog()}
      />

      <ConfettiCelebration
        open={celebrationWishTitle !== null}
        wishTitle={celebrationWishTitle ?? ''}
        onClose={() => setCelebrationWishTitle(null)}
      />
    </div>
  );
}
