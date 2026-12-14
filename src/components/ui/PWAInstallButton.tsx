import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';
import { Button } from '@/src/components/ui/Button';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label={mn.pwa.installAriaLabel}
        title={mn.pwa.installButton}
        className="min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">{mn.pwa.installButton}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label={mn.pwa.installAriaLabel}
          title={mn.pwa.iosGuideButton}
          className="min-h-[34px] px-2.5 py-1 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:hover:bg-teal-900/60 text-teal-800 dark:text-teal-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Share className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">{mn.pwa.iosGuideButton}</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-ios-guide-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          >
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-2">
                <h2
                  id="pwa-ios-guide-title"
                  className="font-display text-lg font-extrabold text-slate-900 dark:text-slate-100"
                >
                  {mn.pwa.iosGuideTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={mn.common.close}
                  className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                <li>{mn.pwa.iosGuideStep1}</li>
                <li>{mn.pwa.iosGuideStep2}</li>
                <li>{mn.pwa.iosGuideStep3}</li>
              </ol>
              <Button
                variant="outline"
                onClick={() => setShowIOSGuide(false)}
                className="w-full"
              >
                {mn.common.close}
              </Button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
