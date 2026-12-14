import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarOff,
  CheckCircle2,
  Edit3,
  Gift,
  Image as ImageIcon,
  Lock,
  RotateCcw,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  calculateDailyBaseEarnings,
  calculateDailyClosing,
  calculateTaskSubmissionEvaluation,
  getDateKeyUB,
  getParentCapabilities,
  type EvaluationRating,
} from '@/src/domain';
import { useData } from '@/src/context/DataContext';
import {
  formatDateMN,
  formatDateTimeMN,
  formatMoneyMNT,
} from '@/src/utils/format';
import type { TaskSubmission } from '@/src/types/domain';
import type { AuthenticatedParentMember } from '@/src/components/parent/ParentPinLockScreen';
import { getUnclosedPastDaysForChild } from '@/src/components/parent/ParentHomeScreen';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';
import { ConfettiCelebration } from '@/src/components/ui/ConfettiCelebration';

export type ParentReviewTab = 'queue' | 'reviewed' | 'closing';

interface ParentReviewsScreenProps {
  activeMember: AuthenticatedParentMember;
  initialTab?: ParentReviewTab;
  focusSubmissionId?: string | null;
}

const STICKERS = ['🌟', '🏆', '🦁', '🐰', '💪', '🎉', '❤️'];

const RATING_OPTIONS: {
  value: EvaluationRating;
  label: string;
  desc: string;
}[] = [
  {
    value: 'excellent',
    label: `⭐⭐⭐ ${mn.ratings.excellent}`,
    desc: mn.parentUI.reviews.ratingExcellentDesc,
  },
  {
    value: 'good',
    label: `⭐⭐ ${mn.ratings.good}`,
    desc: mn.parentUI.reviews.ratingGoodDesc,
  },
  {
    value: 'average',
    label: `⭐ ${mn.ratings.average}`,
    desc: mn.parentUI.reviews.ratingAverageDesc,
  },
  {
    value: 'redo',
    label: mn.ratings.redo,
    desc: mn.parentUI.reviews.ratingRedoDesc,
  },
  {
    value: 'rejected',
    label: mn.ratings.rejected,
    desc: mn.parentUI.reviews.ratingRejectedDesc,
  },
];

function createAttemptKey(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function getRatingLabel(rating: EvaluationRating | null): string {
  if (rating === 'excellent') return `⭐⭐⭐ ${mn.ratings.excellent}`;
  if (rating === 'good') return `⭐⭐ ${mn.ratings.good}`;
  if (rating === 'average') return `⭐ ${mn.ratings.average}`;
  if (rating === 'redo') return mn.ratings.redo;
  if (rating === 'rejected') return mn.ratings.rejected;
  return '';
}

export function ParentReviewsScreen({
  activeMember,
  initialTab = 'queue',
  focusSubmissionId = null,
}: ParentReviewsScreenProps) {
  const { adapter, catalog, snapshot } = useData();
  const capabilities = getParentCapabilities(activeMember.role);

  const [tab, setTab] = useState<ParentReviewTab>(initialTab);
  const [childFilter, setChildFilter] = useState<string>('all');
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Per-submission review form draft state
  const [reviewDrafts, setReviewDrafts] = useState<
    Record<
      string,
      {
        rating: EvaluationRating;
        bonusMnt: number;
        feedback: string;
        sticker: string | null;
        nonCashCode: string;
        nonCashNote: string;
      }
    >
  >({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  // Correct review modal/inline state
  const [correctingSubId, setCorrectingSubId] = useState<string | null>(null);
  const [correctDraft, setCorrectDraft] = useState<{
    rating: EvaluationRating;
    bonusMnt: number;
    feedback: string;
    sticker: string | null;
    reason: string;
  }>({
    rating: 'good',
    bonusMnt: 0,
    feedback: '',
    sticker: null,
    reason: '',
  });

  // Day closing state
  const [pausedDateInput, setPausedDateInput] = useState<string>(() =>
    getDateKeyUB(new Date()),
  );
  const [pausedReasonInput, setPausedReasonInput] = useState('');
  const [closingTodayConfirmKey, setClosingTodayConfirmKey] = useState<
    string | null
  >(null);
  const [closingActionKey, setClosingActionKey] = useState<string | null>(null);
  const [recordCelebrationSubtitle, setRecordCelebrationSubtitle] = useState<
    string | null
  >(null);

  if (!snapshot) {
    return (
      <Card>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.common.loading}
        </p>
      </Card>
    );
  }

  const todayUB = getDateKeyUB(new Date());
  const pointValueMnt = snapshot.family.pointValueMnt;
  const nonCashRewardOptions =
    snapshot.family.nonCashRewardOptions &&
    snapshot.family.nonCashRewardOptions.length > 0
      ? snapshot.family.nonCashRewardOptions
      : catalog.nonCashRewards;

  const getDraftForSubmission = (sub: TaskSubmission) =>
    reviewDrafts[sub.id] ?? {
      rating: 'excellent' as EvaluationRating,
      bonusMnt: 0,
      feedback: '',
      sticker: '🌟',
      nonCashCode: '',
      nonCashNote: '',
    };

  const updateDraft = (
    sub: TaskSubmission,
    patch: Partial<{
      rating: EvaluationRating;
      bonusMnt: number;
      feedback: string;
      sticker: string | null;
      nonCashCode: string;
      nonCashNote: string;
    }>,
  ) => {
    const current = getDraftForSubmission(sub);
    setReviewDrafts((prev) => ({
      ...prev,
      [sub.id]: { ...current, ...patch },
    }));
  };

  const handleSubmitReview = async (sub: TaskSubmission) => {
    if (!capabilities.canReviewSubmissions) return;
    const draft = getDraftForSubmission(sub);
    if (
      (draft.rating === 'redo' || draft.rating === 'rejected') &&
      draft.feedback.trim().length === 0
    ) {
      setBannerMessage({
        type: 'error',
        text: mn.parentUI.reviews.feedbackRequiredHint,
      });
      return;
    }

    const rewardTemplate = draft.nonCashCode
      ? nonCashRewardOptions.find((r) => r.code === draft.nonCashCode)
      : undefined;

    setSubmittingId(sub.id);
    setBannerMessage(null);
    try {
      await adapter.reviewSubmission({
        actorId: activeMember.userId,
        submissionId: sub.id,
        rating: draft.rating,
        bonusMnt:
          draft.rating === 'redo' || draft.rating === 'rejected'
            ? 0
            : draft.bonusMnt,
        feedback: draft.feedback,
        sticker: draft.sticker,
        nonCashReward:
          rewardTemplate &&
          draft.rating !== 'redo' &&
          draft.rating !== 'rejected'
            ? {
                rewardTypeCode: rewardTemplate.code,
                title: rewardTemplate.label,
                description:
                  draft.nonCashNote.trim() || rewardTemplate.description,
              }
            : null,
        idempotencyKey: createAttemptKey(`review_${sub.id}`),
      });
      setBannerMessage({
        type: 'success',
        text: mn.parentUI.reviews.reviewSavedSuccess,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : mn.common.unknownError,
      });
    } finally {
      setSubmittingId(null);
    }
  };

  const startCorrectReview = (sub: TaskSubmission) => {
    setCorrectingSubId(sub.id);
    setCorrectDraft({
      rating: sub.rating ?? 'good',
      bonusMnt: sub.bonusMnt,
      feedback: sub.feedback,
      sticker: sub.sticker,
      reason: '',
    });
    setBannerMessage(null);
  };

  const handleSaveCorrection = async (sub: TaskSubmission) => {
    if (!capabilities.canCorrectReviews) return;
    setSubmittingId(sub.id);
    setBannerMessage(null);
    try {
      await adapter.correctReview({
        actorId: activeMember.userId,
        submissionId: sub.id,
        rating: correctDraft.rating,
        bonusMnt:
          correctDraft.rating === 'redo' || correctDraft.rating === 'rejected'
            ? 0
            : correctDraft.bonusMnt,
        feedback: correctDraft.feedback,
        sticker: correctDraft.sticker,
        reason: correctDraft.reason,
        idempotencyKey: createAttemptKey(`correct_${sub.id}`),
      });
      setCorrectingSubId(null);
      setBannerMessage({
        type: 'success',
        text: mn.parentUI.reviews.correctReviewSaved,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : mn.common.unknownError,
      });
    } finally {
      setSubmittingId(null);
    }
  };

  const handleCloseDay = async (
    childId: string,
    day: string,
    allowToday = false,
  ) => {
    if (!capabilities.canCloseDay) return;
    const key = `${childId}:${day}`;
    if (day === todayUB && !allowToday) {
      setClosingTodayConfirmKey(key);
      return;
    }
    setClosingActionKey(key);
    setBannerMessage(null);
    try {
      const closing = await adapter.closeDay({
        actorId: activeMember.userId,
        childId,
        day,
        allowToday,
        idempotencyKey: createAttemptKey(`close_${childId}_${day}`),
      });
      setClosingTodayConfirmKey(null);
      setBannerMessage({
        type: 'success',
        text: `${formatDateMN(day)} · ${mn.parentUI.reviews.dayClosing.closeButton}`,
      });
      if (closing.isRecord && closing.baseMnt > 0) {
        setRecordCelebrationSubtitle(
          mn.childUI.achievements.celebrationRecordSubtitle.replace(
            '{amount}',
            formatMoneyMNT(closing.amountMnt),
          ),
        );
      }
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : mn.common.unknownError,
      });
    } finally {
      setClosingActionKey(null);
    }
  };

  const handleTogglePausedDay = async (day: string, isPaused: boolean) => {
    if (!capabilities.canManagePausedDays) return;
    setClosingActionKey(`pause:${day}`);
    setBannerMessage(null);
    try {
      await adapter.togglePausedDay({
        actorId: activeMember.userId,
        day,
        isPaused,
        reason: pausedReasonInput.trim() || 'Амралтын өдөр',
        idempotencyKey: createAttemptKey(`pause_${day}`),
      });
      if (isPaused) {
        setPausedReasonInput('');
      }
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : mn.common.unknownError,
      });
    } finally {
      setClosingActionKey(null);
    }
  };

  const pendingList = snapshot.submissions
    .filter((s) => s.status === 'pending')
    .filter((s) => (childFilter === 'all' ? true : s.childId === childFilter))
    .sort((a, b) => {
      if (focusSubmissionId) {
        if (a.id === focusSubmissionId) return -1;
        if (b.id === focusSubmissionId) return 1;
      }
      return a.createdAt.localeCompare(b.createdAt);
    });

  const reviewedList = snapshot.submissions
    .filter(
      (s) =>
        s.status === 'approved' ||
        s.status === 'redo' ||
        s.status === 'rejected',
    )
    .filter((s) => (childFilter === 'all' ? true : s.childId === childFilter))
    .sort((a, b) =>
      (b.reviewedAt ?? b.createdAt).localeCompare(a.reviewedAt ?? a.createdAt),
    );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle>{mn.parentUI.reviews.title}</CardTitle>
              <CardDescription>{mn.parentUI.reviews.subtitle}</CardDescription>
            </div>
            <div className="font-mono tabular-nums text-xs font-semibold text-slate-600 dark:text-slate-400">
              {mn.glossary.pointRate}: {formatMoneyMNT(pointValueMnt)}
            </div>
          </div>
        </CardHeader>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label={mn.parentUI.reviews.title}
            className="flex flex-wrap items-center gap-2"
          >
            {(
              [
                {
                  id: 'queue' as const,
                  label: `${mn.parentUI.reviews.tabQueue} (${
                    snapshot.submissions.filter((s) => s.status === 'pending')
                      .length
                  })`,
                },
                {
                  id: 'reviewed' as const,
                  label: mn.parentUI.reviews.tabReviewed,
                },
                {
                  id: 'closing' as const,
                  label: mn.parentUI.reviews.tabClosing,
                },
              ] as const
            ).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={[
                    'min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    active
                      ? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                  ].join(' ')}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {tab !== 'closing' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setChildFilter('all')}
                className={[
                  'min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer',
                  childFilter === 'all'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300',
                ].join(' ')}
              >
                {mn.parentUI.reviews.childFilterAll}
              </button>
              {snapshot.children.map((child) => (
                <button
                  key={child.id}
                  type="button"
                  onClick={() => setChildFilter(child.id)}
                  className={[
                    'min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer',
                    childFilter === child.id
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300',
                  ].join(' ')}
                >
                  {child.avatarEmoji} {child.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </Card>

      {capabilities.isReadOnly && (
        <div
          role="status"
          className="rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
        >
          {mn.parentUI.roles.viewerReadOnlyBanner}
        </div>
      )}

      {bannerMessage && (
        <div
          role="status"
          className={[
            'rounded-2xl border px-4 py-3 text-sm font-medium',
            bannerMessage.type === 'success'
              ? 'border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200'
              : 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200',
          ].join(' ')}
        >
          {bannerMessage.text}
        </div>
      )}

      {previewPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="relative max-w-2xl w-full rounded-2xl bg-white dark:bg-slate-900 p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewPhoto(null)}
              aria-label={mn.common.close}
              className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900/80 text-white hover:bg-slate-900 cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            <img
              src={previewPhoto}
              alt={mn.parentUI.reviews.photosLabel}
              className="max-h-[75vh] w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}

      {tab === 'queue' && (
        <div className="space-y-4">
          {pendingList.length === 0 ? (
            <Card>
              <div className="py-6 text-center space-y-2">
                <CheckCircle2
                  className="mx-auto h-10 w-10 text-teal-600 dark:text-teal-400"
                  aria-hidden="true"
                />
                <div className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  {mn.parentUI.reviews.queueEmptyTitle}
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {mn.parentUI.reviews.queueEmptyDesc}
                </p>
              </div>
            </Card>
          ) : (
            pendingList.map((sub) => {
              const child = snapshot.children.find((c) => c.id === sub.childId);
              const task = snapshot.tasks.find((t) => t.id === sub.taskId);
              const taskPoints = task?.points ?? 2;
              const draft = getDraftForSubmission(sub);
              const previewEval = calculateTaskSubmissionEvaluation(
                draft.rating,
                pointValueMnt,
                taskPoints,
                draft.rating === 'redo' || draft.rating === 'rejected'
                  ? 0
                  : draft.bonusMnt,
              );
              const isApprovedRating =
                draft.rating === 'excellent' ||
                draft.rating === 'good' ||
                draft.rating === 'average';

              return (
                <Card key={sub.id}>
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-lg font-display font-bold text-slate-900 dark:text-slate-100">
                        <span aria-hidden="true">{child?.avatarEmoji ?? '👤'}</span>
                        <span>{child?.name ?? ''}</span>
                        <span className="text-slate-400" aria-hidden="true">
                          ·
                        </span>
                        <span>{sub.taskTitleSnapshot}</span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        {formatDateMN(sub.taskDate)} ·{' '}
                        {formatDateTimeMN(sub.createdAt)} ·{' '}
                        <span className="font-mono tabular-nums font-semibold">
                          {taskPoints} {mn.parentUI.tasks.pointsUnit} (
                          {formatMoneyMNT(taskPoints * pointValueMnt)})
                        </span>
                      </div>
                    </div>
                    <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                      {mn.submissionStates.pending}
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                      {mn.parentUI.reviews.photosLabel}
                    </div>
                    {sub.photoUrls.length === 0 ? (
                      <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 px-3.5 py-2 text-xs text-slate-600 dark:text-slate-400">
                        <ImageIcon className="h-4 w-4" aria-hidden="true" />
                        <span>{mn.parentUI.reviews.noPhotosLabel}</span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-2.5 max-w-md">
                        {sub.photoUrls.map((url, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setPreviewPhoto(url)}
                            className="aspect-square overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer hover:opacity-90"
                          >
                            <img
                              src={url}
                              alt={`${sub.taskTitleSnapshot} ${idx + 1}`}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {capabilities.canReviewSubmissions && (
                    <div className="mt-5 border-t border-slate-200 dark:border-slate-800 pt-5 space-y-5">
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {mn.parentUI.reviews.ratingLabel}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          {RATING_OPTIONS.map((opt) => {
                            const selected = draft.rating === opt.value;
                            const isNegative =
                              opt.value === 'redo' || opt.value === 'rejected';
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                aria-pressed={selected}
                                onClick={() =>
                                  updateDraft(sub, { rating: opt.value })
                                }
                                className={[
                                  'min-h-[52px] rounded-xl border p-2.5 text-left transition-colors cursor-pointer',
                                  selected
                                    ? isNegative
                                      ? 'border-red-600 bg-red-50 text-red-900 dark:border-red-400 dark:bg-red-950/40 dark:text-red-200'
                                      : 'border-teal-600 bg-teal-50 text-teal-950 dark:border-teal-400 dark:bg-teal-950/40 dark:text-teal-100'
                                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
                                ].join(' ')}
                              >
                                <div className="text-xs font-bold">
                                  {opt.label}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {opt.desc}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
                        <div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {mn.parentUI.reviews.previewAmountLabel}
                          </div>
                          <div className="mt-0.5 font-mono tabular-nums text-xl font-bold text-teal-700 dark:text-teal-300">
                            {formatMoneyMNT(previewEval.totalMnt)}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {previewEval.awardedPoints}{' '}
                            {mn.parentUI.tasks.pointsUnit} ·{' '}
                            {formatMoneyMNT(previewEval.awardedMnt)} +{' '}
                            {formatMoneyMNT(previewEval.bonusMnt)}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {mn.parentUI.reviews.previewStarsLabel}
                          </div>
                          <div className="mt-0.5 font-mono tabular-nums text-xl font-bold text-amber-600 dark:text-amber-300 inline-flex items-center gap-1.5">
                            <Star
                              className="h-5 w-5 fill-current"
                              aria-hidden="true"
                            />
                            +{previewEval.stars} {mn.childUI.home.starsUnit}
                          </div>
                        </div>
                      </div>

                      {isApprovedRating && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <label
                              htmlFor={`bonus-${sub.id}`}
                              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                            >
                              {mn.parentUI.reviews.bonusLabel}
                            </label>
                            <input
                              id={`bonus-${sub.id}`}
                              type="number"
                              min={0}
                              max={2000}
                              step={100}
                              value={draft.bonusMnt}
                              onChange={(e) => {
                                const raw = Number(e.target.value);
                                const clamped = Number.isFinite(raw)
                                  ? Math.max(0, Math.min(2000, Math.round(raw)))
                                  : 0;
                                updateDraft(sub, { bonusMnt: clamped });
                              }}
                              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono tabular-nums text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            />
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {mn.parentUI.reviews.bonusHint}
                            </p>
                          </div>

                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                              {mn.parentUI.reviews.stickerLabel}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft(sub, { sticker: null })
                                }
                                className={[
                                  'min-h-[40px] rounded-xl border px-2.5 text-xs font-medium cursor-pointer',
                                  draft.sticker === null
                                    ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950/40 dark:text-teal-200'
                                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                                ].join(' ')}
                              >
                                {mn.parentUI.reviews.stickerNone}
                              </button>
                              {STICKERS.map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() =>
                                    updateDraft(sub, { sticker: st })
                                  }
                                  className={[
                                    'min-h-[40px] min-w-[40px] rounded-xl border text-lg cursor-pointer',
                                    draft.sticker === st
                                      ? 'border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/40'
                                      : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900',
                                  ].join(' ')}
                                >
                                  {st}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {isApprovedRating && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <label
                              htmlFor={`ncr-${sub.id}`}
                              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                            >
                              <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{mn.parentUI.reviews.nonCashLabel}</span>
                            </label>
                            <select
                              id={`ncr-${sub.id}`}
                              value={draft.nonCashCode}
                              onChange={(e) =>
                                updateDraft(sub, { nonCashCode: e.target.value })
                              }
                              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            >
                              <option value="">
                                {mn.parentUI.reviews.nonCashNone}
                              </option>
                              {nonCashRewardOptions.map((item) => (
                                <option key={item.code} value={item.code}>
                                  {item.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {draft.nonCashCode && (
                            <div className="space-y-1.5">
                              <label
                                htmlFor={`ncr-note-${sub.id}`}
                                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                              >
                                {mn.parentUI.reviews.nonCashCustomNoteLabel}
                              </label>
                              <input
                                id={`ncr-note-${sub.id}`}
                                type="text"
                                value={draft.nonCashNote}
                                onChange={(e) =>
                                  updateDraft(sub, {
                                    nonCashNote: e.target.value,
                                  })
                                }
                                placeholder={
                                  nonCashRewardOptions.find(
                                    (r) => r.code === draft.nonCashCode,
                                  )?.description ?? ''
                                }
                                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <label
                          htmlFor={`feedback-${sub.id}`}
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          {mn.parentUI.reviews.feedbackLabel}
                        </label>
                        <textarea
                          id={`feedback-${sub.id}`}
                          rows={2}
                          value={draft.feedback}
                          onChange={(e) =>
                            updateDraft(sub, { feedback: e.target.value })
                          }
                          placeholder={mn.parentUI.reviews.feedbackPlaceholder}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                        {!isApprovedRating && (
                          <p className="text-xs font-medium text-red-700 dark:text-red-300">
                            {mn.parentUI.reviews.feedbackRequiredHint}
                          </p>
                        )}
                      </div>

                      <div className="flex justify-end">
                        <Button
                          variant="primary"
                          size="md"
                          disabled={submittingId === sub.id}
                          onClick={() => void handleSubmitReview(sub)}
                        >
                          <CheckCircle2
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                          <span>{mn.parentUI.reviews.submitReviewButton}</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              );
            })
          )}
        </div>
      )}

      {tab === 'reviewed' && (
        <div className="space-y-4">
          {reviewedList.length === 0 ? (
            <Card>
              <div className="py-6 text-center space-y-2">
                <Award
                  className="mx-auto h-10 w-10 text-slate-400"
                  aria-hidden="true"
                />
                <div className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  {mn.parentUI.reviews.reviewedEmptyTitle}
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {mn.parentUI.reviews.reviewedEmptyDesc}
                </p>
              </div>
            </Card>
          ) : (
            reviewedList.map((sub) => {
              const child = snapshot.children.find((c) => c.id === sub.childId);
              const isDayClosed = snapshot.dayClosings.some(
                (c) => c.childId === sub.childId && c.day === sub.taskDate,
              );
              const isCorrecting = correctingSubId === sub.id;

              return (
                <Card key={sub.id}>
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-base font-display font-bold text-slate-900 dark:text-slate-100">
                        <span aria-hidden="true">{child?.avatarEmoji ?? '👤'}</span>
                        <span>{child?.name ?? ''}</span>
                        <span className="text-slate-400" aria-hidden="true">
                          ·
                        </span>
                        <span>{sub.taskTitleSnapshot}</span>
                        {sub.sticker && (
                          <span aria-hidden="true">{sub.sticker}</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        {formatDateMN(sub.taskDate)} · {getRatingLabel(sub.rating)}
                        {' · '}
                        <span className="font-mono tabular-nums font-semibold">
                          {formatMoneyMNT(sub.awardedMnt + sub.bonusMnt)} · +
                          {sub.stars} {mn.childUI.home.starsUnit}
                        </span>
                      </div>
                      {sub.feedback && (
                        <p className="text-sm text-slate-700 dark:text-slate-300 pt-1">
                          “{sub.feedback}”
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 flex items-center gap-2">
                      {isDayClosed ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{mn.childUI.submissions.closedDayCannotResubmit}</span>
                        </span>
                      ) : (
                        capabilities.canCorrectReviews &&
                        !isCorrecting && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => startCorrectReview(sub)}
                          >
                            <Edit3 className="h-4 w-4" aria-hidden="true" />
                            <span>{mn.parentUI.reviews.correctReviewButton}</span>
                          </Button>
                        )
                      )}
                    </div>
                  </div>

                  {isCorrecting && (
                    <div className="mt-4 border-t border-slate-200 dark:border-slate-800 pt-4 space-y-4">
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {mn.parentUI.reviews.correctReviewTitle}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {RATING_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              setCorrectDraft((prev) => ({
                                ...prev,
                                rating: opt.value,
                              }))
                            }
                            className={[
                              'min-h-[44px] rounded-xl border px-3 py-2 text-xs font-bold text-left cursor-pointer',
                              correctDraft.rating === opt.value
                                ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950/40 dark:text-teal-100'
                                : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                            ].join(' ')}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label
                            htmlFor={`correct-bonus-${sub.id}`}
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                          >
                            {mn.parentUI.reviews.bonusLabel}
                          </label>
                          <input
                            id={`correct-bonus-${sub.id}`}
                            type="number"
                            min={0}
                            max={2000}
                            step={100}
                            value={correctDraft.bonusMnt}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              setCorrectDraft((prev) => ({
                                ...prev,
                                bonusMnt: Number.isFinite(raw)
                                  ? Math.max(0, Math.min(2000, Math.round(raw)))
                                  : 0,
                              }));
                            }}
                            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 font-mono tabular-nums text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </div>
                        <div className="space-y-1">
                          <label
                            htmlFor={`correct-reason-${sub.id}`}
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                          >
                            {mn.parentUI.reviews.correctReviewReasonLabel}
                          </label>
                          <input
                            id={`correct-reason-${sub.id}`}
                            type="text"
                            value={correctDraft.reason}
                            onChange={(e) =>
                              setCorrectDraft((prev) => ({
                                ...prev,
                                reason: e.target.value,
                              }))
                            }
                            placeholder={
                              mn.parentUI.reviews.correctReviewReasonPlaceholder
                            }
                            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`correct-feedback-${sub.id}`}
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          {mn.parentUI.reviews.feedbackLabel}
                        </label>
                        <input
                          id={`correct-feedback-${sub.id}`}
                          type="text"
                          value={correctDraft.feedback}
                          onChange={(e) =>
                            setCorrectDraft((prev) => ({
                              ...prev,
                              feedback: e.target.value,
                            }))
                          }
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>

                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCorrectingSubId(null)}
                        >
                          {mn.common.cancel}
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={submittingId === sub.id}
                          onClick={() => void handleSaveCorrection(sub)}
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          <span>{mn.common.save}</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              );
            })
          )}
        </div>
      )}

      {tab === 'closing' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CalendarOff
                  className="h-5 w-5 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
                <CardTitle>
                  {mn.parentUI.reviews.dayClosing.pausedDaysTitle}
                </CardTitle>
              </div>
              <CardDescription>
                {mn.parentUI.reviews.dayClosing.pausedDaysHint}
              </CardDescription>
            </CardHeader>

            {snapshot.family.pausedDays.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {snapshot.family.pausedDays.map((day) => (
                  <div
                    key={day}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-1.5 text-xs font-medium"
                  >
                    <span className="font-mono tabular-nums">
                      {formatDateMN(day)}
                    </span>
                    {capabilities.canManagePausedDays && (
                      <button
                        type="button"
                        onClick={() => void handleTogglePausedDay(day, false)}
                        className="text-red-600 hover:underline dark:text-red-400 cursor-pointer"
                      >
                        {mn.parentUI.reviews.dayClosing.removePausedButton}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {capabilities.canManagePausedDays && (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-[180px_1fr_auto] gap-2.5 items-end">
                <div className="space-y-1">
                  <label
                    htmlFor="paused-day-date"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {mn.parentUI.reviews.dayClosing.markPausedLabel}
                  </label>
                  <input
                    id="paused-day-date"
                    type="date"
                    value={pausedDateInput}
                    onChange={(e) => setPausedDateInput(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <input
                  type="text"
                  aria-label={mn.parentUI.reviews.dayClosing.pauseReasonPlaceholder}
                  value={pausedReasonInput}
                  onChange={(e) => setPausedReasonInput(e.target.value)}
                  placeholder={
                    mn.parentUI.reviews.dayClosing.pauseReasonPlaceholder
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <Button
                  variant="outline"
                  size="md"
                  disabled={!pausedDateInput || closingActionKey !== null}
                  onClick={() =>
                    void handleTogglePausedDay(pausedDateInput, true)
                  }
                >
                  {mn.parentUI.reviews.dayClosing.addPausedButton}
                </Button>
              </div>
            )}
          </Card>

          {snapshot.children.map((child) => {
            const unclosedPast = getUnclosedPastDaysForChild(
              child,
              snapshot.dayClosings,
              snapshot.family.pausedDays,
              todayUB,
            );
            const isTodayClosed = snapshot.dayClosings.some(
              (c) => c.childId === child.id && c.day === todayUB,
            );
            const isTodayPaused = snapshot.family.pausedDays.includes(todayUB);
            const candidateDays = [
              ...unclosedPast,
              ...(!isTodayClosed && !isTodayPaused ? [todayUB] : []),
            ];
            const recentClosings = snapshot.dayClosings
              .filter((c) => c.childId === child.id)
              .sort((a, b) => b.day.localeCompare(a.day))
              .slice(0, 5);

            return (
              <Card key={child.id}>
                <CardHeader>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="text-2xl" aria-hidden="true">
                        {child.avatarEmoji}
                      </span>
                      <div>
                        <CardTitle>{child.name}</CardTitle>
                        <CardDescription>
                          {mn.parentUI.home.bestRecordLabel}:{' '}
                          <span className="font-mono tabular-nums font-semibold">
                            {formatMoneyMNT(child.bestDailyMnt)}
                          </span>
                        </CardDescription>
                      </div>
                    </div>
                  </div>
                </CardHeader>

                <div className="mt-4 space-y-3">
                  {unclosedPast.length === 0 && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-4 py-3 text-sm text-slate-600 dark:text-slate-400">
                      {mn.parentUI.reviews.dayClosing.allClosedNote}
                    </div>
                  )}

                  {candidateDays.map((day, idx) => {
                    const daySubs = snapshot.submissions.filter(
                      (s) => s.childId === child.id && s.taskDate === day,
                    );
                    const pendingCount = daySubs.filter(
                      (s) => s.status === 'pending',
                    ).length;
                    const baseMnt = calculateDailyBaseEarnings(
                      daySubs.map((s) => ({
                        status:
                          s.status === 'approved' ||
                          s.status === 'pending' ||
                          s.status === 'redo' ||
                          s.status === 'rejected'
                            ? s.status
                            : 'pending',
                        awardedMnt: s.awardedMnt,
                        bonusMnt: s.bonusMnt,
                      })),
                    );
                    const preview = calculateDailyClosing({
                      baseMnt,
                      previousBestMnt: child.bestDailyMnt,
                      allowedMultiplier: snapshot.family.recordMultiplier,
                    });
                    const blockedByOrder = idx > 0;
                    const confirmKey = `${child.id}:${day}`;
                    const isToday = day === todayUB;

                    return (
                      <div
                        key={day}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                            {formatDateMN(day)}
                            {isToday && (
                              <span className="ml-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                                ({mn.parentUI.reviews.dayClosing.todayLabel})
                              </span>
                            )}
                          </div>
                          {preview.isRecord && !preview.isFirstRecord && (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-300">
                              <Sparkles
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>
                                {mn.parentUI.reviews.dayClosing.recordBadge} ×
                                {preview.multiplier}
                              </span>
                            </span>
                          )}
                          {preview.isFirstRecord && (
                            <span className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                              {mn.parentUI.reviews.dayClosing.firstRecordBadge}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div>
                            <div className="text-slate-500 dark:text-slate-400">
                              {mn.parentUI.reviews.dayClosing.previewBaseLabel}
                            </div>
                            <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                              {formatMoneyMNT(preview.baseMnt)}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500 dark:text-slate-400">
                              {mn.parentUI.reviews.dayClosing.previewBestLabel}
                            </div>
                            <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                              {formatMoneyMNT(preview.previousBestMnt)}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500 dark:text-slate-400">
                              {
                                mn.parentUI.reviews.dayClosing
                                  .previewMultiplierLabel
                              }
                            </div>
                            <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                              ×{preview.multiplier}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500 dark:text-slate-400">
                              {mn.parentUI.reviews.dayClosing.previewFinalLabel}
                            </div>
                            <div className="font-mono tabular-nums font-bold text-teal-700 dark:text-teal-300">
                              {formatMoneyMNT(preview.amountMnt)}
                            </div>
                          </div>
                        </div>

                        {preview.baseMnt === 0 && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {mn.parentUI.reviews.dayClosing.zeroDayNote}
                          </p>
                        )}

                        {pendingCount > 0 && (
                          <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                            <AlertTriangle
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              {
                                mn.parentUI.reviews.dayClosing
                                  .pendingBlockerPrefix
                              }{' '}
                              {pendingCount}.{' '}
                              {mn.parentUI.reviews.dayClosing.pendingBlockerHelp}
                            </span>
                          </div>
                        )}

                        {blockedByOrder && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {mn.parentUI.reviews.dayClosing.previousDayBlocker}
                          </p>
                        )}

                        {capabilities.canCloseDay &&
                          closingTodayConfirmKey === confirmKey && (
                            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2.5 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                              <p className="font-medium">
                                {
                                  mn.parentUI.reviews.dayClosing
                                    .todayConfirmWarning
                                }
                              </p>
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  variant="warm"
                                  size="sm"
                                  disabled={closingActionKey === confirmKey}
                                  onClick={() =>
                                    void handleCloseDay(child.id, day, true)
                                  }
                                >
                                  {
                                    mn.parentUI.reviews.dayClosing
                                      .todayConfirmButton
                                  }
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    setClosingTodayConfirmKey(null)
                                  }
                                >
                                  {mn.common.cancel}
                                </Button>
                              </div>
                            </div>
                          )}

                        {capabilities.canCloseDay &&
                          closingTodayConfirmKey !== confirmKey && (
                            <div className="flex justify-end">
                              <Button
                                variant={isToday ? 'outline' : 'primary'}
                                size="sm"
                                disabled={
                                  pendingCount > 0 ||
                                  blockedByOrder ||
                                  closingActionKey === confirmKey
                                }
                                onClick={() =>
                                  void handleCloseDay(child.id, day, false)
                                }
                              >
                                {isToday
                                  ? mn.parentUI.reviews.dayClosing
                                      .closeTodayButton
                                  : mn.parentUI.reviews.dayClosing.closeButton}
                              </Button>
                            </div>
                          )}
                      </div>
                    );
                  })}

                  {recentClosings.length > 0 && (
                    <div className="pt-2 space-y-2">
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {mn.parentUI.reviews.dayClosing.recentClosingsTitle}
                      </div>
                      <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                        {recentClosings.map((c) => (
                          <div
                            key={c.id}
                            className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                          >
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {formatDateMN(c.day)}
                            </span>
                            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                              {formatMoneyMNT(c.baseMnt)} ×{c.multiplier} ={' '}
                              <strong>{formatMoneyMNT(c.amountMnt)}</strong>
                              {c.isRecord ? ` · ${mn.glossary.record}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ConfettiCelebration
        open={Boolean(recordCelebrationSubtitle)}
        kind="record_break"
        subtitle={recordCelebrationSubtitle ?? undefined}
        onClose={() => setRecordCelebrationSubtitle(null)}
      />
    </div>
  );
}
