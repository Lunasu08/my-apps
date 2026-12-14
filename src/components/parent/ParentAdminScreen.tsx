import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Shield,
  Sliders,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { useData } from '@/src/context/DataContext';
import { useAuth } from '@/src/context/AuthContext';
import type { AdminSubscriptionAction } from '@/src/types/domain';
import type { AuthenticatedParentMember } from '@/src/components/parent/ParentPinLockScreen';
import { formatDateMN, formatMoneyMNT } from '@/src/utils/format';
import { Button } from '@/src/components/ui/Button';
import { Card } from '@/src/components/ui/Card';

interface ParentAdminScreenProps {
  activeMember: AuthenticatedParentMember;
}

const ADMIN_ACTIONS: AdminSubscriptionAction[] = [
  'grant_days',
  'extend_month',
  'activate',
  'suspend',
  'cancel',
];

export function ParentAdminScreen({ activeMember }: ParentAdminScreenProps) {
  const { adapter, snapshot, reload } = useData();
  const { claims } = useAuth();
  const [demoAdminEnabled, setDemoAdminEnabled] = useState(
    adapter.mode === 'demo',
  );

  const plan = snapshot?.subscriptionPlans[0];
  const [planName, setPlanName] = useState(plan?.name ?? '');
  const [priceInput, setPriceInput] = useState(
    plan?.priceMnt !== null && plan?.priceMnt !== undefined
      ? String(plan.priceMnt)
      : '',
  );
  const [maxChildren, setMaxChildren] = useState(
    String(plan?.maxChildren ?? 6),
  );
  const [maxGuardians, setMaxGuardians] = useState(
    String(plan?.maxGuardians ?? 4),
  );

  const [selectedAction, setSelectedAction] =
    useState<AdminSubscriptionAction>('grant_days');
  const [grantDays, setGrantDays] = useState('14');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!snapshot || !plan) return null;

  const isAppAdmin =
    adapter.mode === 'demo'
      ? demoAdminEnabled
      : claims.appRole === 'admin';

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const trimmed = priceInput.trim();
      const parsedPrice = trimmed === '' ? null : Number(trimmed);
      await adapter.adminUpdateSubscriptionPlan({
        actorId: activeMember.userId,
        isAppAdmin,
        planId: plan.id,
        name: planName,
        priceMnt: parsedPrice,
        maxChildren: Number(maxChildren) || 6,
        maxGuardians: Number(maxGuardians) || 4,
        isActive: true,
      });
      await reload();
      setSuccessMsg(mn.admin.planSavedSuccess);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : mn.common.unknownError);
    } finally {
      setBusy(false);
    }
  };

  const handleManageSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      await adapter.adminManageFamilySubscription({
        actorId: activeMember.userId,
        isAppAdmin,
        familyId: snapshot.family.id,
        action: selectedAction,
        days: Number(grantDays) || 14,
        reason,
      });
      setReason('');
      await reload();
      setSuccessMsg(mn.admin.actionSuccess);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : mn.common.unknownError);
    } finally {
      setBusy(false);
    }
  };

  const handleSimulateRepeatTrial = async () => {
    setBusy(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const owner = snapshot.members.find((m) => m.role === 'owner');
      await adapter.registerDemoTrialClaim(
        owner?.userId ?? activeMember.userId,
        `demo_family_repeat_${Date.now()}`,
        'Давтан бүртгүүлсэн гэр бүл',
      );
      await reload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : mn.common.unknownError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
          {mn.admin.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.admin.subtitle}
        </p>
      </div>

      {adapter.mode === 'demo' && (
        <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs sm:text-sm">
            <div className="font-bold text-slate-900 dark:text-slate-100">
              {isAppAdmin
                ? mn.admin.demoAdminToggleOn
                : mn.admin.demoAdminToggleOff}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {mn.admin.demoAdminHint}
            </p>
          </div>
          <Button
            variant={isAppAdmin ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setDemoAdminEnabled((v) => !v)}
          >
            <Shield className="h-4 w-4" aria-hidden="true" />
            <span>
              {isAppAdmin
                ? mn.admin.demoAdminToggleOn
                : mn.admin.demoAdminToggleOff}
            </span>
          </Button>
        </Card>
      )}

      {!isAppAdmin && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-4 space-y-1 text-sm text-rose-900 dark:text-rose-100"
        >
          <div className="font-bold">{mn.admin.accessDeniedTitle}</div>
          <p className="text-xs sm:text-sm text-rose-800 dark:text-rose-200">
            {mn.admin.accessDeniedDesc}
          </p>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm font-medium text-emerald-900 dark:text-emerald-100 flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm font-medium text-rose-900 dark:text-rose-100 flex items-center gap-2"
        >
          <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Багцын үнэ тохируулах */}
        <Card className="p-5">
          <form onSubmit={(e) => void handleSavePlan(e)} className="space-y-4">
            <div className="flex items-center gap-2">
              <Sliders
                className="h-4 w-4 text-teal-700 dark:text-teal-400"
                aria-hidden="true"
              />
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                {mn.admin.planEditorTitle}
              </h2>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {mn.admin.planNameLabel}
              </label>
              <input
                type="text"
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {mn.admin.planPriceLabel}
              </label>
              <input
                type="number"
                min={1}
                step={100}
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                placeholder={mn.admin.planPricePlaceholder}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {mn.admin.planMaxChildrenLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={maxChildren}
                  onChange={(e) => setMaxChildren(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {mn.admin.planMaxGuardiansLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={maxGuardians}
                  onChange={(e) => setMaxGuardians(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <Button type="submit" variant="primary" fullWidth disabled={busy}>
              {mn.admin.planSaveButton}
            </Button>
          </form>
        </Card>

        {/* Гэр бүлийн захиалгыг гараар удирдах */}
        <Card className="p-5">
          <form
            onSubmit={(e) => void handleManageSubscription(e)}
            className="space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserCheck
                className="h-4 w-4 text-teal-700 dark:text-teal-400"
                aria-hidden="true"
              />
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                {mn.admin.familyControlTitle}
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {mn.admin.familyControlDesc}
            </p>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 flex items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {snapshot.family.name}
              </span>
              <span className="font-semibold text-teal-700 dark:text-teal-300">
                {mn.billing.statusLabels[snapshot.subscription.status]}
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {mn.admin.actionLabel}
              </label>
              <select
                value={selectedAction}
                onChange={(e) =>
                  setSelectedAction(e.target.value as AdminSubscriptionAction)
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {ADMIN_ACTIONS.map((act) => (
                  <option key={act} value={act}>
                    {mn.admin.actions[act]}
                  </option>
                ))}
              </select>
            </div>

            {selectedAction === 'grant_days' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {mn.admin.grantDaysLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={grantDays}
                  onChange={(e) => setGrantDays(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {mn.admin.reasonLabel}
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={mn.admin.reasonPlaceholder}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <Button type="submit" variant="primary" fullWidth disabled={busy}>
              {mn.admin.applyActionButton}
            </Button>
          </form>
        </Card>
      </div>

      {/* Давтан туршилтын эрсдэл + Webhook лог */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              {mn.admin.trialRiskTitle}
            </h2>
            {adapter.mode === 'demo' && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void handleSimulateRepeatTrial()}
              >
                {mn.admin.simulateRepeatTrialButton}
              </Button>
            )}
          </div>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
            {snapshot.trialClaims.map((claim) => (
              <li key={claim.id} className="py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {claim.familyName}
                  </span>
                  <span
                    className={
                      claim.riskFlag
                        ? 'inline-flex items-center gap-1 font-bold text-rose-700 dark:text-rose-300'
                        : 'font-semibold text-emerald-700 dark:text-emerald-300'
                    }
                  >
                    {claim.riskFlag && (
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {claim.riskFlag
                      ? mn.admin.riskFlaggedBadge
                      : mn.admin.riskCleanBadge}
                  </span>
                </div>
                {claim.riskReason && (
                  <p className="text-xs text-rose-700 dark:text-rose-300">
                    {claim.riskReason}
                  </p>
                )}
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {formatDateMN(claim.trialStartedAt)}
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
            {mn.admin.webhookLogTitle}
          </h2>
          {snapshot.webhookEvents.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {mn.admin.webhookEmpty}
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
              {snapshot.webhookEvents.slice(0, 10).map((ev) => (
                <li key={ev.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={
                        ev.signatureValid
                          ? 'font-semibold text-emerald-700 dark:text-emerald-300'
                          : 'font-semibold text-rose-700 dark:text-rose-300'
                      }
                    >
                      {ev.signatureValid
                        ? mn.admin.signatureValidLabel
                        : mn.admin.signatureInvalidLabel}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDateMN(ev.receivedAt)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {snapshot.subscriptionPayments.find(
                      (p) => p.rawEventId === ev.id,
                    )
                      ? formatMoneyMNT(
                          snapshot.subscriptionPayments.find(
                            (p) => p.rawEventId === ev.id,
                          )!.amountMnt,
                        )
                      : mn.billing.invoiceStatusLabels.failed}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
