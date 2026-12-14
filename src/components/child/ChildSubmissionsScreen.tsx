import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  RotateCcw,
  Send,
  Star,
  Trash2,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  countTodaySubmissionsForLimit,
  getDateKeyUB,
} from '@/src/domain';
import { formatDateMN, formatMoneyMNT, formatTimeMN } from '@/src/utils/format';
import {
  loadOfflineDraftsAsync,
  removeOfflineDraftAsync,
  type OfflineSubmissionDraft,
} from '@/src/utils/offlineDrafts';
import { useData } from '@/src/context/DataContext';
import type { SubmissionStatus } from '@/src/types/domain';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';

interface ChildSubmissionsScreenProps {
  activeChildId: string;
  onResubmit: (taskId: string, submissionId: string) => void;
}

type HistoryFilter = 'all' | SubmissionStatus;

export function ChildSubmissionsScreen({
  activeChildId,
  onResubmit,
}: ChildSubmissionsScreenProps) {
  const { adapter, snapshot } = useData();
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [drafts, setDrafts] = useState<OfflineSubmissionDraft[]>([]);
  const [sendingDraftId, setSendingDraftId] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    let mounted = true;
    void loadOfflineDraftsAsync(activeChildId).then((items) => {
      if (mounted) {
        setDrafts(items);
      }
    });
    return () => {
      mounted = false;
    };
  }, [activeChildId]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (!snapshot) {
    return (
      <Card tone="warm">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.common.loading}
        </p>
      </Card>
    );
  }

  const child =
    snapshot.children.find((c) => c.id === activeChildId) ??
    snapshot.children[0];
  if (!child) return null;

  const todayUB = getDateKeyUB(new Date());
  const isTodayClosed = snapshot.dayClosings.some(
    (c) => c.childId === child.id && c.day === todayUB,
  );

  const childSubmissions = snapshot.submissions.filter(
    (s) => s.childId === child.id,
  );
  const resubmittedPreviousIds = new Set(
    childSubmissions
      .map((s) => s.previousSubmissionId)
      .filter((id): id is string => Boolean(id)),
  );

  const filteredSubmissions = childSubmissions.filter((s) =>
    filter === 'all' ? true : s.status === filter,
  );
  const showDrafts = filter === 'all' || filter === 'unsent';

  const handleSendDraft = async (draft: OfflineSubmissionDraft) => {
    setSendingDraftId(draft.id);
    setDraftError(null);
    try {
      await adapter.submitTask({
        childId: draft.childId,
        taskId: draft.taskId,
        taskDate: todayUB,
        photoUrls: draft.photoUrls,
        previousSubmissionId: draft.previousSubmissionId,
        idempotencyKey: `offline_${draft.id}`,
      });
      await removeOfflineDraftAsync(draft.id);
      setDrafts(await loadOfflineDraftsAsync(child.id));
    } catch (err) {
      setDraftError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setSendingDraftId(null);
    }
  };

  const handleDeleteDraft = async (draftId: string) => {
    await removeOfflineDraftAsync(draftId);
    setDrafts(await loadOfflineDraftsAsync(child.id));
  };

  const filters: { id: HistoryFilter; label: string }[] = [
    { id: 'all', label: mn.childUI.submissions.filterAll },
    { id: 'pending', label: mn.submissionStates.pending },
    { id: 'approved', label: mn.submissionStates.approved },
    { id: 'redo', label: mn.submissionStates.redo },
    { id: 'rejected', label: mn.submissionStates.rejected },
    { id: 'unsent', label: mn.submissionStates.unsent },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
          {mn.childUI.submissions.title}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
          {mn.childUI.submissions.subtitle}
        </p>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto">
        {filters.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={[
                'min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer',
                active
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-amber-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
              ].join(' ')}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {draftError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          {draftError}
        </div>
      ) : null}

      {showDrafts && drafts.length > 0 ? (
        <div className="space-y-3">
          {drafts.map((draft) => (
            <Card key={draft.id} tone="subtle" className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    {draft.taskTitleSnapshot}
                  </h2>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{mn.submissionStates.unsent}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateMN(draft.taskDate)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {draft.photoUrls.length}{' '}
                      {mn.childUI.submissions.photoCountSuffix}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="warm"
                    size="sm"
                    disabled={!isOnline || sendingDraftId === draft.id}
                    onClick={() => void handleSendDraft(draft)}
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{mn.childUI.submissions.sendDraftButton}</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDeleteDraft(draft.id)}
                    aria-label={mn.childUI.submissions.deleteDraftButton}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : null}

      {filteredSubmissions.length === 0 && (!showDrafts || drafts.length === 0) ? (
        <Card>
          <CardHeader>
            <CardTitle>{mn.childUI.submissions.emptyTitle}</CardTitle>
            <CardDescription>{mn.childUI.submissions.emptyDesc}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-3.5">
          {filteredSubmissions.map((sub) => {
            const task = snapshot.tasks.find((t) => t.id === sub.taskId);
            const usedToday = countTodaySubmissionsForLimit(
              snapshot.submissions,
              child.id,
              sub.taskId,
              todayUB,
            );
            const canResubmit =
              sub.status === 'redo' &&
              !isTodayClosed &&
              !resubmittedPreviousIds.has(sub.id) &&
              Boolean(task?.isActive) &&
              usedToday < (task?.maxPerDay ?? 1);

            return (
              <Card key={sub.id} tone="default" className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div className="space-y-1">
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                      {sub.taskTitleSnapshot}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span>{formatDateMN(sub.taskDate)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatTimeMN(sub.createdAt)}
                      </span>
                      {sub.photoUrls.length > 0 ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {sub.photoUrls.length}{' '}
                            {mn.childUI.submissions.photoCountSuffix}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0">
                    {sub.status === 'approved' ? (
                      <>
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {mn.submissionStates.approved}
                        </span>
                      </>
                    ) : sub.status === 'pending' ? (
                      <>
                        <Clock
                          className="h-4 w-4 text-amber-600 dark:text-amber-400"
                          aria-hidden="true"
                        />
                        <span className="text-amber-700 dark:text-amber-300">
                          {mn.submissionStates.pending}
                        </span>
                      </>
                    ) : sub.status === 'redo' ? (
                      <>
                        <RotateCcw
                          className="h-4 w-4 text-amber-700 dark:text-amber-300"
                          aria-hidden="true"
                        />
                        <span className="text-amber-800 dark:text-amber-300">
                          {mn.submissionStates.redo}
                        </span>
                      </>
                    ) : (
                      <>
                        <XCircle
                          className="h-4 w-4 text-red-600 dark:text-red-400"
                          aria-hidden="true"
                        />
                        <span className="text-red-700 dark:text-red-400">
                          {mn.submissionStates.rejected}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {sub.status === 'approved' && sub.rating ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm font-mono tabular-nums text-slate-800 dark:text-slate-200 pt-1">
                    <span className="font-sans font-semibold">
                      {mn.ratings[sub.rating]}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span>
                      {sub.awardedPoints} {mn.childUI.submissions.pointsLabel} ·{' '}
                      {formatMoneyMNT(sub.awardedMnt)}
                    </span>
                    {sub.bonusMnt > 0 ? (
                      <>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="text-teal-700 dark:text-teal-400">
                          {mn.childUI.submissions.bonusLabel}: +
                          {formatMoneyMNT(sub.bonusMnt)}
                        </span>
                      </>
                    ) : null}
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                      <Star
                        className="h-3.5 w-3.5 fill-current"
                        aria-hidden="true"
                      />
                      +{sub.stars}
                    </span>
                  </div>
                ) : null}

                {sub.photoUrls.length > 0 ? (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
                    {sub.photoUrls.map((src, idx) => (
                      <div
                        key={`${sub.id}-photo-${idx}`}
                        className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 aspect-square bg-slate-100 dark:bg-slate-800"
                      >
                        <img
                          src={src}
                          alt={`${sub.taskTitleSnapshot} ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                ) : null}

                {sub.feedback || sub.sticker ? (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300 space-y-1">
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {mn.childUI.submissions.feedbackLabel}
                    </div>
                    <p>
                      {sub.sticker ? `${sub.sticker} ` : ''}
                      {sub.feedback}
                    </p>
                  </div>
                ) : null}

                {sub.status === 'redo' ? (
                  <div className="pt-1 flex items-center justify-between gap-2">
                    {canResubmit ? (
                      <Button
                        variant="warm"
                        size="sm"
                        onClick={() => onResubmit(sub.taskId, sub.id)}
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        <span>{mn.childUI.submissions.resubmitButton}</span>
                      </Button>
                    ) : isTodayClosed ? (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {mn.childUI.submissions.closedDayCannotResubmit}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
