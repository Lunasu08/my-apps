import { useEffect, useState } from 'react';
import {
  Award,
  Bell,
  Camera,
  CheckCircle2,
  Clock,
  Flame,
  Gift,
  RotateCcw,
  Star,
  TrendingUp,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  calculateActiveStreakDays,
  calculateDailyBaseEarnings,
  calculateWalletSummary,
  calculateWishSavingsProjection,
  countTodaySubmissionsForLimit,
  getDateKeyUB,
  getLevelProgress,
  isTaskScheduledForDate,
} from '@/src/domain';
import { formatDateMN, formatMoneyMNT, formatTimeMN } from '@/src/utils/format';
import { getLevelTitle } from '@/src/data/seedCatalog';
import { useData } from '@/src/context/DataContext';
import type { Task } from '@/src/types/domain';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';
import { DecoratedAvatar } from '@/src/components/ui/DecoratedAvatar';

interface ChildHomeScreenProps {
  activeChildId: string;
  onSwitchChild: () => void;
  onOpenTask: (taskId: string) => void;
  onViewAllTasks: () => void;
}

export function ChildHomeScreen({
  activeChildId,
  onSwitchChild,
  onOpenTask,
  onViewAllTasks,
}: ChildHomeScreenProps) {
  const { catalog, snapshot } = useData();
  const [nowDate, setNowDate] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNowDate(new Date()), 60_000);
    return () => window.clearInterval(timer);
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
  if (!child) {
    return null;
  }

  const todayUB = getDateKeyUB(nowDate);
  const pointRate = snapshot.family.pointValueMnt;
  const levelInfo = getLevelProgress(child.totalStars, child.level);
  const streakDays = calculateActiveStreakDays(
    snapshot.submissions,
    child.id,
    todayUB,
  );

  const todaySubmissions = snapshot.submissions.filter(
    (s) => s.childId === child.id && s.taskDate === todayUB,
  );
  const todayBaseMnt = calculateDailyBaseEarnings(
    todaySubmissions.map((s) => ({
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

  const hasRecordToBeat = child.bestDailyMnt > 0;
  const isRecordBrokenToday =
    hasRecordToBeat && todayBaseMnt > child.bestDailyMnt;
  const recordProgressPct = hasRecordToBeat
    ? Math.min(100, Math.round((todayBaseMnt / child.bestDailyMnt) * 100))
    : todayBaseMnt > 0
      ? 100
      : 0;
  const remainingToRecord = hasRecordToBeat
    ? Math.max(0, child.bestDailyMnt + 1 - todayBaseMnt)
    : 0;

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

  const childAssignments = snapshot.taskAssignments.filter(
    (a) => a.childId === child.id,
  );
  const todayTasks: Task[] = snapshot.tasks.filter((task) => {
    const assignment = childAssignments.find((a) => a.taskId === task.id);
    return isTaskScheduledForDate(task, assignment, todayUB);
  });

  const mainGoal =
    snapshot.wishes.find(
      (w) =>
        w.childId === child.id &&
        w.isMainGoal &&
        w.status !== 'deleted' &&
        w.status !== 'delivered',
    ) ?? null;

  const mainGoalProjection =
    mainGoal && mainGoal.priceMnt !== null
      ? calculateWishSavingsProjection({
          priceMnt: mainGoal.priceMnt,
          parentSharePct: mainGoal.parentSharePct,
          availableMnt: wallet.available,
          estimatedTaskRewardMnt: pointRate * 2,
          estimatedDailyIncomeMnt: Math.max(pointRate * 2, todayBaseMnt),
        })
      : null;

  const childBadges = snapshot.childBadges
    .filter((cb) => cb.childId === child.id)
    .map((cb) => catalog.badges.find((b) => b.code === cb.badgeCode))
    .filter((b): b is NonNullable<typeof b> => Boolean(b));

  const notifications = snapshot.notifications
    .filter(
      (n) =>
        n.recipientRole === 'child' &&
        (n.recipientChildId === null || n.recipientChildId === child.id),
    )
    .slice(0, 3);

  return (
    <div className="space-y-6">
      <Card tone="warm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <DecoratedAvatar
              avatarEmoji={child.avatarEmoji}
              equippedItems={child.equippedAvatarItems}
              size="md"
            />
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {formatDateMN(nowDate)}
              </div>
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                {mn.childUI.home.greetingPrefix} {child.name}!
              </h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                <span className="font-semibold">
                  {getLevelTitle(levelInfo.level)}
                </span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums font-semibold text-amber-700 dark:text-amber-300">
                  <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  {child.totalStars} {mn.childUI.home.starsUnit}
                </span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  {mn.childUI.home.streakLabel}: {streakDays}{' '}
                  {mn.childUI.home.streakUnit}
                </span>
              </div>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={onSwitchChild}
            className="self-start sm:self-center"
          >
            <UserCheck className="h-4 w-4" aria-hidden="true" />
            <span>{mn.childUI.selectScreen.switchChild}</span>
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card tone="warm">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>{mn.childUI.home.todayEarningsTitle}</CardTitle>
              <TrendingUp
                className="h-5 w-5 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
            </div>
            <div className="font-mono tabular-nums text-3xl font-bold text-slate-900 dark:text-slate-100 pt-1">
              {formatMoneyMNT(
                isRecordBrokenToday
                  ? todayBaseMnt * snapshot.family.recordMultiplier
                  : todayBaseMnt,
              )}
            </div>
          </CardHeader>

          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>{mn.childUI.home.recordTitle}</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-200">
                {mn.childUI.home.recordCurrentLabel}:{' '}
                {formatMoneyMNT(child.bestDailyMnt)}
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={recordProgressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={mn.childUI.home.recordTitle}
              className="h-2.5 w-full overflow-hidden rounded-full bg-amber-100 dark:bg-slate-800"
            >
              <div
                className="h-full rounded-full bg-amber-500 dark:bg-amber-400 transition-all duration-300"
                style={{ width: `${recordProgressPct}%` }}
              />
            </div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {!hasRecordToBeat
                ? mn.childUI.home.recordFirstDayNotice
                : isRecordBrokenToday
                  ? mn.childUI.home.recordBrokenNotice
                  : `${mn.childUI.home.recordRemainingPrefix} ${formatMoneyMNT(remainingToRecord)}`}
            </p>
          </div>
        </Card>

        <Card tone="default">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>{mn.childUI.home.walletTitle}</CardTitle>
              <Wallet
                className="h-5 w-5 text-teal-700 dark:text-teal-400"
                aria-hidden="true"
              />
            </div>
            <CardDescription>{mn.common.realMoneyNotice}</CardDescription>
          </CardHeader>
          <dl className="mt-4 grid grid-cols-3 gap-2 sm:gap-3 text-center">
            <div className="min-w-0 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-2 sm:p-2.5">
              <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {mn.glossary.balanceTitle}
              </dt>
              <dd className="mt-1 font-mono tabular-nums text-xs sm:text-base font-bold text-slate-900 dark:text-slate-100 break-words">
                {formatMoneyMNT(wallet.balance)}
              </dd>
            </div>
            <div className="min-w-0 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-2 sm:p-2.5">
              <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {mn.glossary.lockedTitle}
              </dt>
              <dd className="mt-1 font-mono tabular-nums text-xs sm:text-base font-bold text-amber-700 dark:text-amber-300 break-words">
                {formatMoneyMNT(wallet.reserved)}
              </dd>
            </div>
            <div className="min-w-0 rounded-xl bg-teal-50 dark:bg-teal-950/40 p-2 sm:p-2.5">
              <dt className="text-[11px] font-medium text-teal-800 dark:text-teal-300">
                {mn.glossary.availableTitle}
              </dt>
              <dd className="mt-1 font-mono tabular-nums text-xs sm:text-base font-bold text-teal-700 dark:text-teal-300 break-words">
                {formatMoneyMNT(wallet.available)}
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      <Card tone="subtle" className="py-3.5 px-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-700 dark:text-slate-300">
          <span className="font-semibold">
            {mn.childUI.home.ratingScaleTitle}
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
            <span>
              ⭐⭐⭐ {mn.ratings.excellent}: 3 {mn.childUI.home.ratingScaleUnit}{' '}
              · {formatMoneyMNT(pointRate * 3)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              ⭐⭐ {mn.ratings.good}: 2 {mn.childUI.home.ratingScaleUnit} ·{' '}
              {formatMoneyMNT(pointRate * 2)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              ⭐ {mn.ratings.average}: 1 {mn.childUI.home.ratingScaleUnit} ·{' '}
              {formatMoneyMNT(pointRate)}
            </span>
          </div>
        </div>
      </Card>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            {mn.childUI.home.todayTasksTitle}
          </h2>
          <Button variant="ghost" size="sm" onClick={onViewAllTasks}>
            {mn.childUI.home.viewAllTasks}
          </Button>
        </div>

        {todayTasks.length === 0 ? (
          <Card>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {mn.childUI.home.todayTasksEmpty}
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {todayTasks.map((task) => {
              const usedCount = countTodaySubmissionsForLimit(
                snapshot.submissions,
                child.id,
                task.id,
                todayUB,
              );
              const latestTodaySub = todaySubmissions.find(
                (s) => s.taskId === task.id,
              );
              const statusLabel = latestTodaySub
                ? mn.submissionStates[latestTodaySub.status]
                : mn.submissionStates.available;

              return (
                <Card
                  key={task.id}
                  tone="warm"
                  interactive
                  onClick={() => onOpenTask(task.id)}
                  className="flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                        {task.title}
                      </h3>
                      <span className="font-mono tabular-nums text-xs font-semibold text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0">
                        2 {mn.childUI.home.ratingScaleUnit} ·{' '}
                        {formatMoneyMNT(pointRate * 2)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        {
                          mn.childUI.tasks.recurrenceLabels[
                            task.recurrence
                          ]
                        }
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {usedCount}/{task.maxPerDay}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        {task.requiresPhoto ? (
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : null}
                        {task.requiresPhoto
                          ? mn.childUI.tasks.photoRequired
                          : mn.childUI.tasks.photoOptional}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs font-semibold">
                    <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      {latestTodaySub?.status === 'approved' ? (
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                      ) : latestTodaySub?.status === 'pending' ? (
                        <Clock
                          className="h-4 w-4 text-amber-600 dark:text-amber-400"
                          aria-hidden="true"
                        />
                      ) : latestTodaySub?.status === 'redo' ? (
                        <RotateCcw
                          className="h-4 w-4 text-red-600 dark:text-red-400"
                          aria-hidden="true"
                        />
                      ) : null}
                      <span>{statusLabel}</span>
                    </span>
                    <span className="text-amber-700 dark:text-amber-300">
                      {mn.childUI.tasks.openAction} →
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card tone="default">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>{mn.childUI.home.mainGoalTitle}</CardTitle>
              <Gift
                className="h-5 w-5 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
            </div>
          </CardHeader>

          {!mainGoal ? (
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
              {mn.childUI.home.mainGoalEmpty}
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {mainGoal.title}
              </div>
              {mainGoalProjection ? (
                <>
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    <span>
                      {mn.childUI.home.mainGoalSavedLabel}:{' '}
                      {formatMoneyMNT(mainGoalProjection.savedMnt)}
                    </span>
                    <span>
                      {mn.childUI.home.mainGoalRemainingLabel}:{' '}
                      {formatMoneyMNT(mainGoalProjection.remainingMnt)}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={mainGoalProjection.progressPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={mainGoal.title}
                    className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                  >
                    <div
                      className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all duration-300"
                      style={{ width: `${mainGoalProjection.progressPct}%` }}
                    />
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
                    <div>
                      {mn.childUI.home.mainGoalParentSharePrefix}:{' '}
                      {mainGoal.parentSharePct}% ·{' '}
                      {formatMoneyMNT(mainGoalProjection.childShareMnt)}
                    </div>
                    {mainGoalProjection.estimatedTasksNeeded !== null ? (
                      <div>
                        {mn.childUI.home.mainGoalEstimateNote} ~
                        {mainGoalProjection.estimatedTasksNeeded}{' '}
                        {mn.childUI.home.mainGoalTasksApprox} · ~
                        {mainGoalProjection.estimatedDaysNeeded ?? 1}{' '}
                        {mn.childUI.home.mainGoalDaysApprox}
                      </div>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {mn.wishStates[mainGoal.status === 'awaiting_price' ? 'awaitingPrice' : 'goal']}
                </p>
              )}
            </div>
          )}
        </Card>

        <Card tone="default" className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle>{mn.childUI.home.badgesTitle}</CardTitle>
              <Award
                className="h-5 w-5 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
            </div>
            {childBadges.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mn.common.emptyTitle}
              </p>
            ) : (
              <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                {childBadges.map((b) => (
                  <li key={b.code} className="flex items-baseline gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {b.title}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {b.description}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                {mn.childUI.home.recentNotificationsTitle}
              </span>
              <Bell
                className="h-4 w-4 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
            </div>
            {notifications.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mn.common.emptyTitle}
              </p>
            ) : (
              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
                {notifications.map((n) => (
                  <li key={n.id} className="space-y-0.5">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {n.title} ·{' '}
                      <span className="font-mono tabular-nums font-normal text-slate-500">
                        {formatTimeMN(n.createdAt)}
                      </span>
                    </div>
                    <div>{n.body}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
