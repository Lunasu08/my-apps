import React from 'react';
import { AlertTriangle, Lock, PauseCircle } from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import type { SubscriptionEntitlement } from '@/src/types/domain';
import { Button } from '@/src/components/ui/Button';

interface ReadOnlyBannerProps {
  portal: 'parent' | 'child';
  entitlement: SubscriptionEntitlement;
  onOpenBilling?: () => void;
}

export function ReadOnlyBanner({
  portal,
  entitlement,
  onOpenBilling,
}: ReadOnlyBannerProps) {
  if (portal === 'child') {
    if (!entitlement.isReadOnly) return null;
    // §18: Хүүхдийн дэлгэцэд захиалга, үнэ, төлбөрийн үг ХЭЗЭЭ Ч гарахгүй.
    return (
      <div
        role="status"
        className="rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex items-start gap-3"
      >
        <PauseCircle
          className="h-5 w-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="min-w-0 text-xs sm:text-sm text-amber-900 dark:text-amber-100 space-y-0.5">
          <div className="font-bold">{mn.billing.childReadOnlyNoticeTitle}</div>
          <p className="text-amber-800 dark:text-amber-200 leading-relaxed">
            {mn.billing.childReadOnlyNoticeBody}
          </p>
        </div>
      </div>
    );
  }

  if (entitlement.isPastDueGrace) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <AlertTriangle
            className="h-5 w-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="min-w-0 text-xs sm:text-sm text-amber-950 dark:text-amber-100 space-y-0.5">
            <div className="font-bold">{mn.billing.graceWarningTitle}</div>
            <p className="text-amber-800 dark:text-amber-200 leading-relaxed">
              {mn.billing.graceWarningBody.replace(
                '{days}',
                String(entitlement.graceDaysRemaining),
              )}
            </p>
          </div>
        </div>
        {onOpenBilling && (
          <Button variant="primary" size="sm" onClick={onOpenBilling}>
            {mn.billing.readOnlyBannerAction}
          </Button>
        )}
      </div>
    );
  }

  if (!entitlement.isReadOnly) return null;

  return (
    <div
      role="alert"
      className="rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <Lock
          className="h-5 w-5 text-rose-700 dark:text-rose-300 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="min-w-0 text-xs sm:text-sm text-rose-950 dark:text-rose-100 space-y-1">
          <div className="font-bold">{mn.billing.readOnlyBannerTitle}</div>
          <p className="text-rose-800 dark:text-rose-200 leading-relaxed">
            {entitlement.readOnlyReason ?? mn.billing.readOnlyBannerParentBody}
          </p>
        </div>
      </div>
      {onOpenBilling && (
        <Button variant="primary" size="sm" onClick={onOpenBilling}>
          {mn.billing.readOnlyBannerAction}
        </Button>
      )}
    </div>
  );
}
