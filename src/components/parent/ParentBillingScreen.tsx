import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  FileText,
  QrCode,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { useData } from '@/src/context/DataContext';
import {
  computeDeterministicSandboxSignature,
  evaluateSubscriptionEntitlement,
} from '@/src/domain';
import { DEMO_SANDBOX_WEBHOOK_KEY } from '@/src/data/MockDataAdapter';
import type { SubscriptionStatus } from '@/src/types/domain';
import type { AuthenticatedParentMember } from '@/src/components/parent/ParentPinLockScreen';
import { formatDateMN, formatMoneyMNT } from '@/src/utils/format';
import { Button } from '@/src/components/ui/Button';
import { Card } from '@/src/components/ui/Card';
import { ConfirmDialog } from '@/src/components/ui/ConfirmDialog';

interface ParentBillingScreenProps {
  activeMember: AuthenticatedParentMember;
  onOpenAdmin: () => void;
  onOpenLegal: () => void;
}

const DEMO_STATUS_LIST: SubscriptionStatus[] = [
  'trialing',
  'active',
  'past_due',
  'expired',
  'cancelled',
  'suspended',
];

function SandboxQrGraphic({ seed }: { seed: string }) {
  const cells = useMemo(() => {
    const grid: boolean[] = [];
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        const isFinder =
          (r < 3 && c < 3) || (r < 3 && c >= 6) || (r >= 6 && c < 3);
        if (isFinder) {
          grid.push(true);
        } else {
          const bit = ((hash >>> ((r * 9 + c) % 24)) ^ (r * 7 + c * 13)) & 1;
          grid.push(bit === 1);
        }
      }
    }
    return grid;
  }, [seed]);

  return (
    <svg
      viewBox="0 0 90 90"
      className="h-32 w-32 rounded-xl bg-white p-2 border border-slate-200 dark:border-slate-700 shrink-0"
      aria-label={mn.billing.qrVisualCaption}
    >
      {cells.map((filled, idx) => {
        const r = Math.floor(idx / 9);
        const c = idx % 9;
        return filled ? (
          <rect
            key={idx}
            x={c * 10}
            y={r * 10}
            width={9}
            height={9}
            rx={1.5}
            fill="#0f172a"
          />
        ) : null;
      })}
    </svg>
  );
}

export function ParentBillingScreen({
  activeMember,
  onOpenAdmin,
  onOpenLegal,
}: ParentBillingScreenProps) {
  const { adapter, snapshot, reload } = useData();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [lastEventId, setLastEventId] = useState<string | null>(null);

  if (!snapshot) return null;

  const isOwner = activeMember.role === 'owner';
  const entitlement = evaluateSubscriptionEntitlement(snapshot.subscription);
  const activePlan =
    snapshot.subscriptionPlans.find(
      (p) => p.id === snapshot.subscription.planId,
    ) ?? snapshot.subscriptionPlans[0];

  const pendingInvoice = snapshot.subscriptionInvoices.find(
    (inv) => inv.status === 'pending',
  );

  const handleCreateInvoice = async () => {
    if (!activePlan) return;
    setBusy(true);
    setErrorMessage(null);
    setFeedback(null);
    try {
      await adapter.createSubscriptionInvoice({
        actorId: activeMember.userId,
        planId: activePlan.id,
        idempotencyKey: `inv_${Date.now()}`,
      });
      await reload();
      setFeedback(mn.billing.activeInvoiceTitle);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setBusy(false);
    }
  };

  const runSandboxWebhook = async (
    mode: 'valid' | 'bad_sig' | 'wrong_amount' | 'duplicate',
  ) => {
    const targetInvoice = pendingInvoice ?? snapshot.subscriptionInvoices[0];
    if (!targetInvoice) return;
    setBusy(true);
    setErrorMessage(null);
    setFeedback(null);
    try {
      const eventId =
        mode === 'duplicate' && lastEventId
          ? lastEventId
          : `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const paymentRef = `pay_${Date.now()}`;
      const amountMnt =
        mode === 'wrong_amount'
          ? Math.max(1, targetInvoice.amountMnt - 500)
          : targetInvoice.amountMnt;

      const rawPayload = JSON.stringify({
        event_id: eventId,
        invoice_ref: targetInvoice.providerInvoiceRef,
        payment_ref: paymentRef,
        amount_mnt: amountMnt,
      });

      const signature =
        mode === 'bad_sig'
          ? 'sbx_0000000000000000'
          : computeDeterministicSandboxSignature(
              rawPayload,
              DEMO_SANDBOX_WEBHOOK_KEY,
            );

      const res = await adapter.processSandboxQPayWebhook({
        providerEventId: eventId,
        providerInvoiceRef: targetInvoice.providerInvoiceRef,
        providerPaymentRef: paymentRef,
        amountMnt,
        signature,
        rawPayload,
      });

      if (mode === 'valid') {
        setLastEventId(eventId);
      }
      await reload();

      if (res.status === 'processed') {
        setFeedback(mn.billing.statusLabels.active);
      } else if (res.status === 'duplicate' || res.status === 'already_paid') {
        setFeedback(mn.billing.sandboxDuplicateButton);
      } else {
        setErrorMessage(
          res.errorCode === 'INVALID_SIGNATURE'
            ? mn.admin.signatureInvalidLabel
            : mn.billing.sandboxWrongAmountButton,
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancel = async (reasonNote: string) => {
    setBusy(true);
    setErrorMessage(null);
    setFeedback(null);
    try {
      await adapter.cancelSubscriptionAtPeriodEnd({
        actorId: activeMember.userId,
        reason: reasonNote,
      });
      setCancelModalOpen(false);
      await reload();
      setFeedback(mn.billing.cancelScheduledBadge);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchDemoStatus = async (status: SubscriptionStatus) => {
    setBusy(true);
    setErrorMessage(null);
    setFeedback(null);
    try {
      await adapter.setDemoSubscriptionStatus(status);
      await reload();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
          {mn.billing.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.billing.subtitle}
        </p>
      </div>

      <div className="rounded-2xl border border-teal-200 dark:border-teal-900 bg-teal-50/70 dark:bg-teal-950/30 p-4 space-y-1.5 text-xs sm:text-sm text-teal-950 dark:text-teal-100">
        <p className="font-semibold">{mn.billing.sandboxNotice}</p>
        <p className="text-teal-800 dark:text-teal-200">
          {mn.billing.nonCustodialNotice}
        </p>
      </div>

      {!isOwner && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs sm:text-sm text-amber-900 dark:text-amber-100">
          {mn.billing.ownerOnlyNotice}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm font-medium text-emerald-900 dark:text-emerald-100 flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm font-medium text-rose-900 dark:text-rose-100 flex items-center gap-2"
        >
          <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Одоогийн төлөв + багцын мэдээлэл */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {mn.billing.currentStatusTitle}
              </div>
              <div className="mt-1 text-lg font-extrabold text-slate-900 dark:text-slate-100">
                {mn.billing.statusLabels[entitlement.effectiveStatus]}
              </div>
            </div>
            <CreditCard
              className="h-5 w-5 text-teal-700 dark:text-teal-400 shrink-0"
              aria-hidden="true"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs sm:text-sm">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
              <div className="text-slate-500 dark:text-slate-400">
                {mn.billing.planLabel}
              </div>
              <div className="mt-0.5 font-bold text-slate-900 dark:text-slate-100">
                {activePlan?.name ?? '—'}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
              <div className="text-slate-500 dark:text-slate-400">
                {mn.billing.daysRemainingLabel}
              </div>
              <div className="mt-0.5 font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                {entitlement.daysRemaining} {mn.billing.daysUnit}
              </div>
            </div>
          </div>

          {snapshot.subscription.cancelAtPeriodEnd && (
            <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
              {mn.billing.cancelScheduledBadge}
            </div>
          )}

          {isOwner &&
            !snapshot.subscription.cancelAtPeriodEnd &&
            (snapshot.subscription.status === 'active' ||
              snapshot.subscription.status === 'trialing') && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCancelModalOpen(true)}
                disabled={busy}
              >
                {mn.billing.cancelAutoRenewButton}
              </Button>
            )}
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                {activePlan?.name}
              </div>
              {activePlan && activePlan.priceMnt !== null ? (
                <div className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-teal-700 dark:text-teal-300">
                  {formatMoneyMNT(activePlan.priceMnt).replace('₮', '')}
                  <span className="text-sm font-sans font-semibold ml-1">
                    {mn.billing.monthlyPriceSuffix}
                  </span>
                </div>
              ) : (
                <div className="mt-1 text-sm font-bold text-amber-700 dark:text-amber-300">
                  {mn.billing.priceNotConfiguredTitle}
                </div>
              )}
            </div>
            <Sparkles
              className="h-5 w-5 text-amber-500 shrink-0"
              aria-hidden="true"
            />
          </div>

          {activePlan && (
            <div className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600 dark:text-slate-400">
                <span>
                  {mn.billing.maxChildrenPrefix}{' '}
                  <strong className="font-mono">{activePlan.maxChildren}</strong>
                </span>
                <span>
                  {mn.billing.maxGuardiansPrefix}{' '}
                  <strong className="font-mono">
                    {activePlan.maxGuardians}
                  </strong>
                </span>
              </div>
              <ul className="space-y-1 pt-1">
                {activePlan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <CheckCircle2
                      className="h-4 w-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {activePlan?.priceMnt === null ? (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 space-y-2">
              <p className="text-xs text-amber-900 dark:text-amber-200">
                {mn.billing.priceNotConfiguredDesc}
              </p>
              <Button variant="outline" size="sm" onClick={onOpenAdmin}>
                {mn.billing.goToAdminButton}
              </Button>
            </div>
          ) : (
            <Button
              variant="primary"
              fullWidth
              disabled={!isOwner || busy}
              onClick={() => void handleCreateInvoice()}
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span>{mn.billing.createInvoiceButton}</span>
            </Button>
          )}
        </Card>
      </div>

      {/* Идэвхтэй туршилтын нэхэмжлэх + Sandbox webhook шалгагч */}
      {pendingInvoice && (
        <Card className="p-5 space-y-4 border-teal-300 dark:border-teal-800">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              {mn.billing.activeInvoiceTitle}
            </h2>
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              {mn.billing.invoiceStatusLabels[pendingInvoice.status]}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-start gap-4">
            <SandboxQrGraphic seed={pendingInvoice.providerInvoiceRef} />
            <div className="space-y-2 text-xs sm:text-sm min-w-0 flex-1">
              <div>
                <span className="text-slate-500 dark:text-slate-400">
                  {mn.billing.invoiceAmountLabel}:{' '}
                </span>
                <span className="font-mono tabular-nums font-extrabold text-slate-900 dark:text-slate-100">
                  {formatMoneyMNT(pendingInvoice.amountMnt)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">
                  {mn.billing.invoiceExpiresLabel}:{' '}
                </span>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {formatDateMN(pendingInvoice.expiresAt)}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mn.billing.qrVisualCaption}
              </p>
            </div>
          </div>

          {adapter.mode === 'demo' && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {mn.billing.sandboxSimulateTitle}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy}
                  onClick={() => void runSandboxWebhook('valid')}
                >
                  {mn.billing.sandboxPaySuccessButton}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void runSandboxWebhook('bad_sig')}
                >
                  {mn.billing.sandboxBadSignatureButton}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void runSandboxWebhook('wrong_amount')}
                >
                  {mn.billing.sandboxWrongAmountButton}
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {adapter.mode === 'demo' && lastEventId && (
        <div className="flex items-center justify-end">
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void runSandboxWebhook('duplicate')}
          >
            {mn.billing.sandboxDuplicateButton}
          </Button>
        </div>
      )}

      {/* Туршилтын горимын төлөв шилжүүлэгч */}
      {adapter.mode === 'demo' && (
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert
              className="h-4 w-4 text-teal-700 dark:text-teal-400"
              aria-hidden="true"
            />
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              {mn.billing.demoSimulatorTitle}
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {mn.billing.demoSimulatorDesc}
          </p>
          <div className="flex flex-wrap gap-2">
            {DEMO_STATUS_LIST.map((st) => {
              const active = snapshot.subscription.status === st;
              return (
                <Button
                  key={st}
                  variant={active ? 'primary' : 'outline'}
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleSwitchDemoStatus(st)}
                >
                  {mn.billing.statusLabels[st]}
                </Button>
              );
            })}
          </div>
        </Card>
      )}

      {/* Нэхэмжлэх ба үйл явдлын түүх */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
            {mn.billing.invoicesHistoryTitle}
          </h2>
          {snapshot.subscriptionInvoices.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {mn.billing.invoicesEmpty}
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
              {snapshot.subscriptionInvoices.map((inv) => (
                <li
                  key={inv.id}
                  className="py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {inv.planName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDateMN(inv.issuedAt)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {formatMoneyMNT(inv.amountMnt)}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      {mn.billing.invoiceStatusLabels[inv.status]}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
            {mn.billing.eventsHistoryTitle}
          </h2>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
            {snapshot.subscriptionEvents.slice(0, 8).map((ev) => (
              <li key={ev.id} className="py-2.5 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {mn.billing.statusLabels[ev.newStatus]}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {formatDateMN(ev.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {ev.reason}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Хуулийн баримт бичгийн холбоос */}
      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
          <FileText
            className="h-4 w-4 text-teal-700 dark:text-teal-400"
            aria-hidden="true"
          />
          <span>{mn.billing.legalLinksTitle}</span>
        </div>
        <Button variant="outline" size="sm" onClick={onOpenLegal}>
          {mn.billing.openLegalButton}
        </Button>
      </Card>

      <ConfirmDialog
        open={cancelModalOpen}
        title={mn.billing.cancelConfirmTitle}
        description={mn.billing.cancelConfirmDesc}
        confirmLabel={mn.common.confirm}
        cancelLabel={mn.common.cancel}
        variant="danger"
        isSubmitting={busy}
        noteConfig={{
          label: mn.billing.cancelReasonLabel,
          placeholder: mn.billing.cancelReasonPlaceholder,
          required: false,
        }}
        onCancel={() => setCancelModalOpen(false)}
        onConfirm={({ note }) => void handleConfirmCancel(note)}
      />
    </div>
  );
}
