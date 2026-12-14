import { useState } from 'react';
import { Moon, Sun, Volume2, VolumeX } from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import type {
  AppPortal,
  ChildScreenId,
  ParentScreenId,
} from '@/src/types/navigation';
import { ThemeProvider, useTheme } from '@/src/context/ThemeContext';
import { DataProvider, useData } from '@/src/context/DataContext';
import { AuthProvider, useAuth } from '@/src/context/AuthContext';
import { useSoundMute } from '@/src/utils/sound';
import { DemoModeBanner } from '@/src/components/ui/DemoModeBanner';
import { PWAInstallButton } from '@/src/components/ui/PWAInstallButton';
import { LoadingState, OfflineBanner } from '@/src/components/ui/StateFeedback';
import { ParentAuthScreen } from '@/src/components/auth/ParentAuthScreen';
import { ChildShell } from '@/src/layouts/ChildShell';
import { ParentShell } from '@/src/layouts/ParentShell';

function AppShell() {
  const { theme, toggleTheme } = useTheme();
  const { muted, toggleMuted } = useSoundMute();
  const { isOffline, reload, adapterMode } = useData();
  const { isAuthLoading, isAuthenticated, isRevokedSession, needsFamilySetup } =
    useAuth();
  const [portal, setPortal] = useState<AppPortal>('child');
  const [childScreen, setChildScreen] = useState<ChildScreenId>('child_select');
  const [parentScreen, setParentScreen] =
    useState<ParentScreenId>('parent_home');

  const requiresSupabaseAuthGate =
    adapterMode === 'supabase' &&
    (!isAuthenticated || isRevokedSession || needsFamilySetup);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-30 h-12 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="mx-auto max-w-6xl h-full px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <span className="font-display text-sm sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            {mn.app.name}
          </span>

          {!requiresSupabaseAuthGate && (
            <div
              role="group"
              aria-label={mn.app.portalSwitcherLabel}
              className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 min-w-0"
            >
              <button
                type="button"
                onClick={() => setPortal('child')}
                aria-pressed={portal === 'child'}
                className={[
                  'min-h-[32px] px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500',
                  portal === 'child'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-amber-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
                ].join(' ')}
              >
                {mn.app.switchToChild}
              </button>
              <button
                type="button"
                onClick={() => setPortal('parent')}
                aria-pressed={portal === 'parent'}
                className={[
                  'min-h-[32px] px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600',
                  portal === 'parent'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-teal-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
                ].join(' ')}
              >
                {mn.app.switchToParent}
              </button>
            </div>
          )}

          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={toggleMuted}
              aria-pressed={muted}
              aria-label={muted ? mn.sound.unmute : mn.sound.mute}
              title={muted ? mn.sound.mutedLabel : mn.sound.enabledLabel}
              className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              {muted ? (
                <VolumeX className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={mn.theme.toggleAriaLabel}
              title={theme === 'light' ? mn.theme.dark : mn.theme.light}
              className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              {theme === 'light' ? (
                <Moon className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <DemoModeBanner />
      {isOffline && <OfflineBanner onRetry={() => void reload()} />}

      {adapterMode === 'supabase' && isAuthLoading ? (
        <div className="mx-auto max-w-6xl px-3 sm:px-6 lg:px-8 py-8">
          <LoadingState />
        </div>
      ) : requiresSupabaseAuthGate ? (
        <ParentAuthScreen />
      ) : portal === 'child' ? (
        <ChildShell
          activeScreen={childScreen}
          onSelectScreen={setChildScreen}
        />
      ) : (
        <ParentShell
          activeScreen={parentScreen}
          onSelectScreen={setParentScreen}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <DataProvider>
        <AuthProvider>
          <AppShell />
        </AuthProvider>
      </DataProvider>
    </ThemeProvider>
  );
}
