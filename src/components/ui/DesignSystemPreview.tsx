import { useState } from 'react';
import { mn } from '@/src/i18n/mn';
import { formatDateMN, formatMoneyMNT, formatTimeMN } from '@/src/utils/format';
import { useTheme } from '@/src/context/ThemeContext';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';

const SAMPLE_TIMESTAMP = '2026-12-04T12:45:00Z'; // Asia/Ulaanbaatar: 2026-12-04 20:45 (Баасан)
const SAMPLE_AMOUNT = 1250;

export function DesignSystemPreview() {
  const { theme, toggleTheme } = useTheme();
  const [clickedLabel, setClickedLabel] = useState<string | null>(null);

  const handleSampleAction = (label: string) => {
    setClickedLabel(label);
  };

  return (
    <section
      aria-label={mn.designSystem.heading}
      className="space-y-6 pt-2 border-t border-slate-200 dark:border-slate-800"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            {mn.designSystem.heading}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {mn.designSystem.subheading}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={toggleTheme}
          aria-label={mn.theme.toggleAriaLabel}
        >
          {theme === 'light' ? mn.theme.dark : mn.theme.light}
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>{mn.designSystem.formattersLabel}</CardTitle>
            <CardDescription>{mn.time.timezone}</CardDescription>
          </CardHeader>
          <dl className="mt-4 divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">
                {mn.designSystem.dateLabel}
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                {formatDateMN(SAMPLE_TIMESTAMP)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">
                {mn.designSystem.timeLabel}
              </dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {formatTimeMN(SAMPLE_TIMESTAMP)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">
                {mn.designSystem.moneyLabel}
              </dt>
              <dd className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                {formatMoneyMNT(SAMPLE_AMOUNT)}
              </dd>
            </div>
          </dl>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{mn.designSystem.typographyLabel}</CardTitle>
            <CardDescription>{mn.app.tagline}</CardDescription>
          </CardHeader>
          <div className="mt-4 space-y-2.5">
            <p className="font-display text-base font-extrabold text-slate-900 dark:text-slate-100">
              {mn.designSystem.displayFontSample}
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {mn.designSystem.bodyFontSample}
            </p>
            <p className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
              {mn.designSystem.monoFontSample}
            </p>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{mn.designSystem.buttonsLabel}</CardTitle>
          <CardDescription>
            {clickedLabel
              ? `${clickedLabel} · ${mn.common.successDefault}`
              : mn.common.realMoneyNotice}
          </CardDescription>
        </CardHeader>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            onClick={() => handleSampleAction(mn.designSystem.btnPrimary)}
          >
            {mn.designSystem.btnPrimary}
          </Button>
          <Button
            variant="warm"
            size="child"
            onClick={() => handleSampleAction(mn.designSystem.btnWarm)}
          >
            {mn.designSystem.btnWarm}
          </Button>
          <Button
            variant="secondary"
            onClick={() => handleSampleAction(mn.designSystem.btnSecondary)}
          >
            {mn.designSystem.btnSecondary}
          </Button>
          <Button
            variant="outline"
            onClick={() => handleSampleAction(mn.designSystem.btnOutline)}
          >
            {mn.designSystem.btnOutline}
          </Button>
          <Button
            variant="danger"
            onClick={() => handleSampleAction(mn.designSystem.btnDanger)}
          >
            {mn.designSystem.btnDanger}
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card tone="default">
          <CardHeader>
            <CardTitle>{mn.designSystem.cardStandardTitle}</CardTitle>
            <CardDescription>{mn.designSystem.cardStandardBody}</CardDescription>
          </CardHeader>
        </Card>
        <Card tone="warm">
          <CardHeader>
            <CardTitle>{mn.designSystem.cardWarmTitle}</CardTitle>
            <CardDescription>{mn.designSystem.cardWarmBody}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    </section>
  );
}
