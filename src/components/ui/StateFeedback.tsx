import React from 'react';
import {
  AlertTriangle,
  Inbox,
  Loader2,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { Button } from '@/src/components/ui/Button';
import { Card } from '@/src/components/ui/Card';

export function LoadingState({
  label = mn.common.loading,
  tone = 'default',
}: {
  label?: string;
  tone?: 'default' | 'warm';
}) {
  return (
    <Card tone={tone}>
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center justify-center gap-3 py-8 text-center"
      >
        <Loader2
          className="h-7 w-7 animate-spin text-teal-600 dark:text-teal-400"
          aria-hidden="true"
        />
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          {label}
        </p>
      </div>
    </Card>
  );
}

export function ErrorState({
  title = mn.common.errorTitle,
  message = mn.common.unknownError,
  onRetry,
  tone = 'default',
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  tone?: 'default' | 'warm';
}) {
  return (
    <Card tone={tone}>
      <div
        role="alert"
        className="flex flex-col items-center justify-center gap-3 py-8 text-center"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="space-y-1 max-w-md">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            {title}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">{message}</p>
        </div>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{mn.common.retry}</span>
          </Button>
        )}
      </div>
    </Card>
  );
}

export function EmptyState({
  title = mn.common.emptyTitle,
  description = mn.common.emptyDescription,
  icon,
  action,
  tone = 'default',
}: {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  tone?: 'default' | 'warm';
}) {
  return (
    <Card tone={tone}>
      <div className="flex flex-col items-center justify-center gap-2.5 py-7 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {icon ?? <Inbox className="h-5 w-5" aria-hidden="true" />}
        </div>
        <div className="space-y-1 max-w-md">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {title}
          </h3>
          {description && (
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {description}
            </p>
          )}
        </div>
        {action && <div className="pt-1">{action}</div>}
      </div>
    </Card>
  );
}

export function OfflineBanner({
  onRetry,
}: {
  onRetry?: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-red-200 bg-red-50/90 dark:border-red-900/60 dark:bg-red-950/50"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-red-900 dark:text-red-200">
        <div className="flex items-center gap-2 min-w-0">
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="font-bold">{mn.common.offlineNotice}</span>
          <span className="hidden sm:inline text-red-800 dark:text-red-300">
            {mn.common.offlineHelp}
          </span>
        </div>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{mn.common.retry}</span>
          </Button>
        )}
      </div>
    </div>
  );
}
