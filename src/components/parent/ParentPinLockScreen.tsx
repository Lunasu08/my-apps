import { useEffect, useState } from 'react';
import {
  Delete,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { formatTimeMN } from '@/src/utils/format';
import { useData } from '@/src/context/DataContext';
import type { FamilyMemberRole } from '@/src/types/domain';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';

export interface AuthenticatedParentMember {
  userId: string;
  displayName: string;
  relationshipLabel: string;
  role: FamilyMemberRole;
}

interface ParentPinLockScreenProps {
  autoLockedNotice: boolean;
  onUnlock: (member: AuthenticatedParentMember) => void;
}

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

function getRoleLabel(role: FamilyMemberRole): string {
  if (role === 'owner') return mn.parentUI.roles.owner;
  if (role === 'guardian') return mn.parentUI.roles.guardian;
  return mn.parentUI.roles.viewer;
}

export function ParentPinLockScreen({
  autoLockedNotice,
  onUnlock,
}: ParentPinLockScreenProps) {
  const { adapter, snapshot } = useData();
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  const memberOptions: AuthenticatedParentMember[] = snapshot
    ? [
        ...snapshot.members
          .filter((m) => m.status === 'active')
          .map((m) => ({
            userId: m.userId,
            displayName: m.displayName,
            relationshipLabel: m.relationshipLabel,
            role: m.role,
          })),
        ...(snapshot.isDemo &&
        !snapshot.members.some((m) => m.userId === 'demo_user_viewer')
          ? [
              {
                userId: 'demo_user_viewer',
                displayName: mn.parentUI.lock.viewerDemoLabel,
                relationshipLabel: mn.parentUI.lock.viewerDemoRelation,
                role: 'viewer' as const,
              },
            ]
          : []),
      ]
    : [];

  useEffect(() => {
    if (!selectedUserId && memberOptions.length > 0) {
      setSelectedUserId(memberOptions[0].userId);
    }
  }, [memberOptions, selectedUserId]);

  const activeOption =
    memberOptions.find((m) => m.userId === selectedUserId) ?? memberOptions[0];

  if (!snapshot || !activeOption) {
    return (
      <Card>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.common.loading}
        </p>
      </Card>
    );
  }

  const isLockedOut = Boolean(
    lockedUntil && new Date(lockedUntil).getTime() > Date.now(),
  );

  const handleDigit = (digit: string) => {
    if (isVerifying || isLockedOut) return;
    setErrorMsg(null);
    setPin((prev) => (prev.length < 6 ? prev + digit : prev));
  };

  const handleBackspace = () => {
    if (isVerifying) return;
    setErrorMsg(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    if (isVerifying) return;
    setErrorMsg(null);
    setPin('');
  };

  const handleVerify = async () => {
    if (pin.length !== 6 || isVerifying || isLockedOut) return;
    setIsVerifying(true);
    setErrorMsg(null);
    try {
      const res = await adapter.verifyParentPin(activeOption.userId, pin);
      if (res.success) {
        setPin('');
        setLockedUntil(null);
        onUnlock(activeOption);
      } else {
        setPin('');
        if (res.lockedUntil) {
          setLockedUntil(res.lockedUntil);
          setErrorMsg(mn.parentUI.lock.pinLockedTitle);
        } else {
          setErrorMsg(
            `${mn.parentUI.lock.pinWrong} ${mn.parentUI.lock.pinRemainingPrefix} ${res.remainingAttempts}`,
          );
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : mn.common.unknownError);
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {autoLockedNotice && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{mn.parentUI.lock.autoLockedBanner}</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle>{mn.parentUI.lock.title}</CardTitle>
              <CardDescription>{mn.parentUI.lock.subtitle}</CardDescription>
            </div>
          </div>
        </CardHeader>

        <div className="mt-6 space-y-6">
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {mn.parentUI.lock.selectMemberLabel}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {memberOptions.map((member) => {
                const isSelected = member.userId === activeOption.userId;
                return (
                  <button
                    key={member.userId}
                    type="button"
                    onClick={() => {
                      setSelectedUserId(member.userId);
                      setPin('');
                      setErrorMsg(null);
                      setLockedUntil(null);
                    }}
                    aria-pressed={isSelected}
                    className={[
                      'min-h-[56px] rounded-xl border p-3 text-left transition-colors cursor-pointer',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600',
                      isSelected
                        ? 'border-teal-600 bg-teal-50/70 dark:border-teal-400 dark:bg-teal-950/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {member.displayName}
                      </span>
                      {isSelected && (
                        <UserCheck
                          className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {getRoleLabel(member.role)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {mn.parentUI.lock.pinLabel}
              </span>
              <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                {activeOption.displayName} · {getRoleLabel(activeOption.role)}
              </span>
            </div>

            <div
              className="grid grid-cols-6 gap-2 max-w-xs mx-auto"
              aria-label={mn.parentUI.lock.pinLabel}
            >
              {Array.from({ length: 6 }).map((_, idx) => {
                const filled = idx < pin.length;
                return (
                  <div
                    key={idx}
                    className={[
                      'h-12 rounded-xl border flex items-center justify-center font-mono text-xl font-bold transition-colors',
                      filled
                        ? 'border-teal-600 bg-white text-teal-800 dark:border-teal-400 dark:bg-slate-900 dark:text-teal-300'
                        : 'border-slate-300 bg-white/70 text-slate-400 dark:border-slate-700 dark:bg-slate-900/60',
                    ].join(' ')}
                  >
                    {filled ? '•' : ''}
                  </div>
                );
              })}
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-200"
              >
                {errorMsg}
                {isLockedOut && lockedUntil && (
                  <span className="block mt-1 font-mono tabular-nums">
                    {mn.parentUI.lock.pinLockedDesc} ({formatTimeMN(lockedUntil)})
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5 max-w-xs mx-auto">
              {KEYPAD_DIGITS.map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={isVerifying || isLockedOut}
                  onClick={() => handleDigit(digit)}
                  className="min-h-[48px] rounded-xl border border-slate-200 bg-white font-mono text-lg font-bold text-slate-900 hover:bg-slate-100 active:scale-[0.98] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                disabled={isVerifying || pin.length === 0}
                onClick={handleClear}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
              >
                {mn.parentUI.lock.pinClear}
              </button>
              <button
                type="button"
                disabled={isVerifying || isLockedOut}
                onClick={() => handleDigit('0')}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-white font-mono text-lg font-bold text-slate-900 hover:bg-slate-100 active:scale-[0.98] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                0
              </button>
              <button
                type="button"
                disabled={isVerifying || pin.length === 0}
                onClick={handleBackspace}
                aria-label={mn.parentUI.lock.pinBackspace}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-slate-100 flex items-center justify-center text-slate-700 hover:bg-slate-200 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Delete className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="max-w-xs mx-auto pt-1">
              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={pin.length !== 6 || isVerifying || isLockedOut}
                onClick={() => void handleVerify()}
              >
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                <span>{mn.parentUI.lock.pinSubmit}</span>
              </Button>
            </div>
          </div>

          {snapshot.isDemo && (
            <p className="text-center text-xs text-slate-500 dark:text-slate-400">
              {mn.parentUI.lock.demoPinHint}
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}
