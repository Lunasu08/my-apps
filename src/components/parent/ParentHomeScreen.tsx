import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Coins,
  TrendingUp,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  addDaysToDateKey,
  calculateDailyBaseEarnings,
  calculateWalletSummary,
  getDateKeyUB,
  isTaskScheduledForDate,
} from '@/src/domain';
import { getLevelTitle } from '@/src/data/seedCatalog';
import { useData } from '@/src/context/DataContext';
import {
  formatDateMN,
  formatDateTimeMN,
  formatMoneyMNT,
} from '@/src/utils/format';
import type { AuthenticatedParentMember } from '@/src/components/parent/ParentPinLockScreen';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';

interface ParentHomeScreenProps {
  activeMember: AuthenticatedParentMember;
  onOpenReviews: (tab?: 'queue' | 'closing', submissionId?: string) => void;
  onOpenTasks: () => void;
}

export function getUnclosedPastDaysForChild(
  child: {
    id: string;
    activeFrom: string;
    lastClosedDate: string | null;
  },
  dayClosings: readonly { childId: string; day: string }[],
  pausedDays: readonly string[],
  todayUB: string,
): string[] {
  const startDay = child.lastClosedDate
    ? addDaysToDateKey(child.lastClosedDate, 1)
    : child.activeFrom;
  const closedSet = new Set(
    dayClosings.filter((c) => c.childId === child.id).map((c) => c.day),
  );
  const pausedSet = new Set(pausedDays);
  const unclosed: string[] = [];

  let cursor = startDay;
  let guard = 0;
  while (cursor < todayUB && guard < 120) {
    if (!pausedSet.has(cursor) && !closedSet.has(cursor)) {
      unclosed.push(cursor);
    }
    cursor = addDaysToDateKey(cursor, 1);
    guard += 1;
  }
  return unclosed;
}

export function ParentHomeScreen({
  activeMember,
  onOpenReviews,
  onOpenTasks,
}: ParentHomeScreenProps) {
  const { snapshot } = useData();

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
  const pendingSubmissions = [...snapshot.submissions]
    .filter((s) => s.status === 'pending')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const unclosedByChild = snapshot.children
    .map((child) => ({
      child,
      days: getUnclosedPastDaysForChild(
        child,
        snapshot.dayClosings,
        snapshot.family.pausedDays,
        todayUB,
      ),
    }))
    .filter((entry) => entry.days.length > 0);

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {formatDateMN(new Date())} · {snapshot.family.name}
            </div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              {mn.parentUI.home.title}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {mn.parentUI.home.subtitle}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 shrink-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {mn.parentUI.home.pointRateLabel}
            </div>
            <div className="mt-0.5 font-mono tabular-nums text-xl font-bold text-teal-700 dark:text-teal-300">
              {formatMoneyMNT(snapshot.family.pointValueMnt)}
            </div>
          </div>
        </div>
      </Card>

      {activeMember.role === 'viewer' && (
        <div
          role="status"
          className="rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
        >
          {mn.parentUI.roles.viewerReadOnlyBanner}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClipboardCheck
                  className="h-5 w-5 text-teal-700 dark:text-teal-400"
                  aria-hidden="true"
                />
                <CardTitle>{mn.parentUI.home.pendingQueueTitle}</CardTitle>
              </div>
              <span className="font-mono tabular-nums text-sm font-bold text-amber-700 dark:text-amber-300">
                {pendingSubmissions.length}
              </span>
            </div>
          </CardHeader>

          <div className="mt-4 space-y-3">
            {pendingSubmissions.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 text-sm text-slate-600 dark:text-slate-400 flex items-center gap-2.5">
                <CheckCircle2
                  className="h-5 w-5 text-teal-600 dark:text-teal-400 shrink-0"
                  aria-hidden="true"
                />
                <span>{mn.parentUI.home.pendingQueueEmpty}</span>
              </div>
            ) : (
              pendingSubmissions.map((sub) => {
                const child = snapshot.children.find((c) => c.id === sub.childId);
                return (
                  <div
                    key={sub.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                        <span aria-hidden="true">{child?.avatarEmoji ?? '👤'}</span>
                        <span className="truncate">{sub.taskTitleSnapshot}</span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        {child?.name ?? ''} · {formatDateTimeMN(sub.createdAt)} ·{' '}
                        {sub.photoUrls.length}{' '}
                        {mn.childUI.submissions.photoCountSuffix}
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => onOpenReviews('queue', sub.id)}
                    >
                      <span>{mn.parentUI.home.reviewAction}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                );
              })
            )}

            <div className="pt-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenReviews('queue')}
              >
                <span>{mn.parentUI.home.pendingOpenAll}</span>
              </Button>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock
                  className="h-5 w-5 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
                <CardTitle>{mn.parentUI.home.unclosedDaysTitle}</CardTitle>
              </div>
              <span className="font-mono tabular-nums text-sm font-bold text-slate-700 dark:text-slate-300">
                {unclosedByChild.reduce((sum, item) => sum + item.days.length, 0)}
              </span>
            </div>
          </CardHeader>

          <div className="mt-4 space-y-3">
            {unclosedByChild.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 text-sm text-slate-600 dark:text-slate-400 flex items-center gap-2.5">
                <CheckCircle2
                  className="h-5 w-5 text-teal-600 dark:text-teal-400 shrink-0"
                  aria-hidden="true"
                />
                <span>{mn.parentUI.home.unclosedDaysEmpty}</span>
              </div>
            ) : (
              unclosedByChild.map(({ child, days }) => (
                <div
                  key={child.id}
                  className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                      <AlertTriangle
                        className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {child.avatarEmoji} {child.name}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                      {days.length} {mn.parentUI.home.unclosedDayLabel} ({days[0]})
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onOpenReviews('closing')}
                  >
                    <span>{mn.parentUI.home.unclosedDaysAction}</span>
                  </Button>
                </div>
              ))
            )}

            <div className="pt-1 flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenReviews('closing')}
              >
                <span>{mn.parentUI.home.unclosedDaysAction}</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={onOpenTasks}>
                <span>{mn.nav.parent.tasks}</span>
              </Button>
            </div>
          </div>
        </Card>
      </div>

      <section aria-labelledby="children-progress-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="children-progress-heading"
            className="font-display text-lg font-bold text-slate-900 dark:text-slate-100"
          >
            {mn.parentUI.home.childrenProgressTitle}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {snapshot.children.map((child) => {
            const childAssignments = snapshot.taskAssignments.filter(
              (a) => a.childId === child.id,
            );
            const scheduledTasks = snapshot.tasks.filter((task) => {
              const assignment = childAssignments.find(
                (a) => a.taskId === task.id,
              );
              return isTaskScheduledForDate(task, assignment, todayUB);
            });
            const todaySubs = snapshot.submissions.filter(
              (s) => s.childId === child.id && s.taskDate === todayUB,
            );
            const approvedCount = todaySubs.filter(
              (s) => s.status === 'approved',
            ).length;
            const pendingCount = todaySubs.filter(
              (s) => s.status === 'pending',
            ).length;

            const todayBaseMnt = calculateDailyBaseEarnings(
              todaySubs.map((s) => ({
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

            const wallet = calculateWalletSummary(
              snapshot.walletTx.filter((t) => t.childId === child.id),
              snapshot.cashRequests.filter((r) => r.childId === child.id),
              snapshot.wishes
                .filter((w) => w.childId === child.id && w.childShareMnt !== null)
                .map((w) => ({
                  status: w.status,
                  childShareMnt: w.childShareMnt ?? 0,
                })),
            );

            return (
              <Card key={child.id}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-2xl"
                      aria-hidden="true"
                    >
                      {child.avatarEmoji}
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                        {child.name}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        {getLevelTitle(child.level)} ·{' '}
                        <span className="font-mono tabular-nums">
                          {child.totalStars} {mn.childUI.home.starsUnit}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-2.5">
                  <div className="min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 sm:p-3">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {mn.parentUI.home.scheduledTasksLabel}
                    </div>
                    <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
                      {scheduledTasks.length}
                    </div>
                  </div>
                  <div className="min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 sm:p-3">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {mn.parentUI.home.doneTasksLabel}
                    </div>
                    <div className="mt-1 font-mono tabular-nums text-lg font-bold text-teal-700 dark:text-teal-300">
                      {approvedCount}
                    </div>
                  </div>
                  <div className="min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 sm:p-3">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{mn.parentUI.home.pendingTasksLabel}</span>
                    </div>
                    <div className="mt-1 font-mono tabular-nums text-lg font-bold text-amber-700 dark:text-amber-300">
                      {pendingCount}
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{mn.parentUI.home.todayEarningsLabel}</span>
                    </div>
                    <div className="mt-0.5 font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {formatMoneyMNT(todayBaseMnt)}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-slate-500 dark:text-slate-400">
                      {mn.parentUI.home.bestRecordLabel}
                    </div>
                    <div className="mt-0.5 font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {formatMoneyMNT(child.bestDailyMnt)}
                    </div>
                  </div>
                  <div className="min-w-0 col-span-2 sm:col-span-1">
                    <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{mn.parentUI.home.walletAvailableLabel}</span>
                    </div>
                    <div className="mt-0.5 font-mono tabular-nums font-bold text-teal-700 dark:text-teal-300">
                      {formatMoneyMNT(wallet.available)}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
