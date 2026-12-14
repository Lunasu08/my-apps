import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/src/lib/supabaseClient';
import { useData } from '@/src/context/DataContext';
import {
  parseVerifiedClaims,
  type AcceptInvitationInput,
  type CreatedFamilyInvitation,
  type CreateFamilyInput,
  type CreateInvitationInput,
  type VerifiedSessionClaims,
} from '@/src/types/auth';
import { translateAuthError } from '@/src/utils/authErrors';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  claims: VerifiedSessionClaims;
  isAuthLoading: boolean;
  isAuthenticated: boolean;
  isRevokedSession: boolean;
  needsFamilySetup: boolean;
  authError: string | null;
  authNotice: string | null;
  clearMessages: () => void;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signUpWithEmail: (
    email: string,
    password: string,
    displayName: string,
  ) => Promise<{ ok: boolean; needsEmailConfirmation: boolean }>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  createFamily: (input: CreateFamilyInput) => Promise<boolean>;
  createInvitation: (
    input: CreateInvitationInput,
  ) => Promise<CreatedFamilyInvitation>;
  acceptInvitation: (input: AcceptInvitationInput) => Promise<boolean>;
  revokeInvitation: (invitationId: string) => Promise<void>;
  revokeChildSession: (childId?: string) => Promise<void>;
  refreshClaims: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const EMPTY_CLAIMS: VerifiedSessionClaims = {
  appRole: null,
  memberRole: null,
  familyId: null,
  childId: null,
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { adapterMode, snapshot, reload } = useData();
  const [session, setSession] = useState<Session | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(
    adapterMode === 'supabase',
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    if (adapterMode !== 'supabase') {
      setSession(null);
      setIsAuthLoading(false);
      setAuthError(null);
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setSession(null);
      setIsAuthLoading(false);
      return;
    }

    let mounted = true;
    setIsAuthLoading(true);

    void client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          setAuthError(translateAuthError(error));
          setSession(null);
        } else {
          setSession(data.session ?? null);
        }
        setIsAuthLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setAuthError(translateAuthError(err));
        setIsAuthLoading(false);
      });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      if (nextSession) {
        void reload();
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [adapterMode, reload]);

  const user = session?.user ?? null;

  const claims = useMemo<VerifiedSessionClaims>(
    () => (user ? parseVerifiedClaims(user) : EMPTY_CLAIMS),
    [user],
  );

  const isRevokedSession = claims.appRole === 'revoked';
  const isAuthenticated = Boolean(session && user && !isRevokedSession);

  // Хэрэв эцэг эхээр нэвтэрсэн ч гэр бүл үүсгээгүй/нэгдээгүй бол onboarding харуулна
  const needsFamilySetup =
    adapterMode === 'supabase' &&
    isAuthenticated &&
    claims.appRole !== 'child' &&
    !claims.familyId &&
    !snapshot?.family?.id;

  const clearMessages = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const refreshClaims = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    const { data, error } = await client.auth.refreshSession();
    if (!error && data.session) {
      setSession(data.session);
    }
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      const client = getSupabaseClient();
      if (!client) {
        setAuthError('Серверийн тохиргоо хийгдээгүй байна.');
        return false;
      }
      setAuthError(null);
      setAuthNotice(null);

      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        setAuthError(translateAuthError(error));
        return false;
      }

      setSession(data.session ?? null);
      await reload();
      return true;
    },
    [reload],
  );

  const signUpWithEmail = useCallback(
    async (
      email: string,
      password: string,
      displayName: string,
    ): Promise<{ ok: boolean; needsEmailConfirmation: boolean }> => {
      const client = getSupabaseClient();
      if (!client) {
        setAuthError('Серверийн тохиргоо хийгдээгүй байна.');
        return { ok: false, needsEmailConfirmation: false };
      }
      setAuthError(null);
      setAuthNotice(null);

      const redirectTo =
        typeof window !== 'undefined' ? window.location.origin : undefined;

      const { data, error } = await client.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          emailRedirectTo: redirectTo,
          // Анхаар: display_name нь зөвхөн харуулах нэр — эрхийн claim-д огт ашиглахгүй
          data: { display_name: displayName.trim() },
        },
      });

      if (error) {
        setAuthError(translateAuthError(error));
        return { ok: false, needsEmailConfirmation: false };
      }

      if (data.session) {
        setSession(data.session);
        await reload();
        return { ok: true, needsEmailConfirmation: false };
      }

      setAuthNotice(
        'Баталгаажуулах холбоосыг таны имэйл рүү илгээлээ. Имэйлээ шалгаад баталгаажуулсны дараа нэвтэрнэ үү.',
      );
      return { ok: true, needsEmailConfirmation: true };
    },
    [reload],
  );

  const sendPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    const client = getSupabaseClient();
    if (!client) {
      setAuthError('Серверийн тохиргоо хийгдээгүй байна.');
      return false;
    }
    setAuthError(null);
    setAuthNotice(null);

    const redirectTo =
      typeof window !== 'undefined' ? window.location.origin : undefined;

    const { error } = await client.auth.resetPasswordForEmail(
      email.trim().toLowerCase(),
      { redirectTo },
    );

    if (error) {
      setAuthError(translateAuthError(error));
      return false;
    }

    setAuthNotice(
      'Нууц үг сэргээх холбоосыг таны имэйл хаяг руу илгээлээ. Хайрцгаа шалгана уу.',
    );
    return true;
  }, []);

  const revokeChildSession = useCallback(async (childId?: string) => {
    const client = getSupabaseClient();
    if (!client) return;
    try {
      await client.functions.invoke('verify-pin', {
        body: { action: 'logout_child', childId },
      });
    } catch {
      // Сервер талын цуцлалт амжилтгүй болсон ч локал гаралтыг үргэлжлүүлнэ
    }
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setSession(null);
      return;
    }
    setAuthError(null);
    setAuthNotice(null);

    if (claims.appRole === 'child') {
      await revokeChildSession(claims.childId ?? undefined);
    }

    await client.auth.signOut();
    setSession(null);
  }, [claims.appRole, claims.childId, revokeChildSession]);

  const createFamily = useCallback(
    async (input: CreateFamilyInput): Promise<boolean> => {
      const client = getSupabaseClient();
      if (!client || !user?.email) {
        setAuthError('Гэр бүл үүсгэхийн тулд эхлээд нэвтэрнэ үү.');
        return false;
      }
      setAuthError(null);
      setAuthNotice(null);

      const { error } = await client.rpc('create_family', {
        p_name: input.name.trim(),
        p_display_name: input.displayName.trim(),
        p_email: user.email,
        p_parent_pin: input.parentPin?.trim() || null,
      });

      if (error) {
        setAuthError(translateAuthError(error));
        return false;
      }

      // Custom Access Token Hook-оор шинэ family_id, member_role='owner' claim авна
      await refreshClaims();
      await reload();
      return true;
    },
    [user?.email, refreshClaims, reload],
  );

  const createInvitation = useCallback(
    async (input: CreateInvitationInput): Promise<CreatedFamilyInvitation> => {
      const client = getSupabaseClient();
      if (!client) {
        throw new Error('Серверийн тохиргоо хийгдээгүй байна.');
      }

      const { data, error } = await client.rpc('create_family_invitation', {
        p_family_id: input.familyId,
        p_email: input.email.trim().toLowerCase(),
        p_relationship_label: input.relationshipLabel.trim(),
        p_role: input.role,
      });

      if (error || !data) {
        throw new Error(translateAuthError(error));
      }

      const row = data as Record<string, unknown>;
      return {
        id: String(row.id),
        familyId: String(row.family_id),
        email: String(row.email),
        relationshipLabel: String(row.relationship_label ?? ''),
        role: row.role === 'viewer' ? 'viewer' : 'guardian',
        expiresAt: String(row.expires_at),
        inviteCode: String(row.invite_code),
      };
    },
    [],
  );

  const acceptInvitation = useCallback(
    async (input: AcceptInvitationInput): Promise<boolean> => {
      const client = getSupabaseClient();
      if (!client) {
        setAuthError('Серверийн тохиргоо хийгдээгүй байна.');
        return false;
      }
      setAuthError(null);
      setAuthNotice(null);

      const { error } = await client.rpc('accept_family_invitation', {
        p_invite_code: input.inviteCode.trim(),
        p_display_name: input.displayName.trim(),
        p_parent_pin: input.parentPin.trim(),
      });

      if (error) {
        setAuthError(translateAuthError(error));
        return false;
      }

      await refreshClaims();
      await reload();
      return true;
    },
    [refreshClaims, reload],
  );

  const revokeInvitation = useCallback(async (invitationId: string) => {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Серверийн тохиргоо хийгдээгүй байна.');
    }
    const { error } = await client.rpc('revoke_family_invitation', {
      p_invitation_id: invitationId,
    });
    if (error) {
      throw new Error(translateAuthError(error));
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        claims,
        isAuthLoading,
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
        createInvitation,
        acceptInvitation,
        revokeInvitation,
        revokeChildSession,
        refreshClaims,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
