import React, { useEffect, useState } from 'react';
import {
  Award,
  Bell,
  CheckSquare,
  Gift,
  History,
  Home,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { useData } from '@/src/context/DataContext';
import { evaluateSubscriptionEntitlement } from '@/src/domain';
import { getLevelTitle } from '@/src/data/seedCatalog';
import { formatMoneyMNT } from '@/src/utils/format';
import type { ChildScreenId } from '@/src/types/navigation';
import { Button } from '@/src/components/ui/Button';
import { EmptyScreenShell } from '@/src/components/ui/EmptyScreenShell';
import { ConfettiCelebration } from '@/src/components/ui/ConfettiCelebration';
import {
  NotificationsDrawer,
  filterNotificationsForRecipient,
} from '@/src/components/ui/NotificationsDrawer';
import { ReadOnlyBanner } from '@/src/components/ui/ReadOnlyBanner';
import { ErrorState, LoadingState } from '@/src/components/ui/StateFeedback';
import { ChildSelectPinScreen } from '@/src/components/child/ChildSelectPinScreen';
import { ChildHomeScreen } from '@/src/components/child/ChildHomeScreen';
import { ChildTasksScreen } from '@/src/components/child/ChildTasksScreen';
import { ChildSubmissionsScreen } from '@/src/components/child/ChildSubmissionsScreen';
import { ChildWalletScreen } from '@/src/components/child/ChildWalletScreen';
import { ChildWishesScreen } from '@/src/components/child/ChildWishesScreen';
import { ChildAchievementsScreen } from '@/src/components/child/ChildAchievementsScreen';

interface ChildShellProps {
  activeScreen: ChildScreenId;
  onSelectScreen: (screen: ChildScreenId) => void;
}

interface ChildNavItem {
  id: ChildScreenId;
  label: string;
  icon: React.ReactNode;
  primaryMobile?: boolean;
}

interface CelebratedMemory {
  level: number;
  seenRecordIds: string[];
}

interface ActiveCelebration {
  kind: 'level_up' | 'record_break';
  subtitle: string;
}

function getCelebratedKey(childId: string): string {
  return `geriyn-baatar-celebrated-${childId}`;
}

export function ChildShell({ activeScreen, onSelectScreen }: ChildShellProps) {
  const { snapshot, isLoading, error, reload } = useData();
  const [authenticatedChildId, setAuthenticatedChildId] = useState<
    string | null
  >(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [resubmitSubmissionId, setResubmitSubmissionId] = useState<
    string | null
  >(null);
  const [activeCelebration, setActiveCelebration] =
    useState<ActiveCelebration | null>(null);

  useEffect(() => {
    if (!authenticatedChildId || !snapshot) return;
    const child = snapshot.children.find((c) => c.id === authenticatedChildId);
    if (!child) return;

    const recordClosings = snapshot.dayClosings.filter(
      (c) => c.childId === child.id && c.isRecord && c.baseMnt > 0,
    );
    const currentRecordIds = recordClosings.map((c) => c.id);
    const storageKey = getCelebratedKey(child.id);

    let stored: CelebratedMemory | null = null;
    try {
      const raw = window.localStorage?.getItem(storageKey);
      if (raw) {
        stored = JSON.parse(raw) as CelebratedMemory;
      }
    } catch {
      stored = null;
    }

    if (!stored) {
      try {
        window.localStorage?.setItem(
          storageKey,
          JSON.stringify({
            level: child.level,
            seenRecordIds: currentRecordIds,
          }),
        );
      } catch {
        // Ignore storage quota errors
      }
      return;
    }

    const unseenRecords = recordClosings.filter(
      (c) => !stored!.seenRecordIds.includes(c.id),
    );
    const leveledUp = child.level > stored.level;

    if (unseenRecords.length > 0) {
      const latestRecord = unseenRecords.sort((a, b) =>
        b.day.localeCompare(a.day),
      )[0];
      setActiveCelebration({
        kind: 'record_break',
        subtitle: mn.childUI.achievements.celebrationRecordSubtitle.replace(
          '{amount}',
          formatMoneyMNT(latestRecord.amountMnt),
        ),
      });
    } else if (leveledUp) {
      setActiveCelebration({
        kind: 'level_up',
        subtitle: mn.childUI.achievements.celebrationLevelUpSubtitle.replace(
          '{title}',
          getLevelTitle(child.level),
        ),
      });
    }

    if (unseenRecords.length > 0 || leveledUp) {
      try {
        window.localStorage?.setItem(
          storageKey,
          JSON.stringify({
            level: Math.max(stored.level, child.level),
            seenRecordIds: Array.from(
              new Set([...stored.seenRecordIds, ...currentRecordIds]),
            ),
          }),
        );
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [authenticatedChildId, snapshot]);

  const navItems: ChildNavItem[] = [
    {
      id: 'child_home',
      label: mn.nav.child.home,
      icon: <Home className="h-5 w-5" aria-hidden="true" />,
      primaryMobile: true,
    },
    {
      id: 'child_tasks',
      label: mn.nav.child.tasks,
      icon: <CheckSquare className="h-5 w-5" aria-hidden="true" />,
      primaryMobile: true,
    },
    {
      id: 'child_submissions',
      label: mn.nav.child.submissions,
      icon: <History className="h-5 w-5" aria-hidden="true" />,
    },
    {
      id: 'child_wallet',
      label: mn.nav.child.wallet,
      icon: <Wallet className="h-5 w-5" aria-hidden="true" />,
      primaryMobile: true,
    },
    {
      id: 'child_wishes',
      label: mn.nav.child.wishes,
      icon: <Gift className="h-5 w-5" aria-hidden="true" />,
      primaryMobile: true,
    },
    {
      id: 'child_stars',
      label: mn.nav.child.stars,
      icon: <Award className="h-5 w-5" aria-hidden="true" />,
      primaryMobile: true,
    },
    {
      id: 'child_select',
      label: mn.nav.child.select,
      icon: <UserCheck className="h-5 w-5" aria-hidden="true" />,
    },
  ];

  const mobileTabs = navItems.filter((item) => item.primaryMobile);
  const secondaryTabs = navItems.filter((item) => !item.primaryMobile);
  const activeItem =
    navItems.find((item) => item.id === activeScreen) ?? navItems[0];

  const handleAuthenticated = (childId: string) => {
    setAuthenticatedChildId(childId);
    setSelectedTaskId(null);
    setResubmitSubmissionId(null);
    if (activeScreen === 'child_select') {
      onSelectScreen('child_home');
    }
  };

  const handleOpenTaskFromHome = (taskId: string) => {
    setResubmitSubmissionId(null);
    setSelectedTaskId(taskId);
    onSelectScreen('child_tasks');
  };

  const handleResubmitFromHistory = (taskId: string, submissionId: string) => {
    setSelectedTaskId(taskId);
    setResubmitSubmissionId(submissionId);
    onSelectScreen('child_tasks');
  };

  const activeChild =
    authenticatedChildId && snapshot
      ? snapshot.children.find((c) => c.id === authenticatedChildId) ?? null
      : null;

  const unreadChildNotifications =
    snapshot && authenticatedChildId
      ? filterNotificationsForRecipient(
          snapshot.notifications,
          'child',
          authenticatedChildId,
        ).filter((n) => !n.isRead).length
      : 0;

  const renderContent = () => {
    if (isLoading && !snapshot) {
      return <LoadingState tone="warm" />;
    }
    if (error && !snapshot) {
      return (
        <ErrorState
          tone="warm"
          message={error}
          onRetry={() => void reload()}
        />
      );
    }

    if (
      activeScreen === 'child_select' ||
      (!authenticatedChildId &&
        (activeScreen === 'child_home' ||
          activeScreen === 'child_tasks' ||
          activeScreen === 'child_submissions' ||
          activeScreen === 'child_wallet' ||
          activeScreen === 'child_wishes' ||
          activeScreen === 'child_stars'))
    ) {
      return (
        <ChildSelectPinScreen
          activeChildId={authenticatedChildId}
          onAuthenticated={handleAuthenticated}
        />
      );
    }

    if (activeScreen === 'child_home' && authenticatedChildId) {
      return (
        <ChildHomeScreen
          activeChildId={authenticatedChildId}
          onSwitchChild={() => onSelectScreen('child_select')}
          onOpenTask={handleOpenTaskFromHome}
          onViewAllTasks={() => {
            setSelectedTaskId(null);
            onSelectScreen('child_tasks');
          }}
        />
      );
    }

    if (activeScreen === 'child_tasks' && authenticatedChildId) {
      return (
        <ChildTasksScreen
          activeChildId={authenticatedChildId}
          selectedTaskId={selectedTaskId}
          resubmitFromSubmissionId={resubmitSubmissionId}
          onSelectTask={setSelectedTaskId}
          onClearResubmit={() => setResubmitSubmissionId(null)}
          onSubmittedNavigateToHistory={() => {
            setSelectedTaskId(null);
            setResubmitSubmissionId(null);
            onSelectScreen('child_submissions');
          }}
        />
      );
    }

    if (activeScreen === 'child_submissions' && authenticatedChildId) {
      return (
        <ChildSubmissionsScreen
          activeChildId={authenticatedChildId}
          onResubmit={handleResubmitFromHistory}
        />
      );
    }

    if (activeScreen === 'child_wallet' && authenticatedChildId) {
      return <ChildWalletScreen activeChildId={authenticatedChildId} />;
    }

    if (activeScreen === 'child_wishes' && authenticatedChildId) {
      return <ChildWishesScreen activeChildId={authenticatedChildId} />;
    }

    if (activeScreen === 'child_stars' && authenticatedChildId) {
      return <ChildAchievementsScreen activeChildId={authenticatedChildId} />;
    }

    return (
      <EmptyScreenShell
        screenId={activeScreen}
        icon={activeItem.icon}
        tone="warm"
      />
    );
  };

  return (
    <div className="min-h-[calc(100vh-3rem)] overflow-x-hidden bg-[var(--child-canvas)] transition-colors duration-150">
      <div className="mx-auto max-w-6xl px-3 sm:px-6 lg:px-8 py-5 sm:py-6 pb-24 lg:pb-10">
        <div className="lg:grid lg:grid-cols-[240px_1fr] lg:gap-8">
          <aside
            aria-label={mn.app.childPortal}
            className="hidden lg:block space-y-1"
          >
            <div className="px-3 pb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              {mn.app.childPortal}
            </div>
            <nav className="space-y-1">
              {navItems.map((item) => {
                const isActive = item.id === activeScreen;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectScreen(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={[
                      'w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-left transition-colors cursor-pointer whitespace-nowrap',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500',
                      isActive
                        ? 'bg-amber-500 text-slate-950 dark:bg-amber-400 dark:text-slate-950'
                        : 'text-slate-700 hover:bg-amber-100/60 dark:text-slate-300 dark:hover:bg-slate-800',
                    ].join(' ')}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          <main className="min-w-0 space-y-5 sm:space-y-6">
            {activeChild && activeScreen !== 'child_select' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2">
                <div className="flex items-center gap-2 min-w-0 text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                  <span aria-hidden="true">{activeChild.avatarEmoji}</span>
                  <span className="truncate">{activeChild.name}</span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setNotificationsOpen(true)}
                  aria-label={mn.notifications.buttonLabel}
                >
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{mn.notifications.buttonLabel}</span>
                  {unreadChildNotifications > 0 && (
                    <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">
                      ({unreadChildNotifications})
                    </span>
                  )}
                </Button>
              </div>
            )}

            <div className="flex lg:hidden items-center gap-2 overflow-x-auto pb-1">
              {secondaryTabs.map((item) => {
                const isActive = item.id === activeScreen;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectScreen(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={[
                      'min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500',
                      isActive
                        ? 'bg-amber-500 text-slate-950 dark:bg-amber-400 dark:text-slate-950'
                        : 'bg-white text-slate-700 border border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800',
                    ].join(' ')}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {snapshot && activeChild && (
              <ReadOnlyBanner
                portal="child"
                entitlement={evaluateSubscriptionEntitlement(
                  snapshot.subscription,
                )}
              />
            )}

            {renderContent()}
          </main>
        </div>
      </div>

      <nav
        aria-label={mn.app.childPortal}
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800"
      >
        <div className="grid grid-cols-5 h-full max-w-lg mx-auto">
          {mobileTabs.map((item) => {
            const isActive = item.id === activeScreen;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectScreen(item.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                className={[
                  'flex flex-col items-center justify-center gap-0.5 px-1 min-h-[44px] transition-colors cursor-pointer',
                  'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-amber-500',
                  isActive
                    ? 'text-amber-700 dark:text-amber-400 font-bold'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 font-medium',
                ].join(' ')}
              >
                {item.icon}
                <span className="text-[10px] leading-tight whitespace-nowrap truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <ConfettiCelebration
        open={Boolean(activeCelebration)}
        kind={activeCelebration?.kind}
        subtitle={activeCelebration?.subtitle}
        onClose={() => setActiveCelebration(null)}
      />

      <NotificationsDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        recipientRole="child"
        childId={authenticatedChildId}
      />
    </div>
  );
}
