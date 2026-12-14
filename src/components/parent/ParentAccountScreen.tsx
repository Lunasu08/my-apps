import React, { useState } from 'react';
import { Check, Copy, Download, LogOut, ShieldCheck, UserPlus } from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { useAuth } from '@/src/context/AuthContext';
import { useData } from '@/src/context/DataContext';
import type { CreatedFamilyInvitation } from '@/src/types/auth';
import type { AuthenticatedParentMember } from '@/src/components/parent/ParentPinLockScreen';
import { Button } from '@/src/components/ui/Button';
import { Card } from '@/src/components/ui/Card';
import { PushNotificationCard } from '@/src/components/ui/PushNotificationCard';
import { downloadProjectArchive } from '@/src/utils/downloadArchive';

interface ParentAccountScreenProps {
  activeMember: AuthenticatedParentMember;
}

export function ParentAccountScreen({
  activeMember,
}: ParentAccountScreenProps) {
  const { snapshot, adapterMode } = useData();
  const { user, claims, createInvitation, signOut } = useAuth();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRelation, setInviteRelation] = useState('');
  const [inviteRole, setInviteRole] = useState<'guardian' | 'viewer'>(
    'guardian',
  );
  const [isCreating, setIsCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdInvite, setCreatedInvite] =
    useState<CreatedFamilyInvitation | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloadingArchive, setDownloadingArchive] = useState(false);

  const isOwner = activeMember.role === 'owner';
  const effectiveRoleLabel =
    activeMember.role === 'owner'
      ? mn.parentUI.roles.owner
      : activeMember.role === 'guardian'
        ? mn.parentUI.roles.guardian
        : mn.parentUI.roles.viewer;

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot?.family?.id) return;
    setErrorMsg(null);
    setCreatedInvite(null);

    const trimmedEmail = inviteEmail.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg(mn.auth.validationEmailRequired);
      return;
    }

    setIsCreating(true);
    try {
      const result = await createInvitation({
        familyId: snapshot.family.id,
        email: trimmedEmail,
        relationshipLabel: inviteRelation.trim(),
        role: inviteRole,
      });
      setCreatedInvite(result);
      setInviteEmail('');
      setInviteRelation('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopyCode = async () => {
    if (!createdInvite?.inviteCode || typeof navigator === 'undefined') return;
    try {
      await navigator.clipboard.writeText(createdInvite.inviteCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-slate-100">
          {mn.auth.accountScreenTitle}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.auth.accountScreenSubtitle}
        </p>
      </div>

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 flex items-center justify-center">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-bold text-base text-slate-900 dark:text-slate-100">
                {mn.auth.securityCardTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mn.auth.securityClaimRoleLabel}: {effectiveRoleLabel}
              </p>
            </div>
          </div>

          {adapterMode === 'supabase' && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void signOut()}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{mn.auth.signOutButton}</span>
            </Button>
          )}
        </div>

        {user?.email && (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-300">
            <span className="font-semibold">{mn.auth.signedInAsLabel}:</span>{' '}
            <span>{user.email}</span>
          </div>
        )}

        <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
          <p>{mn.auth.securityServerVerifiedNote}</p>
          <p>{mn.auth.securityPinPolicyNote}</p>
          {adapterMode === 'supabase' && claims.familyId && (
            <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {snapshot?.family.name}
            </p>
          )}
        </div>
      </Card>

      <PushNotificationCard />

      <Card className="p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="font-bold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-teal-600 dark:text-teal-400" aria-hidden="true" />
            <span>{mn.auth.inviteSectionTitle}</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {mn.auth.inviteSectionDesc}
          </p>
        </div>

        {adapterMode !== 'supabase' ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 dark:border-amber-900/50 dark:bg-amber-950/30 px-3.5 py-3 text-xs text-amber-900 dark:text-amber-200">
            {mn.auth.inviteDemoModeNote}
          </div>
        ) : !isOwner ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50 px-3.5 py-3 text-xs text-slate-600 dark:text-slate-400">
            {mn.auth.inviteOwnerOnlyNote}
          </div>
        ) : (
          <form onSubmit={handleCreateInvite} className="space-y-3.5">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
              >
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="invite-email"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.auth.inviteEmailLabel}
                </label>
                <input
                  id="invite-email"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder={mn.auth.emailPlaceholder}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="invite-relation"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.auth.inviteRelationLabel}
                </label>
                <input
                  id="invite-relation"
                  type="text"
                  value={inviteRelation}
                  onChange={(e) => setInviteRelation(e.target.value)}
                  placeholder={mn.auth.inviteRelationPlaceholder}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="invite-role"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {mn.auth.inviteRoleLabel}
              </label>
              <select
                id="invite-role"
                value={inviteRole}
                onChange={(e) =>
                  setInviteRole(
                    e.target.value === 'viewer' ? 'viewer' : 'guardian',
                  )
                }
                className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="guardian">{mn.parentUI.roles.guardian}</option>
                <option value="viewer">{mn.parentUI.roles.viewer}</option>
              </select>
            </div>

            <Button type="submit" disabled={isCreating}>
              {isCreating ? mn.auth.submittingLabel : mn.auth.createInviteButton}
            </Button>

            {createdInvite && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 dark:border-emerald-900/50 dark:bg-emerald-950/30 p-4 space-y-2.5">
                <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                  {mn.auth.inviteCreatedTitle}
                </p>
                <p className="text-xs text-emerald-800 dark:text-emerald-300">
                  {mn.auth.inviteCreatedHint}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="flex-1 min-w-0 break-all rounded-lg bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 border border-emerald-200 dark:border-emerald-800">
                    {createdInvite.inviteCode}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleCopyCode()}
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {copied ? mn.auth.copiedCodeButton : mn.auth.copyCodeButton}
                    </span>
                  </Button>
                </div>
              </div>
            )}
          </form>
        )}
      </Card>

      <Card className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0 flex-1">
          <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
            {mn.pwa.archiveTitle}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {mn.pwa.archiveDesc}
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          disabled={downloadingArchive}
          onClick={() => {
            setDownloadingArchive(true);
            void downloadProjectArchive().finally(() =>
              setDownloadingArchive(false),
            );
          }}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>
            {downloadingArchive
              ? mn.common.loading
              : mn.pwa.archiveDownloadButton}
          </span>
        </Button>
      </Card>
    </div>
  );
}
