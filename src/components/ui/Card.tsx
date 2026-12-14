import React from 'react';

export type CardTone = 'default' | 'warm' | 'subtle';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: CardTone;
  interactive?: boolean;
}

const TONE_CLASSES: Record<CardTone, string> = {
  default:
    'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100',
  warm:
    'bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-800 text-slate-900 dark:text-slate-100',
  subtle:
    'bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 text-slate-900 dark:text-slate-100',
};

export function Card({
  tone = 'default',
  interactive = false,
  className = '',
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={[
        'rounded-2xl p-5 sm:p-6',
        TONE_CLASSES[tone],
        interactive
          ? 'transition-transform duration-150 ease-out hover:-translate-y-0.5 cursor-pointer'
          : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className = '',
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`space-y-1.5 ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function CardTitle({
  className = '',
  children,
  ...rest
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={`font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 ${className}`}
      {...rest}
    >
      {children}
    </h2>
  );
}

export function CardDescription({
  className = '',
  children,
  ...rest
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={`text-sm leading-relaxed text-slate-600 dark:text-slate-400 ${className}`}
      {...rest}
    >
      {children}
    </p>
  );
}
