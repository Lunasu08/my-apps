import React from 'react';
import { mn } from '@/src/i18n/mn';
import type { ScreenId } from '@/src/types/navigation';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';

interface EmptyScreenShellProps {
  screenId: ScreenId;
  icon: React.ReactNode;
  tone?: 'default' | 'warm';
  footerSlot?: React.ReactNode;
}

export function EmptyScreenShell({
  screenId,
  icon,
  tone = 'default',
  footerSlot,
}: EmptyScreenShellProps) {
  const meta = mn.screens[screenId];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>{meta.section}</span>
          <span aria-hidden="true">·</span>
          <span>{mn.common.shellNoticeLabel}</span>
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
          {meta.title}
        </h1>
        <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400">
          {meta.description}
        </p>
      </div>

      <Card tone={tone}>
        <CardHeader>
          <div className="flex items-start gap-4">
            <div
              className={[
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
                tone === 'warm'
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                  : 'bg-teal-50 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300',
              ].join(' ')}
            >
              {icon}
            </div>
            <div className="space-y-1">
              <CardTitle>{mn.common.plannedFeaturesTitle}</CardTitle>
              <CardDescription>{mn.common.shellNoticeBody}</CardDescription>
            </div>
          </div>
        </CardHeader>

        <ul className="mt-5 divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
          {meta.items.map((item, idx) => (
            <li
              key={item}
              className="flex items-baseline gap-3 py-3 text-sm text-slate-700 dark:text-slate-300"
            >
              <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                {String(idx + 1).padStart(2, '0')}.
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </Card>

      {footerSlot}
    </div>
  );
}
