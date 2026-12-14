import { Bell, BellOff, BellRing } from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { usePushNotifications } from '@/src/hooks/usePushNotifications';
import { Button } from '@/src/components/ui/Button';
import { Card } from '@/src/components/ui/Card';

export function PushNotificationCard() {
  const {
    isSupported,
    permission,
    isSubscribed,
    isBusy,
    feedback,
    errorMsg,
    enablePush,
    disablePush,
    sendLocalTestNotification,
  } = usePushNotifications();

  const statusText = !isSupported
    ? mn.pwa.pushUnsupportedNote
    : permission === 'denied'
      ? mn.pwa.pushStatusBlocked
      : isSubscribed
        ? mn.pwa.pushStatusActive
        : mn.pwa.pushStatusInactive;

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="h-10 w-10 rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 flex items-center justify-center shrink-0">
            {isSubscribed ? (
              <BellRing className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Bell className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div className="space-y-0.5">
            <h2 className="font-bold text-base text-slate-900 dark:text-slate-100">
              {mn.pwa.pushTitle}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {mn.pwa.pushSubtitle}
            </p>
          </div>
        </div>

        <span
          className={[
            'text-xs font-bold px-2.5 py-1 rounded-lg',
            isSubscribed
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
          ].join(' ')}
        >
          {statusText}
        </span>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {errorMsg}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          {feedback}
        </div>
      )}

      {permission === 'denied' && isSupported && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {mn.pwa.pushBlockedHelp}
        </p>
      )}

      {isSupported && (
        <div className="flex flex-wrap items-center gap-2">
          {!isSubscribed ? (
            <Button
              type="button"
              size="sm"
              disabled={isBusy || permission === 'denied'}
              onClick={() => void enablePush()}
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{mn.pwa.pushEnableButton}</span>
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() => void sendLocalTestNotification()}
              >
                <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{mn.pwa.pushTestButton}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() => void disablePush()}
              >
                <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{mn.pwa.pushDisableButton}</span>
              </Button>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
