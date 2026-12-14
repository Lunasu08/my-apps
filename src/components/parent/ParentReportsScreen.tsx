import { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  CalendarCheck,
  Coins,
  FileText,
  Flame,
  Gift,
  HeartHandshake,
  History,
  Shield,
  Sparkles,
  Star,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  buildParentReportSummary,
  getDateKeyUB,
  type ReportPeriod,
} from '@/src/domain';
import {
  formatDateMN,
  formatDateTimeMN,
  formatMoneyMNT,
} from '@/src/utils/format';
import { useData } from '@/src/context/DataContext';
import { getLevelTitle } from '@/src/data/seedCatalog';
import { DecoratedAvatar } from '@/src/components/ui/DecoratedAvatar';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/src/components/ui/StateFeedback';

type ReportTab = 'summary' | 'closings' | 'ledger' | 'audit';

function getAuditActionLabel(action: string): string {
  const map: Record<string, string> = {
    create_family: 'Гэр бүл үүсгэсэн',
    set_family_point_rate: '1 онооны ханш өөрчилсөн',
    update_family_settings: 'Гэр бүлийн тохиргоо шинэчилсэн',
    add_family_member: 'Шинэ гишүүн нэмсэн',
    update_family_member_role: 'Гишүүний эрх өөрчилсөн',
    remove_family_member: 'Гишүүн хассан',
    create_task: 'Шинэ даалгавар үүсгэсэн',
    update_task: 'Даалгавар зассан',
    deactivate_task: 'Даалгавар идэвхгүй болгосон',
    submit_task: 'Даалгавар илгээсэн',
    review_submission: 'Илгээлт үнэлсэн',
    correct_review: 'Өмнөх үнэлгээ зассан',
    close_day: 'Өдөр хаасан',
    toggle_paused_day: 'Амралтын өдөр өөрчилсөн',
    request_cash: 'Мөнгө авах хүсэлт гаргасан',
    approve_cash_request: 'Мөнгөний хүсэлт зөвшөөрсөн',
    decline_cash_request: 'Мөнгөний хүсэлт татгалзсан',
    cancel_cash_request: 'Мөнгөний хүсэлт цуцалсан',
    mark_cash_paid: 'Мөнгө өгснөөр бүртгэсэн',
    pay_cash_now: 'Шууд мөнгө өгсөн',
    confirm_cash_received: 'Мөнгө авснаа баталгаажуулсан',
    dispute_cash: 'Мөнгө аваагүй гэж маргаан нээсэн',
    resolve_cash_dispute: 'Маргаан шийдвэрлэсэн',
    adjust_wallet: 'Хэтэвчний залруулга хийсэн',
    create_wish: 'Шинэ хүсэл нэмсэн',
    set_wish_price: 'Хүслийн үнэ тогтоосон',
    request_wish: 'Хүсэл авах хүсэлт гаргасан',
    cancel_wish_request: 'Хүслийн захиалга цуцалсан',
    reject_wish: 'Хүслээс татгалзсан',
    purchase_wish: 'Хүсэл худалдаж авсан',
    confirm_wish_received: 'Хүсэл гардан авсан',
    request_non_cash_reward: 'Эрх ашиглах хүсэлт илгээсэн',
    fulfill_non_cash_reward: 'Эрхийг ашигласан гэж хаасан',
  };
  return map[action] ?? action;
}

export function ParentReportsScreen() {
  const { snapshot, isLoading, error, reload } = useData();
  const [period, setPeriod] = useState<ReportPeriod>('week');
  const [childFilter, setChildFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<ReportTab>('summary');

  const purposesCatalog = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.family.cashPurposes ?? [];
  }, [snapshot]);

  const report = useMemo(() => {
    if (!snapshot) return null;
    return buildParentReportSummary({
      snapshot,
      period,
      childId: childFilter,
      purposesCatalog,
    });
  }, [snapshot, period, childFilter, purposesCatalog]);

  if (isLoading && !snapshot) {
    return <LoadingState />;
  }

  if (error && !snapshot) {
    return <ErrorState message={error} onRetry={() => void reload()} />;
  }

  if (!snapshot || !report) {
    return <EmptyState />;
  }

  const maxPurposeAmount = report.byPurpose.reduce(
    (max, item) => Math.max(max, item.totalRequestedMnt),
    0,
  );

  const childMap = new Map(snapshot.children.map((c) => [c.id, c]));
  const memberMap = new Map(
    snapshot.members.map((m) => [m.userId, m.displayName]),
  );

  const actorName = (actorId: string): string => {
    if (memberMap.has(actorId)) return memberMap.get(actorId)!;
    if (childMap.has(actorId)) return childMap.get(actorId)!.name;
    if (actorId === 'cron') return 'Автомат хаалт';
    return 'Гэр бүлийн гишүүн';
  };

  const filteredClosings = [...snapshot.dayClosings]
    .filter((c) => {
      if (childFilter !== 'all' && c.childId !== childFilter) return false;
      return c.day >= report.startDateKey && c.day <= report.endDateKey;
    })
    .sort((a, b) => b.day.localeCompare(a.day));

  const filteredAdjustments = [...snapshot.walletTx]
    .filter((tx) => {
      if (tx.type !== 'adjustment') return false;
      if (childFilter !== 'all' && tx.childId !== childFilter) return false;
      const dayKey = getDateKeyUB(tx.createdAt);
      return dayKey >= report.startDateKey && dayKey <= report.endDateKey;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const filteredWalletTx = [...snapshot.walletTx]
    .filter((tx) => {
      if (childFilter !== 'all' && tx.childId !== childFilter) return false;
      const dayKey = getDateKeyUB(tx.createdAt);
      return dayKey >= report.startDateKey && dayKey <= report.endDateKey;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const filteredStarTx = [...snapshot.starTransactions]
    .filter((st) => {
      if (childFilter !== 'all' && st.childId !== childFilter) return false;
      const dayKey = getDateKeyUB(st.createdAt);
      return dayKey >= report.startDateKey && dayKey <= report.endDateKey;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                <BarChart3 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-1">
                <CardTitle>{mn.parentUI.reports.title}</CardTitle>
                <CardDescription>{mn.parentUI.reports.subtitle}</CardDescription>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
              <div
                role="group"
                aria-label={mn.parentUI.reports.title}
                className="flex flex-wrap items-center gap-1.5"
              >
                {(
                  [
                    ['day', mn.parentUI.reports.periodDay],
                    ['week', mn.parentUI.reports.periodWeek],
                    ['month', mn.parentUI.reports.periodMonth],
                  ] as const
                ).map(([key, label]) => {
                  const active = period === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPeriod(key)}
                      aria-pressed={active}
                      className={[
                        'min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap',
                        active
                          ? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300',
                      ].join(' ')}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="min-w-0 sm:w-56">
                <select
                  aria-label={mn.parentUI.requests.selectChildLabel}
                  value={childFilter}
                  onChange={(e) => setChildFilter(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  <option value="all">
                    {mn.parentUI.reports.childFilterAll}
                  </option>
                  {snapshot.children.map((child) => (
                    <option key={child.id} value={child.id}>
                      {child.avatarEmoji} {child.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatDateMN(report.startDateKey)} — {formatDateMN(report.endDateKey)}
            </div>
          </div>
        </CardHeader>

        <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
          {(
            [
              ['summary', mn.parentUI.reports.tabSummary],
              ['closings', mn.parentUI.reports.tabClosings],
              ['ledger', mn.parentUI.reports.tabLedger],
              ['audit', mn.parentUI.reports.tabAudit],
            ] as const
          ).map(([key, label]) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                aria-pressed={active}
                className={[
                  'min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer',
                  active
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
                ].join(' ')}
              >
                {label}
              </button>
            );
          })}
        </div>
      </Card>

      {activeTab === 'summary' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-teal-200/80 bg-teal-50/60 dark:border-teal-900/60 dark:bg-teal-950/20 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-teal-900 dark:text-teal-200">
            <HeartHandshake className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{mn.parentUI.reports.noComparisonNotice}</span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <Card>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {mn.parentUI.reports.kpiApprovedTasks}
              </div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                {report.totals.approvedTasksCount}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {mn.parentUI.reports.starsEarnedInPeriodLabel}{' '}
                +{report.totals.totalStarsEarnedInPeriod}
              </div>
            </Card>

            <Card>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {mn.parentUI.reports.kpiBaseEarnings}
              </div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-teal-700 dark:text-teal-300">
                {formatMoneyMNT(report.totals.baseMnt)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {mn.parentUI.reports.kpiBonusEarnings}:{' '}
                {formatMoneyMNT(report.totals.bonusMnt)}
              </div>
            </Card>

            <Card>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {mn.parentUI.reports.kpiPaidClosings}
              </div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                {formatMoneyMNT(report.totals.paidDayEarningMnt)}
              </div>
              <div className="mt-1 text-[11px] text-amber-700 dark:text-amber-300 font-mono tabular-nums flex items-center gap-1">
                <Flame className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>
                  {mn.parentUI.reports.kpiRecords}: {report.totals.recordBreaksCount}
                </span>
              </div>
            </Card>

            <Card>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {mn.parentUI.reports.kpiCashRequests}
              </div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                {formatMoneyMNT(report.totals.cashRequestedMnt)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {mn.parentUI.reports.kpiWishPurchases}:{' '}
                {report.totals.wishesPurchasedCount} ({formatMoneyMNT(report.totals.wishesPurchasedMnt)})
              </div>
            </Card>
          </div>

          <section aria-labelledby="per-child-report-heading" className="space-y-3">
            <h2
              id="per-child-report-heading"
              className="font-display text-lg font-bold text-slate-900 dark:text-slate-100"
            >
              {mn.parentUI.reports.perChildTitle}
            </h2>

            {report.byChild.length === 0 ? (
              <EmptyState />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {report.byChild.map((row) => {
                  const childObj = childMap.get(row.childId);
                  return (
                    <Card key={row.childId}>
                      <div className="flex items-center gap-3">
                        {childObj ? (
                          <DecoratedAvatar
                            avatarEmoji={childObj.avatarEmoji}
                            equippedItems={childObj.equippedAvatarItems}
                            size="md"
                          />
                        ) : (
                          <div className="h-12 w-12 rounded-2xl bg-slate-100 flex items-center justify-center text-2xl">
                            {row.avatarEmoji}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                            {row.childName}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                            {getLevelTitle(row.level)} · {row.totalStars}{' '}
                            {mn.childUI.home.starsUnit}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                          <div className="text-slate-500 dark:text-slate-400">
                            {mn.parentUI.reports.kpiApprovedTasks}
                          </div>
                          <div className="mt-1 font-mono tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
                            {row.approvedTasksCount}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {mn.parentUI.reports.kpiPendingReviews}:{' '}
                            {row.pendingSubmissionsCount}
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                          <div className="text-slate-500 dark:text-slate-400">
                            {mn.parentUI.reports.kpiBaseEarnings}
                          </div>
                          <div className="mt-1 font-mono tabular-nums text-base font-bold text-teal-700 dark:text-teal-300">
                            {formatMoneyMNT(row.baseMnt)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {mn.parentUI.reports.kpiPaidClosings}:{' '}
                            {formatMoneyMNT(row.paidDayEarningMnt)}
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                          <div className="text-slate-500 dark:text-slate-400">
                            {mn.parentUI.reports.kpiRecords}
                          </div>
                          <div className="mt-1 font-mono tabular-nums text-base font-bold text-amber-700 dark:text-amber-300">
                            {row.recordBreaksCount}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {formatMoneyMNT(row.highestBaseMnt)}
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                          <div className="text-slate-500 dark:text-slate-400">
                            {mn.parentUI.reports.kpiCashRequests} / {mn.glossary.wish}
                          </div>
                          <div className="mt-1 font-mono tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
                            {formatMoneyMNT(row.cashPaidMnt + row.wishesPurchasedMnt)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {row.cashRequestedCount} · {row.wishesPurchasedCount}
                          </div>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Coins
                  className="h-5 w-5 text-teal-700 dark:text-teal-400"
                  aria-hidden="true"
                />
                <CardTitle>{mn.parentUI.reports.byPurposeTitle}</CardTitle>
              </div>
            </CardHeader>

            <div className="mt-4 space-y-3">
              {report.byPurpose.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-600 dark:text-slate-400">
                  {mn.parentUI.reports.byPurposeEmpty}
                </div>
              ) : (
                report.byPurpose.map((item) => {
                  const pct =
                    maxPurposeAmount > 0
                      ? Math.max(
                          8,
                          Math.round(
                            (item.totalRequestedMnt / maxPurposeAmount) * 100,
                          ),
                        )
                      : 0;
                  return (
                    <div
                      key={item.purposeCode}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {item.label}
                        </div>
                        <div className="font-mono tabular-nums text-sm font-bold text-teal-700 dark:text-teal-300">
                          {formatMoneyMNT(item.totalRequestedMnt)}
                        </div>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-teal-600 dark:bg-teal-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        <span>
                          {item.requestCount}{' '}
                          {mn.parentUI.reports.purposeRequestsSuffix}
                        </span>
                        <span>
                          {mn.parentUI.reports.purposePaidLabel}{' '}
                          {formatMoneyMNT(item.paidMnt)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'closings' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CalendarCheck
                  className="h-5 w-5 text-teal-700 dark:text-teal-400"
                  aria-hidden="true"
                />
                <CardTitle>{mn.parentUI.reports.closingsTitle}</CardTitle>
              </div>
            </CardHeader>

            <div className="mt-4 space-y-3">
              {filteredClosings.length === 0 ? (
                <EmptyState
                  title={mn.parentUI.reports.closingsEmpty}
                  description=""
                />
              ) : (
                filteredClosings.map((closing) => {
                  const child = childMap.get(closing.childId);
                  return (
                    <div
                      key={closing.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                          <span>
                            {child?.avatarEmoji ?? ''} {child?.name ?? ''}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums">
                            {formatDateMN(closing.day)}
                          </span>
                          {closing.isRecord && (
                            <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                              ★ {mn.glossary.record} ×{closing.multiplier}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                          {mn.parentUI.reviews.dayClosing.previewBaseLabel}:{' '}
                          {formatMoneyMNT(closing.baseMnt)} ·{' '}
                          {mn.parentUI.reviews.dayClosing.previewBestLabel}:{' '}
                          {formatMoneyMNT(closing.previousBestMnt)} →{' '}
                          {formatMoneyMNT(closing.newBestMnt)} ·{' '}
                          {actorName(closing.closedBy)}
                        </div>
                      </div>

                      <div className="font-mono tabular-nums text-base font-extrabold text-teal-700 dark:text-teal-300 shrink-0">
                        {formatMoneyMNT(closing.amountMnt)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Sparkles
                  className="h-5 w-5 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
                <CardTitle>
                  {mn.parentUI.reports.closingsAdjustmentsTitle}
                </CardTitle>
              </div>
            </CardHeader>

            <div className="mt-4 space-y-3">
              {filteredAdjustments.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-600 dark:text-slate-400">
                  {mn.common.emptyTitle}
                </div>
              ) : (
                filteredAdjustments.map((adj) => {
                  const child = childMap.get(adj.childId);
                  return (
                    <div
                      key={adj.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {child?.avatarEmoji ?? ''} {child?.name ?? ''}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {adj.note}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatDateTimeMN(adj.createdAt)} ·{' '}
                          {actorName(adj.createdBy)}
                        </div>
                      </div>
                      <div
                        className={[
                          'font-mono tabular-nums text-base font-extrabold shrink-0',
                          adj.amountMnt >= 0
                            ? 'text-teal-700 dark:text-teal-300'
                            : 'text-red-700 dark:text-red-400',
                        ].join(' ')}
                      >
                        {adj.amountMnt >= 0 ? '+' : ''}
                        {formatMoneyMNT(adj.amountMnt)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'ledger' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <History
                  className="h-5 w-5 text-teal-700 dark:text-teal-400"
                  aria-hidden="true"
                />
                <CardTitle>{mn.childUI.wallet.ledgerTitle}</CardTitle>
              </div>
              <CardDescription>
                {mn.childUI.wallet.ledgerImmutableNote}
              </CardDescription>
            </CardHeader>

            <div className="mt-4 space-y-2.5">
              {filteredWalletTx.length === 0 ? (
                <EmptyState
                  title={mn.childUI.wallet.ledgerEmptyTitle}
                  description={mn.childUI.wallet.ledgerEmptyDesc}
                />
              ) : (
                filteredWalletTx.map((tx) => {
                  const child = childMap.get(tx.childId);
                  return (
                    <div
                      key={tx.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {child?.avatarEmoji ?? ''} {child?.name ?? ''} ·{' '}
                          {mn.childUI.wallet.txTypeLabels[tx.type]}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 break-words">
                          {tx.note}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatDateTimeMN(tx.createdAt)}
                        </div>
                      </div>
                      <div
                        className={[
                          'font-mono tabular-nums text-sm font-extrabold shrink-0',
                          tx.amountMnt >= 0
                            ? 'text-teal-700 dark:text-teal-300'
                            : 'text-red-700 dark:text-red-400',
                        ].join(' ')}
                      >
                        {tx.amountMnt >= 0 ? '+' : ''}
                        {formatMoneyMNT(tx.amountMnt)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Star
                  className="h-5 w-5 text-amber-500"
                  aria-hidden="true"
                />
                <CardTitle>{mn.childUI.achievements.starHistoryTitle}</CardTitle>
              </div>
            </CardHeader>

            <div className="mt-4 space-y-2.5">
              {filteredStarTx.length === 0 ? (
                <EmptyState
                  title={mn.childUI.achievements.starHistoryEmpty}
                  description=""
                  icon={<Award className="h-5 w-5" aria-hidden="true" />}
                />
              ) : (
                filteredStarTx.map((st) => {
                  const child = childMap.get(st.childId);
                  return (
                    <div
                      key={st.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {child?.avatarEmoji ?? ''} {child?.name ?? ''}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 break-words">
                          {st.reason}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatDateTimeMN(st.createdAt)}
                        </div>
                      </div>
                      <div
                        className={[
                          'font-mono tabular-nums text-sm font-extrabold shrink-0',
                          st.deltaStars >= 0
                            ? 'text-amber-600 dark:text-amber-300'
                            : 'text-red-700 dark:text-red-400',
                        ].join(' ')}
                      >
                        {st.deltaStars >= 0 ? '+' : ''}
                        {st.deltaStars} {mn.childUI.home.starsUnit}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'audit' && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Shield
                className="h-5 w-5 text-teal-700 dark:text-teal-400"
                aria-hidden="true"
              />
              <CardTitle>{mn.parentUI.reports.auditTitle}</CardTitle>
            </div>
          </CardHeader>

          <div className="mt-4 space-y-2.5">
            {snapshot.auditLogs.length === 0 ? (
              <EmptyState
                title={mn.parentUI.reports.auditEmpty}
                description=""
                icon={<FileText className="h-5 w-5" aria-hidden="true" />}
              />
            ) : (
              snapshot.auditLogs.slice(0, 60).map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                      <Activity
                        className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{getAuditActionLabel(entry.action)}</span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      {mn.parentUI.reports.auditActorLabel}{' '}
                      <strong>{actorName(entry.actorId)}</strong>
                    </div>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {formatDateTimeMN(entry.createdAt)}
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
