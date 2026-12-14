import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  FileText,
  HandCoins,
  LayoutDashboard,
  Lock,
  Settings,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { useData } from '@/src/context/DataContext';
import { evaluateSubscriptionEntitlement } from '@/src/domain';
import type { ParentScreenId } from '@/src/types/navigation';
import type { FamilyMemberRole } from '@/src/types/domain';
import { Button } from '@/src/components/ui/Button';
import { EmptyScreenShell } from '@/src/components/ui/EmptyScreenShell';
import {
  NotificationsDrawer,
  filterNotificationsForRecipient,
} from '@/src/components/ui/NotificationsDrawer';
import { ErrorState, LoadingState } from '@/src/components/ui/StateFeedback';
import {
  ParentPinLockScreen,
  type AuthenticatedParentMember,
} from '@/src/components/parent/ParentPinLockScreen';
import { ParentHomeScreen } from '@/src/components/parent/ParentHomeScreen';
import {
  ParentReviewsScreen,
  type ParentReviewTab,
} from '@/src/components/parent/ParentReviewsScreen';
import { ParentTasksScreen } from '@/src/components/parent/ParentTasksScreen';
import { ParentRequestsScreen } from '@/src/components/parent/ParentRequestsScreen';
import { ParentReportsScreen } from '@/src/components/parent/ParentReportsScreen';
import { ParentSettingsScreen } from '@/src/components/parent/ParentSettingsScreen';
import { ParentAccountScreen } from '@/src/components/parent/ParentAccountScreen';
import { ParentBillingScreen } from '@/src/components/parent/ParentBillingScreen';
import { ParentAdminScreen } from '@/src/components/parent/ParentAdminScreen';
import { ParentLegalScreen } from '@/src/components/parent/ParentLegalScreen';
import { ReadOnlyBanner } from '@/src/components/ui/ReadOnlyBanner';

const PARENT_IDLE_LOCK_MS = 5 * 60 * 1000;

interface ParentShellProps {
  activeScreen: ParentScreenId;
  onSelectScreen: (screen: ParentScreenId) => void;
}

interface ParentNavItem {
  id: ParentScreenId;
  label: string;
  icon: React.ReactNode;
  primaryMobile?: boolean;
  count?: number;
}

function getRoleDisplayLabel(role: FamilyMemberRole): string {
  if (role === 'owner') return mn.parentUI.roles.owner;
  if (role === 'guardian') return mn.parentUI.roles.guardian;
  return mn.parentUI.roles.viewer;
}

export function ParentShell({
  activeScreen,
  onSelectScreen,
}: ParentShellProps) {
  const { snapshot, isLoading, error, reload } = useData();
  const [authenticatedMember, setAuthenticatedMember] =
    useState<AuthenticatedParentMember | null>(null);
  const [autoLockedNotice, setAutoLockedNotice] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [reviewTab, setReviewTab] = useState<ParentReviewTab>('queue');
  const [focusSubmissionId, setFocusSubmissionId] = useState<string | null>(
    null,
  );

  const lastActivityRef = useRef<number>(Date.now());

  const markActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
  }, []);

  useEffect(() => {
    if (!authenticatedMember) return;
    lastActivityRef.current = Date.now();

    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'mousemove',
      'touchstart',
      'scroll',
    ];
    for (const ev of events) {
      window.addEventListener(ev, markActivity, { passive: true });
    }

    const checkIdle = () => {
      if (Date.now() - lastActivityRef.current >= PARENT_IDLE_LOCK_MS) {
        setAuthenticatedMember(null);
        setAutoLockedNotice(true);
      }
    };

    const intervalId = window.setInterval(checkIdle, 5_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkIdle();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, markActivity);
      }
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [authenticatedMember, markActivity]);

  const pendingReviewCount = snapshot
    ? snapshot.submissions.filter((s) => s.status === 'pending').length
    : 0;
  const openCashCount = snapshot
    ? snapshot.cashRequests.filter(
        (r) =>
          r.status === 'pending' ||
          r.status === 'approved' ||
          r.status === 'disputed',
      ).length +
      snapshot.wishes.filter(
        (w) => w.status === 'awaiting_price' || w.status === 'requested',
      ).length +
      snapshot.nonCashRewards.filter((r) => r.status === 'requested').length
    : 0;

  const navItems: ParentNavItem[] = [
    {
      id: 'parent_home',
      label: mn.nav.parent.home,
      icon: <LayoutDashboard className="h-5 w-5" aria-hidden="true" />,
      primaryMobile: true,
    },
    {
      id: 'parent_tasks',
      label: mn.nav.parent.tasks,
      icon: <ClipboardList className="h-5 w-5" aria-hidden="true" />,
      primaryMobile: true,
    },
    {
      id: 'parent_reviews',
      label: mn.nav.parent.reviews,
      icon: <CheckCircle2 className="h-5 w-5" aria-hidden="true" />,
      primaryMobile: true,
      count: pendingReviewCount > 0 ? pendingReviewCount : undefined,
    },
    {
      id: 'parent_requests',
      label: mn.nav.parent.requests,
      icon: <HandCoins className="h-5 w-5" aria-hidden="true" />,
      primaryMobile: true,
      count: openCashCount > 0 ? openCashCount : undefined,
    },
    {
      id: 'parent_reports',
      label: mn.nav.parent.reports,
      icon: <BarChart3 className="h-5 w-5" aria-hidden="true" />,
    },
    {
      id: 'parent_settings',
      label: mn.nav.parent.settings,
      icon: <Settings className="h-5 w-5" aria-hidden="true" />,
      primaryMobile: true,
    },
    {
      id: 'parent_billing',
      label: mn.nav.parent.billing,
      icon: <CreditCard className="h-5 w-5" aria-hidden="true" />,
    },
    {
      id: 'parent_admin',
      label: mn.nav.parent.admin,
      icon: <Shield className="h-5 w-5" aria-hidden="true" />,
    },
    {
      id: 'parent_legal',
      label: mn.nav.parent.legal,
      icon: <FileText className="h-5 w-5" aria-hidden="true" />,
    },
    {
      id: 'parent_auth',
      label: mn.nav.parent.auth,
      icon: <ShieldCheck className="h-5 w-5" aria-hidden="true" />,
    },
  ];

  const mobileTabs = navItems.filter((item) => item.primaryMobile);
  const secondaryTabs = navItems.filter((item) => !item.primaryMobile);
  const activeItem =
    navItems.find((item) => item.id === activeScreen) ?? navItems[0];

  const handleOpenReviews = (
    tab: ParentReviewTab = 'queue',
    submissionId: string | null = null,
  ) => {
    setReviewTab(tab);
    setFocusSubmissionId(submissionId);
    onSelectScreen('parent_reviews');
  };

  const unreadNotificationsCount = snapshot
    ? filterNotificationsForRecipient(snapshot.notifications, 'parent').filter(
        (n) => !n.isRead,
      ).length
    : 0;

  if (isLoading && !snapshot) {
    return (
      <div className="min-h-[calc(100vh-3rem)] overflow-x-hidden bg-[var(--bg-canvas)] transition-colors duration-150">
        <div className="mx-auto max-w-6xl px-3 sm:px-6 lg:px-8 py-8">
          <LoadingState />
        </div>
      </div>
    );
  }

  if (error && !snapshot) {
    return (
      <div className="min-h-[calc(100vh-3rem)] overflow-x-hidden bg-[var(--bg-canvas)] transition-colors duration-150">
        <div className="mx-auto max-w-6xl px-3 sm:px-6 lg:px-8 py-8">
          <ErrorState message={error} onRetry={() => void reload()} />
        </div>
      </div>
    );
  }

  if (!authenticatedMember) {
    return (
      <div className="min-h-[calc(100vh-3rem)] overflow-x-hidden bg-[var(--bg-canvas)] transition-colors duration-150">
        <div className="mx-auto max-w-6xl px-3 sm:px-6 lg:px-8 py-8">
          <ParentPinLockScreen
            autoLockedNotice={autoLockedNotice}
            onUnlock={(member) => {
              setAuthenticatedMember(member);
              setAutoLockedNotice(false);
            }}
          />
        </div>
      </div>
    );
  }

  const renderScreen = () => {
    switch (activeScreen) {
      case 'parent_home':
        return (
          <ParentHomeScreen
            activeMember={authenticatedMember}
            onOpenReviews={(tab, submissionId) =>
              handleOpenReviews(tab ?? 'queue', submissionId ?? null)
            }
            onOpenTasks={() => onSelectScreen('parent_tasks')}
          />
        );
      case 'parent_reviews':
        return (
          <ParentReviewsScreen
            activeMember={authenticatedMember}
            initialTab={reviewTab}
            focusSubmissionId={focusSubmissionId}
          />
        );
      case 'parent_tasks':
        return <ParentTasksScreen activeMember={authenticatedMember} />;
      case 'parent_requests':
        return <ParentRequestsScreen activeMember={authenticatedMember} />;
      case 'parent_reports':
        return <ParentReportsScreen />;
      case 'parent_settings':
        return <ParentSettingsScreen activeMember={authenticatedMember} />;
      case 'parent_billing':
        return (
          <ParentBillingScreen
            activeMember={authenticatedMember}
            onOpenAdmin={() => onSelectScreen('parent_admin')}
            onOpenLegal={() => onSelectScreen('parent_legal')}
          />
        );
      case 'parent_admin':
        return <ParentAdminScreen activeMember={authenticatedMember} />;
      case 'parent_legal':
        return <ParentLegalScreen />;
      case 'parent_auth':
        return <ParentAccountScreen activeMember={authenticatedMember} />;
      default:
        return (
          <EmptyScreenShell
            screenId={activeScreen}
            icon={activeItem.icon}
            tone="default"
          />
        );
    }
  };

  return (
    <div className="min-h-[calc(100vh-3rem)] overflow-x-hidden bg-[var(--bg-canvas)] transition-colors duration-150">
      <div className="mx-auto max-w-6xl px-3 sm:px-6 lg:px-8 py-5 sm:py-6 pb-24 lg:pb-10">
        <div className="lg:grid lg:grid-cols-[248px_1fr] lg:gap-8">
          <aside
            aria-label={mn.app.parentPortal}
            className="hidden lg:block space-y-1"
          >
            <div className="px-3 pb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              {mn.app.parentPortal}
            </div>
            <nav className="space-y-1">
              {navItems.map((item) => {
                const isActive = item.id === activeScreen;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'parent_reviews') {
                        setFocusSubmissionId(null);
                      }
                      onSelectScreen(item.id);
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={[
                      'w-full min-h-[44px] flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-left transition-colors cursor-pointer whitespace-nowrap',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:focus-visible:outline-teal-400',
                      isActive
                        ? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950'
                        : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800',
                    ].join(' ')}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span
                        className={[
                          'font-mono tabular-nums text-xs font-bold',
                          isActive
                            ? 'text-white dark:text-slate-950'
                            : 'text-amber-700 dark:text-amber-300',
                        ].join(' ')}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>

          <main className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5">
              <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {authenticatedMember.displayName}
                </span>{' '}
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>{' '}
                <span className="font-semibold text-teal-700 dark:text-teal-300">
                  {getRoleDisplayLabel(authenticatedMember.role)}
                </span>{' '}
                <span
                  aria-hidden="true"
                  className="hidden sm:inline text-slate-400"
                >
                  ·
                </span>{' '}
                <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
                  {mn.parentUI.lock.autoLockTimerNote}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setNotificationsOpen(true)}
                  aria-label={mn.notifications.buttonLabel}
                >
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{mn.notifications.buttonLabel}</span>
                  {unreadNotificationsCount > 0 && (
                    <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">
                      ({unreadNotificationsCount})
                    </span>
                  )}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setAuthenticatedMember(null);
                    setAutoLockedNotice(false);
                  }}
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{mn.parentUI.lock.lockNowButton}</span>
                </Button>
              </div>
            </div>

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
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:focus-visible:outline-teal-400',
                      isActive
                        ? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950'
                        : 'bg-white text-slate-700 border border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800',
                    ].join(' ')}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {snapshot && (
              <ReadOnlyBanner
                portal="parent"
                entitlement={evaluateSubscriptionEntitlement(
                  snapshot.subscription,
                )}
                onOpenBilling={() => onSelectScreen('parent_billing')}
              />
            )}

            {renderScreen()}
          </main>
        </div>
      </div>

      <nav
        aria-label={mn.app.parentPortal}
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800"
      >
        <div className="grid grid-cols-5 h-full max-w-lg mx-auto">
          {mobileTabs.map((item) => {
            const isActive = item.id === activeScreen;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'parent_reviews') {
                    setFocusSubmissionId(null);
                  }
                  onSelectScreen(item.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                className={[
                  'flex flex-col items-center justify-center gap-0.5 px-1 min-h-[44px] transition-colors cursor-pointer',
                  'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-teal-600',
                  isActive
                    ? 'text-teal-700 dark:text-teal-400 font-bold'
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

      <NotificationsDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        recipientRole="parent"
      />
    </div>
  );
}
