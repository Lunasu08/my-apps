import { useState } from 'react';
import { ArrowLeft, Delete, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { formatTimeMN } from '@/src/utils/format';
import { getLevelTitle } from '@/src/data/seedCatalog';
import { useData } from '@/src/context/DataContext';
import type { ChildProfile } from '@/src/types/domain';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';
import { DecoratedAvatar } from '@/src/components/ui/DecoratedAvatar';

interface ChildSelectPinScreenProps {
  activeChildId: string | null;
  onAuthenticated: (childId: string) => void;
}

const PIN_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function ChildSelectPinScreen({
  activeChildId,
  onAuthenticated,
}: ChildSelectPinScreenProps) {
  const { adapter, snapshot } = useData();
  const [selectedChild, setSelectedChild] = useState<ChildProfile | null>(
    () =>
      snapshot?.children.find((c) => c.id === activeChildId) ?? null,
  );
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [showParentAssist, setShowParentAssist] = useState(false);

  if (!snapshot) {
    return (
      <Card tone="warm">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.common.loading}
        </p>
      </Card>
    );
  }

  const children = snapshot.children;
  if (children.length === 0) {
    return (
      <Card tone="warm">
        <CardHeader>
          <CardTitle>{mn.childUI.selectScreen.noChildrenTitle}</CardTitle>
          <CardDescription>
            {mn.childUI.selectScreen.noChildrenDesc}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const handleSelectProfile = (child: ChildProfile) => {
    setSelectedChild(child);
    setPin('');
    setErrorMsg(null);
    setLockedUntil(
      child.pinLockedUntil && new Date(child.pinLockedUntil).getTime() > Date.now()
        ? child.pinLockedUntil
        : null,
    );
    setShowParentAssist(false);
  };

  const handleDigit = (digit: string) => {
    if (pin.length >= 4 || isVerifying) return;
    const nextPin = `${pin}${digit}`;
    setPin(nextPin);
    setErrorMsg(null);
    if (nextPin.length === 4 && selectedChild) {
      void verifyPin(selectedChild.id, nextPin);
    }
  };

  const verifyPin = async (childId: string, candidatePin: string) => {
    setIsVerifying(true);
    setErrorMsg(null);
    try {
      const result = await adapter.verifyChildPin(childId, candidatePin);
      if (result.success) {
        onAuthenticated(childId);
        return;
      }
      setPin('');
      if (result.lockedUntil) {
        setLockedUntil(result.lockedUntil);
        setErrorMsg(mn.childUI.selectScreen.pinLockedTitle);
      } else {
        setErrorMsg(
          `${mn.childUI.selectScreen.pinWrong} ${mn.childUI.selectScreen.pinRemainingPrefix} ${result.remainingAttempts}`,
        );
      }
    } catch {
      setErrorMsg(mn.common.unknownError);
      setPin('');
    } finally {
      setIsVerifying(false);
    }
  };

  if (!selectedChild) {
    return (
      <div className="space-y-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
            {mn.childUI.selectScreen.title}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
            {mn.childUI.selectScreen.subtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {children.map((child) => {
            const isLocked =
              Boolean(child.pinLockedUntil) &&
              new Date(child.pinLockedUntil!).getTime() > Date.now();
            return (
              <Card
                key={child.id}
                tone="warm"
                interactive
                className="flex items-center justify-between gap-4"
                onClick={() => handleSelectProfile(child)}
              >
                <div className="flex items-center gap-4 min-w-0">
                  <DecoratedAvatar
                    avatarEmoji={child.avatarEmoji}
                    equippedItems={child.equippedAvatarItems}
                    size="md"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="font-display text-xl font-extrabold text-slate-900 dark:text-slate-100 truncate">
                      {child.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <span>{getLevelTitle(child.level)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {child.totalStars} {mn.childUI.home.starsUnit}
                      </span>
                    </div>
                    {isLocked ? (
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{mn.childUI.selectScreen.pinLockedTitle}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
                <Button
                  variant="warm"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectProfile(child);
                  }}
                >
                  {mn.auth.login}
                </Button>
              </Card>
            );
          })}
        </div>

        {snapshot.isDemo ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {mn.childUI.selectScreen.demoPinHint}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto space-y-6">
      <button
        type="button"
        onClick={() => setSelectedChild(null)}
        className="min-h-[44px] inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100 cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>{mn.common.back}</span>
      </button>

      <Card tone="warm" className="space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <DecoratedAvatar
            avatarEmoji={selectedChild.avatarEmoji}
            equippedItems={selectedChild.equippedAvatarItems}
            size="lg"
          />
          <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {selectedChild.name}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {mn.childUI.selectScreen.pinTitle}
          </p>
        </div>

        <div
          aria-label={mn.auth.enterPin}
          className="flex items-center justify-center gap-3"
        >
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < pin.length;
            return (
              <div
                key={idx}
                className={[
                  'flex h-12 w-12 items-center justify-center rounded-2xl border text-xl font-bold tabular-nums transition-colors',
                  filled
                    ? 'border-amber-500 bg-amber-100 text-amber-900 dark:border-amber-400 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'border-slate-300 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-800/60',
                ].join(' ')}
              >
                {filled ? '●' : ''}
              </div>
            );
          })}
        </div>

        {lockedUntil ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 space-y-1"
          >
            <div className="font-bold flex items-center gap-1.5">
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{mn.childUI.selectScreen.pinLockedTitle}</span>
            </div>
            <p>
              {mn.childUI.selectScreen.pinLockedDesc} ({formatTimeMN(lockedUntil)})
            </p>
          </div>
        ) : errorMsg ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-3 text-center text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            {errorMsg}
          </div>
        ) : null}

        <div className="grid grid-cols-3 gap-2.5">
          {PIN_DIGITS.map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={Boolean(lockedUntil) || isVerifying}
              onClick={() => handleDigit(digit)}
              className="min-h-[52px] rounded-2xl border border-slate-200 bg-slate-50 font-display text-xl font-extrabold text-slate-900 hover:bg-amber-100 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-40 tabular-nums"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            disabled={isVerifying || pin.length === 0}
            onClick={() => {
              setPin('');
              setErrorMsg(null);
            }}
            className="min-h-[52px] rounded-2xl border border-slate-200 bg-transparent text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
          >
            {mn.childUI.selectScreen.pinClear}
          </button>
          <button
            type="button"
            disabled={Boolean(lockedUntil) || isVerifying}
            onClick={() => handleDigit('0')}
            className="min-h-[52px] rounded-2xl border border-slate-200 bg-slate-50 font-display text-xl font-extrabold text-slate-900 hover:bg-amber-100 active:scale-[0.97] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-40 tabular-nums"
          >
            0
          </button>
          <button
            type="button"
            disabled={isVerifying || pin.length === 0}
            aria-label={mn.childUI.selectScreen.pinBackspace}
            onClick={() => setPin((prev) => prev.slice(0, -1))}
            className="min-h-[52px] flex items-center justify-center rounded-2xl border border-slate-200 bg-transparent text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
          >
            <Delete className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
          {!showParentAssist ? (
            <button
              type="button"
              onClick={() => setShowParentAssist(true)}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 text-xs font-semibold text-teal-700 hover:text-teal-800 dark:text-teal-400 dark:hover:text-teal-300 cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{mn.childUI.selectScreen.parentAssistButton}</span>
            </button>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-3 bg-slate-50 dark:bg-slate-800/50">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {mn.childUI.selectScreen.parentAssistConfirmTitle}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {mn.childUI.selectScreen.parentAssistConfirmDesc}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  fullWidth
                  onClick={() => onAuthenticated(selectedChild.id)}
                >
                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                  <span>{mn.common.confirm}</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowParentAssist(false)}
                >
                  {mn.common.cancel}
                </Button>
              </div>
            </div>
          )}

          {snapshot.isDemo ? (
            <p className="text-center text-xs text-slate-500 dark:text-slate-400">
              {mn.childUI.selectScreen.demoPinHint}
            </p>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
