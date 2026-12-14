import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarOff,
  CheckCircle2,
  Coins,
  Gift,
  KeyRound,
  Plus,
  Settings,
  Sliders,
  Tag,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { getDateKeyUB, getParentCapabilities } from '@/src/domain';
import { formatDateMN, formatDateTimeMN, formatMoneyMNT } from '@/src/utils/format';
import { useData } from '@/src/context/DataContext';
import type {
  CashPurposeOption,
  FamilyMember,
  NonCashRewardOption,
} from '@/src/types/domain';
import type { AuthenticatedParentMember } from '@/src/components/parent/ParentPinLockScreen';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';
import { ConfirmDialog } from '@/src/components/ui/ConfirmDialog';
import { ErrorState, LoadingState } from '@/src/components/ui/StateFeedback';

interface ParentSettingsScreenProps {
  activeMember: AuthenticatedParentMember;
}

function createIdKey(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function ParentSettingsScreen({
  activeMember,
}: ParentSettingsScreenProps) {
  const { adapter, snapshot, isLoading, error, reload } = useData();
  const caps = getParentCapabilities(activeMember.role);

  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // 1 онооны ханш
  const [rateInput, setRateInput] = useState('');
  const [rateNote, setRateNote] = useState('');
  const [confirmRateOpen, setConfirmRateOpen] = useState(false);
  const [isSavingRate, setIsSavingRate] = useState(false);

  // Үндсэн дүрэм + зориулалт + эрхийн жагсаалт
  const [recordMultiplier, setRecordMultiplier] = useState<1 | 2>(2);
  const [cashWeekday, setCashWeekday] = useState<number>(6);
  const [maxActiveWishes, setMaxActiveWishes] = useState<string>('10');
  const [photoRetentionDays, setPhotoRetentionDays] = useState<string>('30');
  const [cashPurposes, setCashPurposes] = useState<CashPurposeOption[]>([]);
  const [newPurposeLabel, setNewPurposeLabel] = useState('');
  const [nonCashOptions, setNonCashOptions] = useState<NonCashRewardOption[]>(
    [],
  );
  const [newRewardTitle, setNewRewardTitle] = useState('');
  const [newRewardDesc, setNewRewardDesc] = useState('');
  const [isSavingRules, setIsSavingRules] = useState(false);

  // Амралтын өдөр
  const [pauseDate, setPauseDate] = useState(() => getDateKeyUB(new Date()));
  const [pauseReason, setPauseReason] = useState('');
  const [isUpdatingPause, setIsUpdatingPause] = useState(false);

  // Гишүүд
  const [memberName, setMemberName] = useState('');
  const [memberRelation, setMemberRelation] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<'guardian' | 'viewer'>(
    'guardian',
  );
  const [memberPin, setMemberPin] = useState('');
  const [isSavingMember, setIsSavingMember] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<FamilyMember | null>(
    null,
  );
  const [isRemovingMember, setIsRemovingMember] = useState(false);

  // Хүүхдийн ПИН
  const [childPinDrafts, setChildPinDrafts] = useState<Record<string, string>>(
    {},
  );
  const [savingPinChildId, setSavingPinChildId] = useState<string | null>(null);

  useEffect(() => {
    if (!snapshot) return;
    setRateInput(String(snapshot.family.pointValueMnt));
    setRecordMultiplier(snapshot.family.recordMultiplier);
    setCashWeekday(snapshot.family.cashRequestWeekday);
    setMaxActiveWishes(String(snapshot.family.maxActiveWishes ?? 10));
    setPhotoRetentionDays(String(snapshot.family.photoRetentionDays ?? 30));
    setCashPurposes(snapshot.family.cashPurposes ?? []);
    setNonCashOptions(snapshot.family.nonCashRewardOptions ?? []);
  }, [snapshot]);

  if (isLoading && !snapshot) {
    return <LoadingState />;
  }

  if (error && !snapshot) {
    return <ErrorState message={error} onRetry={() => void reload()} />;
  }

  if (!snapshot) {
    return null;
  }

  const todayUB = getDateKeyUB(new Date());
  const pendingTomorrowRate = snapshot.pointRateHistory.find(
    (entry) => entry.effectiveFromDate > todayUB,
  );
  const parsedRate = Number.parseInt(rateInput, 10);

  const clearBanners = () => {
    setBannerSuccess(null);
    setBannerError(null);
  };

  const handleConfirmRateChange = async () => {
    clearBanners();
    if (!Number.isInteger(parsedRate) || parsedRate < 1) {
      setBannerError('1 онооны ханш 1₮-өөс багагүй бүхэл тоо байна.');
      setConfirmRateOpen(false);
      return;
    }
    setIsSavingRate(true);
    try {
      await adapter.setFamilyPointRate({
        actorId: activeMember.userId,
        newRateMnt: parsedRate,
        note: rateNote.trim() || mn.parentUI.settings.newRateNotePlaceholder,
        idempotencyKey: createIdKey('rate'),
      });
      setRateNote('');
      setConfirmRateOpen(false);
      setBannerSuccess(mn.parentUI.settings.rateSavedSuccess);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
      setConfirmRateOpen(false);
    } finally {
      setIsSavingRate(false);
    }
  };

  const persistRulesAndLists = async (
    nextPurposes = cashPurposes,
    nextRewards = nonCashOptions,
  ) => {
    clearBanners();
    const wishesLimit = Number.parseInt(maxActiveWishes, 10);
    const retention = Number.parseInt(photoRetentionDays, 10);
    setIsSavingRules(true);
    try {
      await adapter.updateFamilySettings({
        actorId: activeMember.userId,
        recordMultiplier,
        cashRequestWeekday: cashWeekday,
        maxActiveWishes: Number.isInteger(wishesLimit) ? wishesLimit : 10,
        photoRetentionDays: Number.isInteger(retention) ? retention : 30,
        cashPurposes: nextPurposes,
        nonCashRewardOptions: nextRewards,
        idempotencyKey: createIdKey('settings'),
      });
      setBannerSuccess(mn.parentUI.settings.rulesSavedSuccess);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setIsSavingRules(false);
    }
  };

  const handleAddPurpose = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newPurposeLabel.trim();
    if (!label) return;
    const next: CashPurposeOption[] = [
      ...cashPurposes,
      { code: createIdKey('purpose'), label, icon: 'tag' },
    ];
    setCashPurposes(next);
    setNewPurposeLabel('');
    await persistRulesAndLists(next, nonCashOptions);
  };

  const handleRemovePurpose = async (code: string) => {
    if (cashPurposes.length <= 1) {
      setBannerError(mn.parentUI.settings.minOneItemError);
      return;
    }
    const next = cashPurposes.filter((p) => p.code !== code);
    setCashPurposes(next);
    await persistRulesAndLists(next, nonCashOptions);
  };

  const handleAddRewardOption = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newRewardTitle.trim();
    if (!label) return;
    const next: NonCashRewardOption[] = [
      ...nonCashOptions,
      {
        code: createIdKey('reward'),
        label,
        description: newRewardDesc.trim() || label,
        icon: 'sparkles',
      },
    ];
    setNonCashOptions(next);
    setNewRewardTitle('');
    setNewRewardDesc('');
    await persistRulesAndLists(cashPurposes, next);
  };

  const handleRemoveRewardOption = async (code: string) => {
    if (nonCashOptions.length <= 1) {
      setBannerError(mn.parentUI.settings.minOneItemError);
      return;
    }
    const next = nonCashOptions.filter((r) => r.code !== code);
    setNonCashOptions(next);
    await persistRulesAndLists(cashPurposes, next);
  };

  const handleTogglePausedDay = async (day: string, isPaused: boolean) => {
    clearBanners();
    setIsUpdatingPause(true);
    try {
      await adapter.togglePausedDay({
        actorId: activeMember.userId,
        day,
        isPaused,
        reason: pauseReason.trim() || 'Гэр бүлийн амралтын өдөр',
        idempotencyKey: createIdKey('pause'),
      });
      if (isPaused) {
        setPauseReason('');
      }
      setBannerSuccess(mn.common.successDefault);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setIsUpdatingPause(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    setIsSavingMember(true);
    try {
      await adapter.addFamilyMember({
        actorId: activeMember.userId,
        displayName: memberName,
        email: memberEmail,
        relationshipLabel: memberRelation,
        role: memberRole,
        pin: memberPin,
        idempotencyKey: createIdKey('add_member'),
      });
      setMemberName('');
      setMemberRelation('');
      setMemberEmail('');
      setMemberPin('');
      setBannerSuccess(mn.parentUI.settings.memberAddedSuccess);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setIsSavingMember(false);
    }
  };

  const handleChangeMemberRole = async (
    memberId: string,
    nextRole: 'guardian' | 'viewer',
  ) => {
    clearBanners();
    try {
      await adapter.updateFamilyMemberRole({
        actorId: activeMember.userId,
        memberId,
        role: nextRole,
        idempotencyKey: createIdKey('role'),
      });
      setBannerSuccess(mn.parentUI.settings.memberRoleUpdatedSuccess);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!memberToRemove) return;
    clearBanners();
    setIsRemovingMember(true);
    try {
      await adapter.removeFamilyMember({
        actorId: activeMember.userId,
        memberId: memberToRemove.id,
        idempotencyKey: createIdKey('rm_member'),
      });
      setMemberToRemove(null);
      setBannerSuccess(mn.parentUI.settings.memberRemovedSuccess);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
      setMemberToRemove(null);
    } finally {
      setIsRemovingMember(false);
    }
  };

  const handleUpdateChildPin = async (childId: string) => {
    clearBanners();
    const newPin = childPinDrafts[childId] ?? '';
    setSavingPinChildId(childId);
    try {
      await adapter.setChildPin(activeMember.userId, childId, newPin);
      setChildPinDrafts((prev) => ({ ...prev, [childId]: '' }));
      setBannerSuccess(mn.parentUI.settings.childPinUpdatedSuccess);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setSavingPinChildId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
              <Settings className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1">
              <CardTitle>{mn.parentUI.settings.title}</CardTitle>
              <CardDescription>{mn.parentUI.settings.subtitle}</CardDescription>
            </div>
          </div>
        </CardHeader>
      </Card>

      {!caps.canChangePointRate && (
        <div
          role="status"
          className="rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
        >
          {mn.parentUI.settings.ownerOnlyBanner}
        </div>
      )}

      {bannerSuccess && (
        <div
          role="status"
          className="rounded-2xl border border-teal-200 bg-teal-50/90 dark:border-teal-800/60 dark:bg-teal-950/30 px-4 py-3 flex items-center gap-2.5 text-sm font-semibold text-teal-800 dark:text-teal-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{bannerSuccess}</span>
        </div>
      )}

      {bannerError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50/90 dark:border-red-900/60 dark:bg-red-950/40 px-4 py-3 flex items-center gap-2.5 text-sm font-semibold text-red-800 dark:text-red-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{bannerError}</span>
        </div>
      )}

      {/* 1. 1 онооны ханш (маргаашаас хүчинтэй) */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Coins
              className="h-5 w-5 text-teal-700 dark:text-teal-400"
              aria-hidden="true"
            />
            <CardTitle>{mn.parentUI.settings.pointRateSectionTitle}</CardTitle>
          </div>
          <CardDescription>
            {mn.parentUI.settings.pointRateSectionDesc}
          </CardDescription>
        </CardHeader>

        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {mn.parentUI.settings.currentRateLabel}
              </div>
              <div className="mt-0.5 font-mono tabular-nums text-2xl font-extrabold text-teal-700 dark:text-teal-300">
                {formatMoneyMNT(snapshot.family.pointValueMnt)}
              </div>
            </div>

            {pendingTomorrowRate && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/90 dark:border-amber-800/60 dark:bg-amber-950/30 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200">
                <div className="font-bold">
                  {mn.parentUI.settings.scheduledTomorrowPrefix}{' '}
                  <span className="font-mono tabular-nums">
                    {formatMoneyMNT(pendingTomorrowRate.newRateMnt)}
                  </span>
                </div>
                <div className="mt-0.5 font-mono tabular-nums">
                  {mn.parentUI.settings.effectiveFromPrefix}{' '}
                  {formatDateMN(pendingTomorrowRate.effectiveFromDate)}
                </div>
              </div>
            )}
          </div>

          {caps.canChangePointRate && (
            <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr_auto] gap-3 items-end">
              <div>
                <label
                  htmlFor="setting-point-rate"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {mn.parentUI.settings.newRateLabel}
                </label>
                <input
                  id="setting-point-rate"
                  type="number"
                  min={1}
                  step={50}
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  placeholder={mn.parentUI.settings.newRatePlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="setting-point-rate-note"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {mn.parentUI.settings.newRateNoteLabel}
                </label>
                <input
                  id="setting-point-rate-note"
                  type="text"
                  value={rateNote}
                  onChange={(e) => setRateNote(e.target.value)}
                  placeholder={mn.parentUI.settings.newRateNotePlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <Button
                variant="primary"
                onClick={() => setConfirmRateOpen(true)}
                disabled={!Number.isInteger(parsedRate) || parsedRate < 1}
              >
                {mn.parentUI.settings.changeRateButton}
              </Button>
            </div>
          )}

          <div className="space-y-2 pt-2">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
              {mn.parentUI.settings.rateHistoryTitle}
            </h3>
            <div className="space-y-2">
              {snapshot.pointRateHistory.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {formatMoneyMNT(entry.previousRateMnt)} →{' '}
                      <span className="text-teal-700 dark:text-teal-300">
                        {formatMoneyMNT(entry.newRateMnt)}
                      </span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-400">
                      {entry.note}
                    </div>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                    {mn.parentUI.settings.effectiveFromPrefix}{' '}
                    {formatDateMN(entry.effectiveFromDate)} ·{' '}
                    {formatDateTimeMN(entry.changedAt)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* 2. Үндсэн дүрэм ба хязгаар */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Sliders
              className="h-5 w-5 text-teal-700 dark:text-teal-400"
              aria-hidden="true"
            />
            <CardTitle>{mn.parentUI.settings.rulesSectionTitle}</CardTitle>
          </div>
        </CardHeader>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="setting-record-multiplier"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              {mn.parentUI.settings.recordMultiplierLabel}
            </label>
            <select
              id="setting-record-multiplier"
              disabled={!caps.canChangePointRate}
              value={recordMultiplier}
              onChange={(e) =>
                setRecordMultiplier(Number(e.target.value) === 1 ? 1 : 2)
              }
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 disabled:opacity-60"
            >
              <option value={2}>{mn.parentUI.settings.multiplier2Option}</option>
              <option value={1}>{mn.parentUI.settings.multiplier1Option}</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="setting-cash-weekday"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              {mn.parentUI.settings.cashWeekdayLabel}
            </label>
            <select
              id="setting-cash-weekday"
              disabled={!caps.canChangePointRate}
              value={cashWeekday}
              onChange={(e) => setCashWeekday(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 disabled:opacity-60"
            >
              {[1, 2, 3, 4, 5, 6, 7].map((dayNum) => (
                <option key={dayNum} value={dayNum}>
                  {
                    mn.time.weekdaysByIso[
                      dayNum as keyof typeof mn.time.weekdaysByIso
                    ]
                  }
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="setting-max-wishes"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              {mn.parentUI.settings.maxWishesLabel}
            </label>
            <input
              id="setting-max-wishes"
              type="number"
              min={1}
              max={20}
              disabled={!caps.canChangePointRate}
              value={maxActiveWishes}
              onChange={(e) => setMaxActiveWishes(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100 disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="setting-photo-retention"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              {mn.parentUI.settings.photoRetentionLabel}
            </label>
            <input
              id="setting-photo-retention"
              type="number"
              min={7}
              max={365}
              disabled={!caps.canChangePointRate}
              value={photoRetentionDays}
              onChange={(e) => setPhotoRetentionDays(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100 disabled:opacity-60"
            />
          </div>
        </div>

        {caps.canChangePointRate && (
          <div className="mt-4">
            <Button
              variant="primary"
              disabled={isSavingRules}
              onClick={() => void persistRulesAndLists()}
            >
              {mn.parentUI.settings.saveRulesButton}
            </Button>
          </div>
        )}
      </Card>

      {/* 3. Зориулалт ба Эрхийн жагсаалт */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Tag
                className="h-5 w-5 text-teal-700 dark:text-teal-400"
                aria-hidden="true"
              />
              <CardTitle>{mn.parentUI.settings.purposesSectionTitle}</CardTitle>
            </div>
          </CardHeader>

          <div className="mt-4 space-y-2">
            {cashPurposes.map((purpose) => (
              <div
                key={purpose.code}
                className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                  {purpose.label}
                </span>
                {caps.canChangePointRate && (
                  <button
                    type="button"
                    onClick={() => void handleRemovePurpose(purpose.code)}
                    aria-label={`${mn.common.delete}: ${purpose.label}`}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-300 cursor-pointer shrink-0"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {caps.canChangePointRate && (
            <form
              onSubmit={(e) => void handleAddPurpose(e)}
              className="mt-3 flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                aria-label={mn.parentUI.settings.newPurposePlaceholder}
                placeholder={mn.parentUI.settings.newPurposePlaceholder}
                value={newPurposeLabel}
                onChange={(e) => setNewPurposeLabel(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <Button type="submit" variant="outline" size="sm" disabled={isSavingRules}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{mn.parentUI.settings.addPurposeButton}</span>
              </Button>
            </form>
          )}
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Gift
                className="h-5 w-5 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
              <CardTitle>{mn.parentUI.settings.rewardsSectionTitle}</CardTitle>
            </div>
          </CardHeader>

          <div className="mt-4 space-y-2">
            {nonCashOptions.map((opt) => (
              <div
                key={opt.code}
                className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2.5 flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {opt.label}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {opt.description}
                  </div>
                </div>
                {caps.canChangePointRate && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveRewardOption(opt.code)}
                    aria-label={`${mn.common.delete}: ${opt.label}`}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-300 cursor-pointer shrink-0"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {caps.canChangePointRate && (
            <form
              onSubmit={(e) => void handleAddRewardOption(e)}
              className="mt-3 space-y-2"
            >
              <input
                type="text"
                aria-label={mn.parentUI.settings.newRewardTitlePlaceholder}
                placeholder={mn.parentUI.settings.newRewardTitlePlaceholder}
                value={newRewardTitle}
                onChange={(e) => setNewRewardTitle(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  aria-label={mn.parentUI.settings.newRewardDescPlaceholder}
                  placeholder={mn.parentUI.settings.newRewardDescPlaceholder}
                  value={newRewardDesc}
                  onChange={(e) => setNewRewardDesc(e.target.value)}
                  className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
                <Button type="submit" variant="outline" size="sm" disabled={isSavingRules}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{mn.parentUI.settings.addRewardButton}</span>
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>

      {/* 4. Амралтын өдөр */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CalendarOff
              className="h-5 w-5 text-teal-700 dark:text-teal-400"
              aria-hidden="true"
            />
            <CardTitle>{mn.parentUI.settings.pausedDaysSectionTitle}</CardTitle>
          </div>
          <CardDescription>{mn.parentUI.settings.pausedDaysDesc}</CardDescription>
        </CardHeader>

        <div className="mt-4 space-y-3">
          {caps.canManagePausedDays && (
            <div className="grid grid-cols-1 sm:grid-cols-[170px_1fr_auto] gap-2.5 items-end">
              <input
                type="date"
                aria-label={mn.parentUI.reviews.dayClosing.markPausedLabel}
                value={pauseDate}
                onChange={(e) => setPauseDate(e.target.value)}
                className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                aria-label={mn.parentUI.reviews.dayClosing.pauseReasonPlaceholder}
                placeholder={mn.parentUI.reviews.dayClosing.pauseReasonPlaceholder}
                value={pauseReason}
                onChange={(e) => setPauseReason(e.target.value)}
                className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <Button
                variant="outline"
                disabled={isUpdatingPause || !pauseDate}
                onClick={() => void handleTogglePausedDay(pauseDate, true)}
              >
                {mn.parentUI.reviews.dayClosing.addPausedButton}
              </Button>
            </div>
          )}

          {snapshot.family.pausedDays.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {mn.common.emptyTitle}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {snapshot.family.pausedDays.map((day) => (
                <div
                  key={day}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                >
                  <span>{formatDateMN(day)}</span>
                  {caps.canManagePausedDays && (
                    <button
                      type="button"
                      disabled={isUpdatingPause}
                      onClick={() => void handleTogglePausedDay(day, false)}
                      className="text-red-700 dark:text-red-400 font-sans font-semibold hover:underline cursor-pointer"
                    >
                      {mn.parentUI.reviews.dayClosing.removePausedButton}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* 5. Гэр бүлийн гишүүд (§3) */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Users
              className="h-5 w-5 text-teal-700 dark:text-teal-400"
              aria-hidden="true"
            />
            <CardTitle>{mn.parentUI.settings.membersSectionTitle}</CardTitle>
          </div>
          <CardDescription>{mn.parentUI.settings.membersSectionDesc}</CardDescription>
        </CardHeader>

        <div className="mt-4 space-y-3">
          {snapshot.members.map((member) => {
            const isOwner = member.role === 'owner';
            return (
              <div
                key={member.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {member.displayName}
                    </span>
                    <span className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                      {member.role === 'owner'
                        ? mn.parentUI.roles.owner
                        : member.role === 'guardian'
                          ? mn.parentUI.roles.guardian
                          : mn.parentUI.roles.viewer}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {member.relationshipLabel}
                  </div>
                </div>

                {caps.canManageMembers && !isOwner && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`${mn.parentUI.settings.memberRoleLabel}: ${member.displayName}`}
                      value={member.role}
                      onChange={(e) =>
                        void handleChangeMemberRole(
                          member.id,
                          e.target.value === 'viewer' ? 'viewer' : 'guardian',
                        )
                      }
                      className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
                    >
                      <option value="guardian">{mn.parentUI.roles.guardian}</option>
                      <option value="viewer">{mn.parentUI.roles.viewer}</option>
                    </select>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => setMemberToRemove(member)}
                    >
                      {mn.parentUI.settings.removeMemberButton}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}

          {caps.canManageMembers && (
            <form
              onSubmit={(e) => void handleAddMember(e)}
              className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <UserPlus className="h-4 w-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                <span>{mn.parentUI.settings.addMemberTitle}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="member-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {mn.parentUI.settings.memberNameLabel}
                  </label>
                  <input
                    id="member-name"
                    type="text"
                    required
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder={mn.parentUI.settings.memberNamePlaceholder}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="member-relation"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {mn.parentUI.settings.memberRelationLabel}
                  </label>
                  <input
                    id="member-relation"
                    type="text"
                    value={memberRelation}
                    onChange={(e) => setMemberRelation(e.target.value)}
                    placeholder={mn.parentUI.settings.memberRelationPlaceholder}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="member-email"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {mn.parentUI.settings.memberEmailLabel}
                  </label>
                  <input
                    id="member-email"
                    type="email"
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    placeholder={mn.parentUI.settings.memberEmailPlaceholder}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="member-role"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      {mn.parentUI.settings.memberRoleLabel}
                    </label>
                    <select
                      id="member-role"
                      value={memberRole}
                      onChange={(e) =>
                        setMemberRole(
                          e.target.value === 'viewer' ? 'viewer' : 'guardian',
                        )
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100"
                    >
                      <option value="guardian">{mn.parentUI.roles.guardian}</option>
                      <option value="viewer">{mn.parentUI.roles.viewer}</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="member-pin"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      {mn.parentUI.settings.memberPinLabel}
                    </label>
                    <input
                      id="member-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={memberPin}
                      onChange={(e) =>
                        setMemberPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder={mn.parentUI.settings.memberPinPlaceholder}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>

              <Button type="submit" variant="primary" disabled={isSavingMember}>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>{mn.parentUI.settings.addMemberButton}</span>
              </Button>
            </form>
          )}
        </div>
      </Card>

      {/* 6. Хүүхдийн ПИН код шинэчлэх */}
      {caps.canCreateAndEditTasks && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <KeyRound
                className="h-5 w-5 text-teal-700 dark:text-teal-400"
                aria-hidden="true"
              />
              <CardTitle>{mn.parentUI.settings.childPinsSectionTitle}</CardTitle>
            </div>
          </CardHeader>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {snapshot.children.map((child) => (
              <div
                key={child.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
              >
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {child.avatarEmoji} {child.name}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    aria-label={`${mn.parentUI.settings.childPinNewPlaceholder}: ${child.name}`}
                    placeholder={mn.parentUI.settings.childPinNewPlaceholder}
                    value={childPinDrafts[child.id] ?? ''}
                    onChange={(e) =>
                      setChildPinDrafts((prev) => ({
                        ...prev,
                        [child.id]: e.target.value.replace(/\D/g, '').slice(0, 4),
                      }))
                    }
                    className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-slate-100"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={
                      savingPinChildId === child.id ||
                      (childPinDrafts[child.id] ?? '').length !== 4
                    }
                    onClick={() => void handleUpdateChildPin(child.id)}
                  >
                    {mn.parentUI.settings.childPinUpdateButton}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={confirmRateOpen}
        title={mn.parentUI.settings.confirmRateTitle}
        description={mn.parentUI.settings.confirmRateDesc}
        details={[
          {
            label: mn.parentUI.settings.currentRateLabel,
            value: formatMoneyMNT(snapshot.family.pointValueMnt),
          },
          {
            label: mn.parentUI.settings.newRateLabel,
            value: Number.isInteger(parsedRate)
              ? formatMoneyMNT(parsedRate)
              : '—',
          },
        ]}
        confirmLabel={mn.common.confirm}
        isSubmitting={isSavingRate}
        onConfirm={() => void handleConfirmRateChange()}
        onCancel={() => setConfirmRateOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        title={mn.parentUI.settings.confirmRemoveMemberTitle}
        description={mn.parentUI.settings.confirmRemoveMemberDesc}
        details={
          memberToRemove
            ? [
                {
                  label: mn.parentUI.settings.memberNameLabel,
                  value: memberToRemove.displayName,
                },
              ]
            : undefined
        }
        confirmLabel={mn.parentUI.settings.removeMemberButton}
        variant="danger"
        isSubmitting={isRemovingMember}
        onConfirm={() => void handleConfirmRemoveMember()}
        onCancel={() => setMemberToRemove(null)}
      />
    </div>
  );
}
