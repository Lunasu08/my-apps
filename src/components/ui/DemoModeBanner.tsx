import { useState } from 'react';
import { CalendarCheck2, Download, RotateCcw, WifiOff } from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { formatTimeMN } from '@/src/utils/format';
import { downloadProjectArchive } from '@/src/utils/downloadArchive';
import { useData } from '@/src/context/DataContext';
import { Button } from '@/src/components/ui/Button';

export function DemoModeBanner() {
  const {
    adapter,
    snapshot,
    demoOfflineMode,
    setDemoOfflineMode,
    isResetting,
    lastResetAt,
    resetDemoData,
  } = useData();
  const [isTogglingSat, setIsTogglingSat] = useState(false);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);

  if (adapter.mode !== 'demo' && !snapshot?.isDemo) {
    return null;
  }

  const isSatSimulated = Boolean(snapshot?.family.demoSimulateSaturday);

  const handleToggleSaturday = async () => {
    setIsTogglingSat(true);
    try {
      await adapter.setDemoSaturdayMode(!isSatSimulated);
    } finally {
      setIsTogglingSat(false);
    }
  };

  const handleDownloadArchive = async () => {
    setIsDownloadingZip(true);
    try {
      await downloadProjectArchive();
    } finally {
      setIsDownloadingZip(false);
    }
  };

  return (
    <div
      role="region"
      aria-label={mn.demo.bannerLabel}
      className="border-b border-amber-200/80 bg-amber-50/70 dark:border-slate-800 dark:bg-slate-900/70"
    >
      <div className="mx-auto max-w-6xl px-3 sm:px-6 lg:px-8 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
          <span className="font-bold text-amber-800 dark:text-amber-300">
            {mn.app.demoNotice}
          </span>
          <span aria-hidden="true" className="text-slate-400">
            ·
          </span>
          {snapshot ? (
            <>
              <span>{snapshot.family.name}</span>
              <span aria-hidden="true" className="text-slate-400">
                ·
              </span>
              <span className="tabular-nums text-slate-600 dark:text-slate-400">
                {snapshot.children.length} {mn.demo.childrenCountLabel}
              </span>
              {isSatSimulated ? (
                <>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span className="font-semibold text-teal-700 dark:text-teal-300">
                    {mn.demo.simulateSaturdayActive}
                  </span>
                </>
              ) : null}
              {demoOfflineMode ? (
                <>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span className="font-semibold text-red-700 dark:text-red-300">
                    {mn.demo.simulateOfflineActive}
                  </span>
                </>
              ) : null}
              {lastResetAt ? (
                <>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span className="text-teal-700 dark:text-teal-400 font-medium tabular-nums">
                    {mn.demo.resetSuccessPrefix} ({formatTimeMN(lastResetAt)})
                  </span>
                </>
              ) : null}
            </>
          ) : (
            <span>{mn.common.loading}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant={isSatSimulated ? 'primary' : 'outline'}
            size="sm"
            onClick={() => void handleToggleSaturday()}
            disabled={isTogglingSat || !snapshot}
            aria-pressed={isSatSimulated}
          >
            <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isSatSimulated
                ? `${mn.demo.simulateSaturdayButton} (${mn.demo.simulateSaturdayActive})`
                : mn.demo.simulateSaturdayButton}
            </span>
          </Button>
          <Button
            variant={demoOfflineMode ? 'danger' : 'outline'}
            size="sm"
            onClick={() => setDemoOfflineMode(!demoOfflineMode)}
            aria-pressed={demoOfflineMode}
          >
            <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{mn.demo.simulateOfflineButton}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void resetDemoData()}
            disabled={isResetting}
            aria-label={mn.demo.resetButton}
          >
            <RotateCcw
              className={`h-3.5 w-3.5 ${isResetting ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {isResetting ? mn.common.loading : mn.demo.resetButton}
            </span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void handleDownloadArchive()}
            disabled={isDownloadingZip}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isDownloadingZip
                ? mn.common.loading
                : mn.pwa.archiveDownloadButton}
            </span>
          </Button>
        </div>
      </div>
    </div>
  );
}
