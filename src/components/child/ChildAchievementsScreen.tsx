import { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Crown,
  Flame,
  Gift,
  Lock,
  Sparkles,
  Star,
  Ticket,
  TrendingUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  buildDailyEarningsSeries,
  calculateActiveStreakDays,
  getDateKeyUB,
  getLevelProgress,
  getRecordHistory,
  isAvatarItemUnlocked,
  type DailyEarningsChartPoint,
} from '@/src/domain';
import { getLevelTitle } from '@/src/data/seedCatalog';
import { useData } from '@/src/context/DataContext';
import { formatDateMN, formatDateTimeMN, formatMoneyMNT } from '@/src/utils/format';
import { useSoundMute } from '@/src/utils/sound';
import type { AvatarItem, NonCashReward } from '@/src/types/domain';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';
import { ConfirmDialog } from '@/src/components/ui/ConfirmDialog';
import { DecoratedAvatar } from '@/src/components/ui/DecoratedAvatar';

interface ChildAchievementsScreenProps {
  activeChildId: string;
}

type AchievementsTab = 'overview' | 'avatar' | 'rewards' | 'records';
type AvatarSlot = AvatarItem['slot'];

const AVATAR_SLOTS: AvatarSlot[] = ['outfit', 'hat', 'frame', 'background'];

function getSlotEquippedId(
  equipped: {
    outfitId?: string;
    hatId?: string;
    frameId?: string;
    backgroundId?: string;
  },
  slot: AvatarSlot,
): string | undefined {
  if (slot === 'outfit') return equipped.outfitId;
  if (slot === 'hat') return equipped.hatId;
  if (slot === 'frame') return equipped.frameId;
  return equipped.backgroundId;
}

function getRewardStateColor(status: NonCashReward['status']): string {
  if (status === 'fulfilled') return 'text-teal-700 dark:text-teal-300';
  if (status === 'requested') return 'text-amber-700 dark:text-amber-300';
  return 'text-slate-700 dark:text-slate-200';
}

export function ChildAchievementsScreen({
  activeChildId,
}: ChildAchievementsScreenProps) {
  const { adapter, catalog, snapshot } = useData();
  const { muted, toggleMuted } = useSoundMute();

  const [activeTab, setActiveTab] = useState<AchievementsTab>('overview');
  const [avatarSlot, setAvatarSlot] = useState<AvatarSlot>('outfit');
  const [chartRange, setChartRange] = useState<7 | 30>(7);
  const [selectedChartDay, setSelectedChartDay] = useState<string | null>(null);
  const [equippingId, setEquippingId] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [pendingRewardRequest, setPendingRewardRequest] =
    useState<NonCashReward | null>(null);
  const [isRequestingReward, setIsRequestingReward] = useState(false);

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

  const todayUB = getDateKeyUB(new Date());
  const levelInfo = getLevelProgress(child.totalStars, child.level);
  const levelProgressPct =
    levelInfo.nextLevelThreshold === null
      ? 100
      : Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((child.totalStars - levelInfo.currentLevelThreshold) /
                Math.max(
                  1,
                  levelInfo.nextLevelThreshold - levelInfo.currentLevelThreshold,
                )) *
                100,
            ),
          ),
        );

  const streakDays = calculateActiveStreakDays(
    snapshot.submissions,
    child.id,
    todayUB,
  );

  const childStarTx = snapshot.starTransactions
    .filter((st) => st.childId === child.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const childBadgesByCode = new Map(
    snapshot.childBadges
      .filter((cb) => cb.childId === child.id)
      .map((cb) => [cb.badgeCode, cb]),
  );
  const earnedBadgeCodes = new Set(childBadgesByCode.keys());
  const unlockedAvatarItemIds = new Set(
    snapshot.childAvatarItems
      .filter((item) => item.childId === child.id)
      .map((item) => item.avatarItemId),
  );

  const badgeTitleMap = new Map(
    catalog.badges.map((b) => [b.code, b.title]),
  );

  const childRewards = snapshot.nonCashRewards
    .filter((r) => r.childId === child.id)
    .sort((a, b) => b.grantedAt.localeCompare(a.grantedAt));
  const actionableRewardsCount = childRewards.filter(
    (r) => r.status === 'granted',
  ).length;

  const childClosings = snapshot.dayClosings.filter(
    (c) => c.childId === child.id,
  );
  const recordHistory = getRecordHistory(childClosings);
  const chartPoints = buildDailyEarningsSeries(
    childClosings,
    todayUB,
    chartRange,
  );
  const maxChartMnt = Math.max(
    1000,
    ...chartPoints.map((p) => p.amountMnt),
  );
  const inspectedPoint: DailyEarningsChartPoint | null =
    chartPoints.find((p) => p.day === selectedChartDay) ??
    chartPoints[chartPoints.length - 1] ??
    null;

  const handleEquipItem = async (
    slot: AvatarSlot,
    avatarItemId: string | null,
  ) => {
    setEquippingId(avatarItemId ?? `clear_${slot}`);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      await adapter.equipAvatarItem({
        childId: child.id,
        slot,
        avatarItemId,
      });
      setBannerSuccess(mn.childUI.achievements.equipSuccess);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setEquippingId(null);
    }
  };

  const handleConfirmRequestReward = async () => {
    if (!pendingRewardRequest) return;
    setIsRequestingReward(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      await adapter.requestNonCashReward({
        childId: child.id,
        rewardId: pendingRewardRequest.id,
        idempotencyKey: `req_ncr_${pendingRewardRequest.id}_${Date.now()}`,
      });
      setPendingRewardRequest(null);
      setBannerSuccess(mn.childUI.achievements.requestRewardSuccess);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
      setPendingRewardRequest(null);
    } finally {
      setIsRequestingReward(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            {mn.childUI.achievements.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {mn.childUI.achievements.subtitle}
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={toggleMuted}
          aria-pressed={muted}
          className="self-start sm:self-auto"
        >
          {muted ? (
            <VolumeX className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          )}
          <span>
            {mn.childUI.achievements.soundControlLabel}:{' '}
            {muted ? mn.sound.mutedLabel : mn.sound.enabledLabel}
          </span>
        </Button>
      </header>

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
          className="rounded-2xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-semibold text-red-800 dark:text-red-200"
        >
          {bannerError}
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label={mn.childUI.achievements.title}
        className="flex flex-wrap gap-2"
      >
        {(
          [
            { id: 'overview' as const, label: mn.childUI.achievements.tabOverview },
            { id: 'avatar' as const, label: mn.childUI.achievements.tabAvatar },
            {
              id: 'rewards' as const,
              label: `${mn.childUI.achievements.tabRewards}${
                actionableRewardsCount > 0 ? ` (${actionableRewardsCount})` : ''
              }`,
            },
            { id: 'records' as const, label: mn.childUI.achievements.tabRecords },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={[
                'min-h-[44px] rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap',
                active
                  ? 'bg-amber-500 text-slate-950 border-amber-500 dark:bg-amber-400 dark:border-amber-400'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800',
              ].join(' ')}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 1. Од ба түвшин */}
      {activeTab === 'overview' ? (
        <div className="space-y-6">
          <Card tone="warm">
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <DecoratedAvatar
                avatarEmoji={child.avatarEmoji}
                equippedItems={child.equippedAvatarItems}
                size="xl"
              />
              <div className="flex-1 min-w-0 space-y-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                    {mn.childUI.achievements.levelBadgeLabel}
                  </div>
                  <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                    {getLevelTitle(levelInfo.level)}
                  </h2>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                    <span>
                      {child.totalStars} {mn.childUI.achievements.starsUnit}
                    </span>
                    <span>
                      {levelInfo.nextLevelThreshold === null
                        ? mn.childUI.achievements.maxLevelReached
                        : `${mn.childUI.achievements.nextLevelPrefix} ${levelInfo.starsToNextLevel} ${mn.childUI.achievements.starsUnit} (${levelInfo.nextLevelThreshold})`}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={levelProgressPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={mn.childUI.achievements.levelBadgeLabel}
                    className="h-3 w-full overflow-hidden rounded-full bg-amber-100 dark:bg-slate-800"
                  >
                    <div
                      className="h-full rounded-full bg-amber-500 dark:bg-amber-400 transition-all duration-300"
                      style={{ width: `${levelProgressPct}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {mn.childUI.achievements.levelFormulaHint}
                  </div>
                </div>
              </div>
            </div>

            <dl className="mt-5 grid grid-cols-3 gap-2 sm:gap-3 text-center">
              <div className="min-w-0 rounded-xl bg-white/80 dark:bg-slate-800/70 p-2 sm:p-3">
                <dt className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                  {mn.glossary.stars}
                </dt>
                <dd className="mt-1 inline-flex items-center justify-center gap-1 font-mono tabular-nums text-base sm:text-lg font-bold text-amber-700 dark:text-amber-300">
                  <Star className="h-4 w-4 fill-current shrink-0" aria-hidden="true" />
                  <span>{child.totalStars}</span>
                </dd>
              </div>
              <div className="min-w-0 rounded-xl bg-white/80 dark:bg-slate-800/70 p-2 sm:p-3">
                <dt className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                  {mn.childUI.achievements.streakTitle}
                </dt>
                <dd className="mt-1 inline-flex items-center justify-center gap-1 font-mono tabular-nums text-base sm:text-lg font-bold text-teal-700 dark:text-teal-300">
                  <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {streakDays} {mn.childUI.home.streakUnit}
                  </span>
                </dd>
              </div>
              <div className="min-w-0 rounded-xl bg-white/80 dark:bg-slate-800/70 p-2 sm:p-3">
                <dt className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                  {mn.childUI.achievements.badgesEarnedCount}
                </dt>
                <dd className="mt-1 inline-flex items-center justify-center gap-1 font-mono tabular-nums text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  <Award className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                  <span>
                    {earnedBadgeCodes.size}/{catalog.badges.length}
                  </span>
                </dd>
              </div>
            </dl>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{mn.childUI.achievements.starHistoryTitle}</CardTitle>
            </CardHeader>
            {childStarTx.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                {mn.childUI.achievements.starHistoryEmpty}
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {childStarTx.map((st) => (
                  <div
                    key={st.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {st.reason}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDateTimeMN(st.createdAt)}
                      </div>
                    </div>
                    <span
                      className={[
                        'font-mono tabular-nums text-sm font-extrabold shrink-0',
                        st.deltaStars >= 0
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-red-600 dark:text-red-400',
                      ].join(' ')}
                    >
                      {st.deltaStars > 0 ? `+${st.deltaStars}` : st.deltaStars}{' '}
                      {mn.childUI.achievements.starsUnit}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {/* 2. Аватар чимэглэх ба 15+ тэмдэг */}
      {activeTab === 'avatar' ? (
        <div className="space-y-6">
          <Card tone="warm">
            <CardHeader>
              <CardTitle>{mn.childUI.achievements.avatarTitle}</CardTitle>
              <CardDescription>
                {mn.childUI.achievements.avatarSubtitle}
              </CardDescription>
            </CardHeader>

            <div className="mt-5 grid grid-cols-1 md:grid-cols-[200px_1fr] gap-6 items-start">
              <div className="flex flex-col items-center justify-center rounded-2xl bg-white/80 dark:bg-slate-800/60 p-5 space-y-2">
                <DecoratedAvatar
                  avatarEmoji={child.avatarEmoji}
                  equippedItems={child.equippedAvatarItems}
                  size="xl"
                />
                <div className="font-display text-base font-extrabold text-slate-900 dark:text-slate-100">
                  {child.name}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  {getLevelTitle(levelInfo.level)}
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {AVATAR_SLOTS.map((slot) => {
                    const active = avatarSlot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setAvatarSlot(slot)}
                        className={[
                          'min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap',
                          active
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-amber-400 dark:text-slate-950 dark:border-amber-400'
                            : 'bg-white text-slate-700 border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700',
                        ].join(' ')}
                      >
                        {mn.childUI.achievements.slotLabels[slot]}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {catalog.avatarItems
                    .filter((item) => item.slot === avatarSlot)
                    .map((item) => {
                      const unlocked =
                        unlockedAvatarItemIds.has(item.id) ||
                        isAvatarItemUnlocked(
                          item,
                          levelInfo.level,
                          earnedBadgeCodes,
                        );
                      const isEquipped =
                        getSlotEquippedId(
                          child.equippedAvatarItems,
                          avatarSlot,
                        ) === item.id;
                      const reqBadgeTitle = item.requiredBadgeCode
                        ? (badgeTitleMap.get(item.requiredBadgeCode) ??
                          item.requiredBadgeCode)
                        : null;

                      return (
                        <div
                          key={item.id}
                          className={[
                            'rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-colors',
                            isEquipped
                              ? 'border-amber-500 bg-amber-50/70 dark:border-amber-400 dark:bg-amber-950/30'
                              : unlocked
                                ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                                : 'border-slate-200 bg-slate-50/70 opacity-75 dark:border-slate-800 dark:bg-slate-900/50',
                          ].join(' ')}
                        >
                          <div className="flex items-start gap-3">
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100/70 dark:bg-slate-800 text-2xl">
                              {item.preview}
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                {item.title}
                              </div>
                              {!unlocked ? (
                                <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-0.5">
                                  <div className="inline-flex items-center gap-1 font-semibold">
                                    <Lock
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    <span>
                                      {mn.childUI.achievements.unlockRequirementLevel.replace(
                                        '{level}',
                                        String(item.unlockLevel),
                                      )}
                                    </span>
                                  </div>
                                  {reqBadgeTitle ? (
                                    <div>
                                      {mn.childUI.achievements.unlockRequirementBadge.replace(
                                        '{badge}',
                                        reqBadgeTitle,
                                      )}
                                    </div>
                                  ) : null}
                                </div>
                              ) : (
                                <div className="text-xs font-medium text-teal-700 dark:text-teal-300">
                                  {isEquipped
                                    ? mn.childUI.achievements.equippedLabel
                                    : `${mn.childUI.selectScreen.levelPrefix} ${item.unlockLevel}`}
                                </div>
                              )}
                            </div>
                          </div>

                          {unlocked ? (
                            isEquipped ? (
                              <Button
                                variant="outline"
                                size="sm"
                                fullWidth
                                disabled={equippingId !== null}
                                onClick={() =>
                                  void handleEquipItem(avatarSlot, null)
                                }
                              >
                                {mn.childUI.achievements.unequipButton}
                              </Button>
                            ) : (
                              <Button
                                variant="warm"
                                size="sm"
                                fullWidth
                                disabled={equippingId !== null}
                                onClick={() =>
                                  void handleEquipItem(avatarSlot, item.id)
                                }
                              >
                                {mn.childUI.achievements.equipButton}
                              </Button>
                            )
                          ) : (
                            <div className="text-center text-xs font-semibold text-slate-500 dark:text-slate-400 py-1.5">
                              {mn.childUI.achievements.lockedLabel}
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle>{mn.childUI.achievements.badgesTitle}</CardTitle>
                  <CardDescription>
                    {mn.childUI.achievements.badgesSubtitle}
                  </CardDescription>
                </div>
                <span className="font-mono tabular-nums text-sm font-bold text-amber-700 dark:text-amber-300">
                  {earnedBadgeCodes.size}/{catalog.badges.length}
                </span>
              </div>
            </CardHeader>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {catalog.badges.map((badge) => {
                const earned = childBadgesByCode.get(badge.code);
                return (
                  <div
                    key={badge.id}
                    className={[
                      'rounded-2xl border p-4 space-y-2 transition-colors',
                      earned
                        ? 'border-amber-300 bg-amber-50/50 dark:border-amber-700 dark:bg-amber-950/25'
                        : 'border-slate-200 bg-slate-50/50 opacity-75 dark:border-slate-800 dark:bg-slate-900/40',
                    ].join(' ')}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={[
                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                            earned
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
                          ].join(' ')}
                        >
                          {earned ? (
                            <Award className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Lock className="h-4 w-4" aria-hidden="true" />
                          )}
                        </div>
                        <div className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                          {badge.title}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {badge.description}
                    </p>

                    <div className="text-[11px] font-medium tabular-nums">
                      {earned ? (
                        <span className="text-teal-700 dark:text-teal-300">
                          {mn.childUI.achievements.badgeEarnedPrefix}{' '}
                          {formatDateMN(earned.awardedAt)}
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          {mn.childUI.achievements.badgeLockedLabel}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      ) : null}

      {/* 3. Миний эрхүүд (мөнгөн бус урамшуулал) */}
      {activeTab === 'rewards' ? (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle>{mn.childUI.achievements.rewardsTitle}</CardTitle>
                <CardDescription>
                  {mn.childUI.achievements.rewardsSubtitle}
                </CardDescription>
              </div>
              <Ticket
                className="h-5 w-5 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
            </div>
          </CardHeader>

          {childRewards.length === 0 ? (
            <div className="py-8 text-center space-y-1.5">
              <Gift
                className="mx-auto h-7 w-7 text-slate-400"
                aria-hidden="true"
              />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                {mn.childUI.achievements.rewardsEmptyTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mn.childUI.achievements.rewardsEmptyDesc}
              </p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
              {childRewards.map((reward) => (
                <div
                  key={reward.id}
                  className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {reward.title}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span
                        className={`font-semibold ${getRewardStateColor(reward.status)}`}
                      >
                        {mn.childUI.achievements.rewardStates[reward.status]}
                      </span>
                    </div>
                    {reward.description ? (
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {reward.description}
                      </p>
                    ) : null}
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums space-x-2">
                      <span>
                        {mn.childUI.achievements.rewardGrantedPrefix}{' '}
                        {formatDateMN(reward.grantedAt)}
                      </span>
                      {reward.requestedAt ? (
                        <span>
                          · {mn.childUI.achievements.rewardRequestedPrefix}{' '}
                          {formatDateMN(reward.requestedAt)}
                        </span>
                      ) : null}
                      {reward.fulfilledAt ? (
                        <span>
                          · {mn.childUI.achievements.rewardFulfilledPrefix}{' '}
                          {formatDateMN(reward.fulfilledAt)}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {reward.status === 'granted' ? (
                    <Button
                      variant="warm"
                      size="sm"
                      className="shrink-0"
                      onClick={() => setPendingRewardRequest(reward)}
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{mn.childUI.achievements.requestRewardButton}</span>
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}

      {/* 4. Рекордын түүх, 7/30 хоногийн график (§10 Хүүхэд 10) */}
      {activeTab === 'records' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Card tone="warm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {mn.childUI.achievements.currentBestLabel}
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                    {formatMoneyMNT(child.bestDailyMnt)}
                  </div>
                </div>
                <Crown
                  className="h-7 w-7 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
              </div>
            </Card>

            <Card>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {mn.childUI.achievements.recordCountLabel}
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-3xl font-extrabold text-teal-700 dark:text-teal-300">
                    {recordHistory.length}
                  </div>
                </div>
                <TrendingUp
                  className="h-7 w-7 text-teal-700 dark:text-teal-400"
                  aria-hidden="true"
                />
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle>{mn.childUI.achievements.recordsTitle}</CardTitle>
                  <CardDescription>
                    {mn.childUI.achievements.recordsSubtitle}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 self-start sm:self-auto">
                  {([7, 30] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => {
                        setChartRange(days);
                        setSelectedChartDay(null);
                      }}
                      className={[
                        'min-h-[36px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                        chartRange === days
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-amber-300'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
                      ].join(' ')}
                    >
                      {days === 7
                        ? mn.childUI.achievements.chartRange7
                        : mn.childUI.achievements.chartRange30}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>

            {childClosings.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                {mn.childUI.achievements.chartEmpty}
              </p>
            ) : (
              <div className="mt-5 space-y-4">
                {inspectedPoint ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatDateMN(inspectedPoint.day)}
                    </span>
                    <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                      <span className="text-slate-600 dark:text-slate-400">
                        {mn.childUI.achievements.chartLegendBase}:{' '}
                        {formatMoneyMNT(inspectedPoint.baseMnt)}
                      </span>
                      <span
                        className={
                          inspectedPoint.isRecord
                            ? 'font-bold text-amber-700 dark:text-amber-300'
                            : 'font-bold text-teal-700 dark:text-teal-300'
                        }
                      >
                        {formatMoneyMNT(inspectedPoint.amountMnt)}
                        {inspectedPoint.isRecord
                          ? ` (×${inspectedPoint.multiplier})`
                          : ''}
                      </span>
                    </div>
                  </div>
                ) : null}

                <div className="w-full overflow-x-auto pb-1">
                  <svg
                    viewBox={`0 0 ${chartRange === 7 ? 560 : 720} 190`}
                    role="img"
                    aria-label={mn.childUI.achievements.recordsTitle}
                    className="w-full h-48"
                  >
                    <line
                      x1="12"
                      y1="152"
                      x2={chartRange === 7 ? 548 : 708}
                      y2="152"
                      stroke="currentColor"
                      className="text-slate-200 dark:text-slate-800"
                      strokeWidth="1"
                    />
                    {chartPoints.map((pt, index) => {
                      const svgW = chartRange === 7 ? 560 : 720;
                      const plotW = svgW - 24;
                      const step = plotW / chartPoints.length;
                      const barW = Math.max(8, Math.min(36, step * 0.62));
                      const cx = 12 + index * step + step / 2;
                      const x = cx - barW / 2;
                      const maxH = 122;
                      const barH =
                        pt.amountMnt > 0
                          ? Math.max(8, Math.round((pt.amountMnt / maxChartMnt) * maxH))
                          : 3;
                      const y = 152 - barH;
                      const isSelected = inspectedPoint?.day === pt.day;
                      const showLabel =
                        chartRange === 7 || index % 5 === 0 || index === chartPoints.length - 1;

                      return (
                        <g
                          key={pt.day}
                          className="cursor-pointer"
                          onClick={() => setSelectedChartDay(pt.day)}
                        >
                          <rect
                            x={x}
                            y={y}
                            width={barW}
                            height={barH}
                            rx={chartRange === 7 ? 6 : 3}
                            className={
                              pt.amountMnt === 0
                                ? 'fill-slate-200 dark:fill-slate-800'
                                : pt.isRecord
                                  ? 'fill-amber-500 dark:fill-amber-400'
                                  : 'fill-teal-600 dark:fill-teal-500'
                            }
                            opacity={isSelected ? 1 : 0.82}
                          />
                          {pt.isRecord ? (
                            <text
                              x={cx}
                              y={Math.max(12, y - 6)}
                              textAnchor="middle"
                              className="fill-amber-700 dark:fill-amber-300 text-[10px] font-bold font-mono"
                            >
                              ×{pt.multiplier}
                            </text>
                          ) : null}
                          {showLabel ? (
                            <text
                              x={cx}
                              y="174"
                              textAnchor="middle"
                              className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                            >
                              {pt.label}
                            </text>
                          ) : null}
                        </g>
                      );
                    })}
                  </svg>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-teal-600 dark:bg-teal-500" />
                    <span>{mn.childUI.achievements.chartLegendBase}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-amber-500 dark:bg-amber-400" />
                    <span>{mn.childUI.achievements.chartLegendRecord}</span>
                  </span>
                </div>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{mn.childUI.achievements.recordHistoryTitle}</CardTitle>
            </CardHeader>
            {recordHistory.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                {mn.childUI.achievements.recordHistoryEmpty}
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {recordHistory.map((rec) => (
                  <div
                    key={rec.id}
                    className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {formatDateMN(rec.day)}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {formatMoneyMNT(rec.previousBestMnt)} →{' '}
                        {formatMoneyMNT(rec.newBestMnt)} ·{' '}
                        {mn.childUI.achievements.recordHistoryMultiplier}: ×
                        {rec.multiplier}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-sm font-extrabold text-amber-700 dark:text-amber-300">
                      {formatMoneyMNT(rec.amountMnt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingRewardRequest)}
        title={mn.childUI.achievements.confirmRequestRewardTitle}
        description={mn.childUI.achievements.confirmRequestRewardDesc}
        variant="warm"
        isSubmitting={isRequestingReward}
        details={
          pendingRewardRequest
            ? [
                { label: mn.glossary.reward, value: pendingRewardRequest.title },
                ...(pendingRewardRequest.description
                  ? [
                      {
                        label: mn.parentUI.reviews.nonCashCustomNoteLabel,
                        value: pendingRewardRequest.description,
                      },
                    ]
                  : []),
              ]
            : undefined
        }
        onCancel={() => setPendingRewardRequest(null)}
        onConfirm={() => void handleConfirmRequestReward()}
      />
    </div>
  );
}
