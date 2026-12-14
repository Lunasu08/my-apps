import React, { useState } from 'react';
import {
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { useAuth } from '@/src/context/AuthContext';
import { useData } from '@/src/context/DataContext';
import { Button } from '@/src/components/ui/Button';
import { Card } from '@/src/components/ui/Card';

type AuthTab = 'sign_in' | 'sign_up' | 'reset';
type OnboardingTab = 'create_family' | 'accept_invite';

export function ParentAuthScreen() {
  const {
    user,
    isAuthenticated,
    isRevokedSession,
    needsFamilySetup,
    authError,
    authNotice,
    clearMessages,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    signOut,
    createFamily,
    acceptInvitation,
  } = useAuth();
  const { switchAdapterMode } = useData();

  const [authTab, setAuthTab] = useState<AuthTab>('sign_in');
  const [onboardingTab, setOnboardingTab] =
    useState<OnboardingTab>('create_family');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');

  const [familyName, setFamilyName] = useState('');
  const [ownerDisplayName, setOwnerDisplayName] = useState('');
  const [parentPin, setParentPin] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  const [localError, setLocalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const visibleError = localError ?? authError;

  const handleTabSwitch = (nextTab: AuthTab) => {
    setAuthTab(nextTab);
    setLocalError(null);
    clearMessages();
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearMessages();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError(mn.auth.validationEmailRequired);
      return;
    }

    if (authTab === 'reset') {
      setIsSubmitting(true);
      await sendPasswordReset(trimmedEmail);
      setIsSubmitting(false);
      return;
    }

    if (password.length < 8) {
      setLocalError(mn.auth.validationPasswordLength);
      return;
    }

    if (authTab === 'sign_up' && displayName.trim().length < 1) {
      setLocalError(mn.auth.validationDisplayNameRequired);
      return;
    }

    setIsSubmitting(true);
    if (authTab === 'sign_in') {
      await signInWithEmail(trimmedEmail, password);
    } else {
      await signUpWithEmail(trimmedEmail, password, displayName.trim());
    }
    setIsSubmitting(false);
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearMessages();

    if (!/^\d{6}$/.test(parentPin.trim())) {
      setLocalError(mn.auth.validationParentPin);
      return;
    }

    if (ownerDisplayName.trim().length < 1) {
      setLocalError(mn.auth.validationDisplayNameRequired);
      return;
    }

    if (onboardingTab === 'create_family') {
      if (familyName.trim().length < 1) {
        setLocalError(mn.auth.validationFamilyNameRequired);
        return;
      }
      setIsSubmitting(true);
      await createFamily({
        name: familyName.trim(),
        displayName: ownerDisplayName.trim(),
        parentPin: parentPin.trim(),
      });
      setIsSubmitting(false);
      return;
    }

    if (inviteCode.trim().length < 16) {
      setLocalError(mn.auth.validationInviteCodeRequired);
      return;
    }

    setIsSubmitting(true);
    await acceptInvitation({
      inviteCode: inviteCode.trim(),
      displayName: ownerDisplayName.trim(),
      parentPin: parentPin.trim(),
    });
    setIsSubmitting(false);
  };

  if (isRevokedSession) {
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        <Card className="p-6 space-y-4 text-center">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 flex items-center justify-center">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-xl font-extrabold text-slate-900 dark:text-slate-100">
            {mn.auth.sessionRevokedTitle}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {mn.auth.sessionRevokedDesc}
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <Button onClick={() => void signOut()} className="w-full">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{mn.auth.signOutButton}</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => switchAdapterMode('demo')}
              className="w-full"
            >
              {mn.auth.switchToDemoButton}
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (isAuthenticated && needsFamilySetup) {
    return (
      <div className="mx-auto max-w-md px-4 py-8">
        <Card className="p-6 space-y-5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300">
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>{mn.app.name}</span>
              </span>
              <button
                type="button"
                onClick={() => void signOut()}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
              >
                {mn.auth.signOutButton}
              </button>
            </div>
            <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {mn.auth.onboardingTitle}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {mn.auth.onboardingSubtitle}
            </p>
            {user?.email && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mn.auth.signedInAsLabel}: {user.email}
              </p>
            )}
          </div>

          <div
            role="tablist"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={onboardingTab === 'create_family'}
              onClick={() => {
                setOnboardingTab('create_family');
                setLocalError(null);
                clearMessages();
              }}
              className={[
                'min-h-[40px] rounded-lg text-xs font-bold transition-colors cursor-pointer',
                onboardingTab === 'create_family'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-teal-300'
                  : 'text-slate-600 dark:text-slate-400',
              ].join(' ')}
            >
              {mn.auth.tabCreateFamily}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={onboardingTab === 'accept_invite'}
              onClick={() => {
                setOnboardingTab('accept_invite');
                setLocalError(null);
                clearMessages();
              }}
              className={[
                'min-h-[40px] rounded-lg text-xs font-bold transition-colors cursor-pointer',
                onboardingTab === 'accept_invite'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-teal-300'
                  : 'text-slate-600 dark:text-slate-400',
              ].join(' ')}
            >
              {mn.auth.tabAcceptInvite}
            </button>
          </div>

          {visibleError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
            >
              {visibleError}
            </div>
          )}

          <form onSubmit={handleOnboardingSubmit} className="space-y-4">
            {onboardingTab === 'create_family' ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-family-name"
                  className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
                >
                  {mn.auth.familyNameLabel}
                </label>
                <input
                  id="auth-family-name"
                  type="text"
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  placeholder={mn.auth.familyNamePlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-invite-code"
                  className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
                >
                  {mn.auth.inviteCodeLabel}
                </label>
                <input
                  id="auth-invite-code"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder={mn.auth.inviteCodePlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-owner-display-name"
                className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
              >
                {mn.auth.displayNameLabel}
              </label>
              <input
                id="auth-owner-display-name"
                type="text"
                value={ownerDisplayName}
                onChange={(e) => setOwnerDisplayName(e.target.value)}
                placeholder={mn.auth.displayNamePlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-parent-pin"
                className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
              >
                {mn.auth.parentPinLabel}
              </label>
              <input
                id="auth-parent-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={parentPin}
                onChange={(e) =>
                  setParentPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder={mn.auth.parentPinPlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-mono tracking-widest text-slate-900 dark:text-slate-100"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mn.auth.parentPinHint}
              </p>
            </div>

            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[46px]"
            >
              {isSubmitting
                ? mn.auth.submittingLabel
                : onboardingTab === 'create_family'
                  ? mn.auth.createFamilyButton
                  : mn.auth.acceptInviteButton}
            </Button>
          </form>

          <Button
            variant="outline"
            onClick={() => switchAdapterMode('demo')}
            className="w-full"
          >
            {mn.auth.switchToDemoButton}
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <Card className="p-6 space-y-5">
        <div className="space-y-1.5 text-center">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 flex items-center justify-center">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {mn.app.name}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {mn.auth.brandSubtitle}
          </p>
        </div>

        <div
          role="tablist"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800"
        >
          {(
            [
              { id: 'sign_in', label: mn.auth.tabSignIn },
              { id: 'sign_up', label: mn.auth.tabSignUp },
              { id: 'reset', label: mn.auth.tabReset },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={authTab === tab.id}
              onClick={() => handleTabSwitch(tab.id)}
              className={[
                'min-h-[38px] px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                authTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-teal-300'
                  : 'text-slate-600 dark:text-slate-400',
              ].join(' ')}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {visibleError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
          >
            {visibleError}
          </div>
        )}

        {authNotice && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            {authNotice}
          </div>
        )}

        <form onSubmit={handleAuthSubmit} className="space-y-4">
          {authTab === 'sign_up' && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-display-name"
                className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
              >
                {mn.auth.displayNameLabel}
              </label>
              <input
                id="auth-display-name"
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={mn.auth.displayNamePlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="auth-email"
              className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
            >
              {mn.auth.emailLabel}
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={mn.auth.emailPlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {authTab !== 'reset' && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
              >
                {mn.auth.passwordLabel}
              </label>
              <div className="relative">
                <KeyRound
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={
                    authTab === 'sign_in' ? 'current-password' : 'new-password'
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mn.auth.passwordPlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[46px]"
          >
            {authTab === 'sign_in' ? (
              <LogIn className="h-4 w-4" aria-hidden="true" />
            ) : authTab === 'sign_up' ? (
              <UserPlus className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Mail className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {isSubmitting
                ? mn.auth.submittingLabel
                : authTab === 'sign_in'
                  ? mn.auth.signInButton
                  : authTab === 'sign_up'
                    ? mn.auth.signUpButton
                    : mn.auth.resetButton}
            </span>
          </Button>
        </form>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button
            variant="outline"
            onClick={() => switchAdapterMode('demo')}
            className="w-full"
          >
            {mn.auth.switchToDemoButton}
          </Button>
        </div>
      </Card>
    </div>
  );
}
