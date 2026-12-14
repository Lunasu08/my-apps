import type { FamilyMemberRole } from '@/src/types/domain';

export type VerifiedAppRole = 'parent' | 'child' | 'admin' | 'revoked' | null;

/**
 * §3. Зөвхөн сервер талд (Custom Access Token Hook + app_metadata) тогтоогддог
 * JWT claim бүтэц. Клиент user_metadata эсвэл дотоод state-ээс хэзээ ч авахгүй.
 */
export interface VerifiedSessionClaims {
  appRole: VerifiedAppRole;
  memberRole: FamilyMemberRole | null;
  familyId: string | null;
  childId: string | null;
}

export interface PinEdgeFunctionResponse {
  success: boolean;
  lockedUntil: string | null;
  remainingAttempts: number;
  reason?: string;
  message?: string;
  tokenHash?: string | null;
  expiresAt?: string | null;
  claims?: VerifiedSessionClaims;
}

export interface CreatedFamilyInvitation {
  id: string;
  familyId: string;
  email: string;
  relationshipLabel: string;
  role: 'guardian' | 'viewer';
  expiresAt: string;
  inviteCode: string;
}

export interface CreateFamilyInput {
  name: string;
  displayName: string;
  parentPin?: string;
}

export interface CreateInvitationInput {
  familyId: string;
  email: string;
  relationshipLabel: string;
  role: 'guardian' | 'viewer';
}

export interface AcceptInvitationInput {
  inviteCode: string;
  displayName: string;
  parentPin: string;
}

const VALID_MEMBER_ROLES = new Set<FamilyMemberRole>([
  'owner',
  'guardian',
  'viewer',
]);

const VALID_APP_ROLES = new Set<Exclude<VerifiedAppRole, null>>([
  'parent',
  'child',
  'admin',
  'revoked',
]);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readUuid(value: unknown): string | null {
  return typeof value === 'string' && UUID_RE.test(value) ? value : null;
}

/**
 * Зөвхөн Supabase-ийн баталгаажсан app_metadata-аас claim уншина.
 * user_metadata-г хэзээ ч уншихгүй — клиент өөртөө эрх олгох боломжгүй.
 */
export function parseVerifiedClaims(
  user:
    | {
        app_metadata?: Record<string, unknown> | null;
        user_metadata?: Record<string, unknown> | null;
      }
    | null
    | undefined,
): VerifiedSessionClaims {
  const appMeta = user?.app_metadata;
  if (!appMeta || typeof appMeta !== 'object') {
    return {
      appRole: null,
      memberRole: null,
      familyId: null,
      childId: null,
    };
  }

  const rawAppRole = appMeta.app_role;
  const appRole: VerifiedAppRole =
    typeof rawAppRole === 'string' &&
    VALID_APP_ROLES.has(rawAppRole as Exclude<VerifiedAppRole, null>)
      ? (rawAppRole as VerifiedAppRole)
      : null;

  const rawMemberRole = appMeta.member_role;
  const memberRole: FamilyMemberRole | null =
    appRole === 'parent' &&
    typeof rawMemberRole === 'string' &&
    VALID_MEMBER_ROLES.has(rawMemberRole as FamilyMemberRole)
      ? (rawMemberRole as FamilyMemberRole)
      : null;

  const familyId = appRole === 'revoked' ? null : readUuid(appMeta.family_id);
  const childId = appRole === 'child' ? readUuid(appMeta.child_id) : null;

  return {
    appRole,
    memberRole,
    familyId,
    childId,
  };
}
