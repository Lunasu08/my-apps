import { useMemo, useState } from 'react';
import { Bell, Check, CheckCheck, X } from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { formatDateTimeMN } from '@/src/utils/format';
import { useData } from '@/src/context/DataContext';
import type { NotificationItem } from '@/src/types/domain';
import { Button } from '@/src/components/ui/Button';
import { EmptyState } from '@/src/components/ui/StateFeedback';

type NotificationFilter = 'all' | 'unread' | 'read';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  recipientRole: 'parent' | 'child';
  childId?: string | null;
}

export function filterNotificationsForRecipient(
  notifications: readonly NotificationItem[],
  recipientRole: 'parent' | 'child',
  childId?: string | null,
): NotificationItem[] {
  return [...notifications]
    .filter((n) => {
      if (n.recipientRole !== recipientRole) return false;
      if (recipientRole === 'child') {
        if (!childId) return false;
        return n.recipientChildId === childId || n.recipientChildId === null;
      }
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function NotificationsDrawer({
  open,
  onClose,
  recipientRole,
  childId = null,
}: NotificationsDrawerProps) {
  const { adapter, snapshot } = useData();
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const scoped = useMemo(() => {
    if (!snapshot) return [];
    return filterNotificationsForRecipient(
      snapshot.notifications,
      recipientRole,
      childId,
    );
  }, [snapshot, recipientRole, childId]);

  const unreadCount = useMemo(
    () => scoped.filter((n) => !n.isRead).length,
    [scoped],
  );

  const visibleItems = useMemo(() => {
    if (filter === 'unread') return scoped.filter((n) => !n.isRead);
    if (filter === 'read') return scoped.filter((n) => n.isRead);
    return scoped;
  }, [scoped, filter]);

  if (!open) return null;

  const handleMarkRead = async (notificationId: string) => {
    setMarkingId(notificationId);
    try {
      await adapter.markNotificationRead(notificationId);
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setIsMarkingAll(true);
    try {
      await adapter.markAllNotificationsRead({
        recipientRole,
        childId: childId ?? undefined,
      });
    } finally {
      setIsMarkingAll(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-dialog-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Bell
                className="h-5 w-5 text-teal-700 dark:text-teal-400 shrink-0"
                aria-hidden="true"
              />
              <h2
                id="notifications-dialog-title"
                className="font-display text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate"
              >
                {mn.notifications.title}
              </h2>
              {unreadCount > 0 && (
                <span className="font-mono tabular-nums text-xs font-bold text-amber-700 dark:text-amber-300">
                  ({unreadCount})
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {mn.notifications.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={mn.common.close}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="flex items-center gap-1.5">
            {(
              [
                ['all', mn.notifications.filterAll],
                ['unread', mn.notifications.filterUnread],
                ['read', mn.notifications.filterRead],
              ] as const
            ).map(([key, label]) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  aria-pressed={active}
                  className={[
                    'min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    active
                      ? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950'
                      : 'bg-white text-slate-700 border border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700',
                  ].join(' ')}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleMarkAllRead()}
              disabled={isMarkingAll}
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              <span>{mn.notifications.markAllReadButton}</span>
            </Button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {visibleItems.length === 0 ? (
            <EmptyState
              title={
                filter === 'unread'
                  ? mn.notifications.emptyUnreadTitle
                  : mn.notifications.emptyTitle
              }
              description={mn.notifications.emptyDesc}
              icon={<Bell className="h-5 w-5" aria-hidden="true" />}
            />
          ) : (
            visibleItems.map((item) => (
              <div
                key={item.id}
                className={[
                  'rounded-2xl border p-4 transition-colors',
                  item.isRead
                    ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                    : 'border-amber-300 bg-amber-50/70 dark:border-amber-700/60 dark:bg-amber-950/20',
                ].join(' ')}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!item.isRead && (
                        <span
                          aria-hidden="true"
                          className="inline-block h-2 w-2 rounded-full bg-amber-500 shrink-0"
                        />
                      )}
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </h3>
                      <span
                        className={[
                          'text-[11px] font-semibold',
                          item.isRead
                            ? 'text-slate-500 dark:text-slate-400'
                            : 'text-amber-800 dark:text-amber-300',
                        ].join(' ')}
                      >
                        {item.isRead
                          ? mn.notifications.readLabel
                          : mn.notifications.unreadLabel}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 break-words">
                      {item.body}
                    </p>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {formatDateTimeMN(item.createdAt)}
                    </div>
                  </div>

                  {!item.isRead && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={markingId === item.id}
                      onClick={() => void handleMarkRead(item.id)}
                      aria-label={mn.notifications.markReadButton}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">
                        {mn.notifications.markReadButton}
                      </span>
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
