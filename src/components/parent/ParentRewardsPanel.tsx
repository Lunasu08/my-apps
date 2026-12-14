import { useState } from 'react';
import { CheckCircle2, Gift, Ticket } from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { getParentCapabilities } from '@/src/domain';
import { useData } from '@/src/context/DataContext';
import { formatDateMN } from '@/src/utils/format';
import type { AuthenticatedParentMember } from '@/src/components/parent/ParentPinLockScreen';
import type { NonCashReward } from '@/src/types/domain';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';
import { ConfirmDialog } from '@/src/components/ui/ConfirmDialog';

interface ParentRewardsPanelProps {
  activeMember: AuthenticatedParentMember;
  childFilter: string;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function ParentRewardsPanel({
  activeMember,
  childFilter,
  onSuccess,
  onError,
}: ParentRewardsPanelProps) {
  const { adapter, snapshot } = useData();
  const caps = getParentCapabilities(activeMember.role);

  const [pendingFulfill, setPendingFulfill] = useState<NonCashReward | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!snapshot) return null;

  const childMap = new Map(snapshot.children.map((c) => [c.id, c]));
  const rewards = snapshot.nonCashRewards
    .filter((r) => childFilter === 'all' || r.childId === childFilter)
    .sort((a, b) => b.grantedAt.localeCompare(a.grantedAt));

  const requestedList = rewards.filter((r) => r.status === 'requested');
  const grantedList = rewards.filter((r) => r.status === 'granted');
  const fulfilledList = rewards.filter((r) => r.status === 'fulfilled');

  const handleConfirmFulfill = async () => {
    if (!pendingFulfill || !caps.canManageCashAndWishes) return;
    setIsSubmitting(true);
    try {
      await adapter.fulfillNonCashReward({
        actorId: activeMember.userId,
        rewardId: pendingFulfill.id,
        idempotencyKey: `fulfill_ncr_${pendingFulfill.id}_${Date.now()}`,
      });
      setPendingFulfill(null);
      onSuccess(mn.parentUI.rewards.fulfillSuccess);
    } catch (err) {
      setPendingFulfill(null);
      onError(err instanceof Error ? err.message : mn.common.unknownError);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderRewardRow = (reward: NonCashReward) => {
    const child = childMap.get(reward.childId);
    const childName = child?.name ?? reward.childId;
    return (
      <div
        key={reward.id}
        className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
            <span className="font-bold text-slate-900 dark:text-slate-100">
              {child ? `${child.avatarEmoji} ${childName}` : childName}
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {reward.title}
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span
              className={[
                'font-semibold',
                reward.status === 'fulfilled'
                  ? 'text-teal-700 dark:text-teal-300'
                  : reward.status === 'requested'
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-slate-600 dark:text-slate-300',
              ].join(' ')}
            >
              {mn.childUI.achievements.rewardStates[reward.status]}
            </span>
          </div>
          {reward.description ? (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {reward.description}
            </p>
          ) : null}
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {mn.childUI.achievements.rewardGrantedPrefix}{' '}
            {formatDateMN(reward.grantedAt)}
            {reward.requestedAt
              ? ` · ${mn.childUI.achievements.rewardRequestedPrefix} ${formatDateMN(reward.requestedAt)}`
              : ''}
            {reward.fulfilledAt
              ? ` · ${mn.childUI.achievements.rewardFulfilledPrefix} ${formatDateMN(reward.fulfilledAt)}`
              : ''}
          </div>
        </div>

        {caps.canManageCashAndWishes && reward.status !== 'fulfilled' ? (
          <Button
            variant="primary"
            size="sm"
            className="shrink-0"
            onClick={() => setPendingFulfill(reward)}
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{mn.parentUI.rewards.markFulfilledButton}</span>
          </Button>
        ) : null}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Ticket
              className="h-5 w-5 text-teal-700 dark:text-teal-400"
              aria-hidden="true"
            />
            <span>{mn.parentUI.rewards.sectionTitle}</span>
          </CardTitle>
          <CardDescription>{mn.parentUI.rewards.sectionSubtitle}</CardDescription>
        </CardHeader>
      </Card>

      {rewards.length === 0 ? (
        <Card>
          <div className="py-8 text-center space-y-1.5">
            <Gift className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              {mn.parentUI.rewards.emptyTitle}
            </p>
          </div>
        </Card>
      ) : (
        <>
          {requestedList.length > 0 ? (
            <Card className="border-amber-300 dark:border-amber-800">
              <CardHeader>
                <CardTitle className="text-amber-800 dark:text-amber-300">
                  {mn.parentUI.rewards.queueRequested}
                </CardTitle>
              </CardHeader>
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {requestedList.map(renderRewardRow)}
              </div>
            </Card>
          ) : null}

          {grantedList.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>{mn.parentUI.rewards.queueGranted}</CardTitle>
              </CardHeader>
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {grantedList.map(renderRewardRow)}
              </div>
            </Card>
          ) : null}

          {fulfilledList.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>{mn.parentUI.rewards.queueFulfilled}</CardTitle>
              </CardHeader>
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {fulfilledList.map(renderRewardRow)}
              </div>
            </Card>
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingFulfill)}
        title={mn.parentUI.rewards.confirmFulfillTitle}
        description={mn.parentUI.rewards.confirmFulfillDesc}
        variant="primary"
        isSubmitting={isSubmitting}
        details={
          pendingFulfill
            ? [
                {
                  label: mn.app.switchToChild,
                  value:
                    childMap.get(pendingFulfill.childId)?.name ??
                    pendingFulfill.childId,
                },
                { label: mn.glossary.reward, value: pendingFulfill.title },
              ]
            : undefined
        }
        onCancel={() => setPendingFulfill(null)}
        onConfirm={() => void handleConfirmFulfill()}
      />
    </div>
  );
}
