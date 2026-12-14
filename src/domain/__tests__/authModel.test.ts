import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { parseVerifiedClaims } from '@/src/types/auth';
import { translateAuthError } from '@/src/utils/authErrors';
import { SupabaseDataAdapter } from '@/src/data/SupabaseDataAdapter';

const ROOT_DIR = process.cwd();
const SUPABASE_DIR = path.join(ROOT_DIR, 'supabase');
const AUTH_SQL = fs.readFileSync(
  path.join(SUPABASE_DIR, 'migrations/202612100005_auth_hook_and_invitations.sql'),
  'utf8',
);
const VERIFY_PIN_FN = fs.readFileSync(
  path.join(SUPABASE_DIR, 'functions/verify-pin/index.ts'),
  'utf8',
);
const CONFIG_TOML = fs.readFileSync(
  path.join(SUPABASE_DIR, 'config.toml'),
  'utf8',
);

const FAM_UUID = '11111111-1111-4111-8111-111111111111';
const CHILD_UUID = '22222222-2222-4222-8222-222222222222';

describe('§3: Нэвтрэлтийн загвар, verify-pin Edge Function, claim ба Монгол имэйл (Алхам 12)', () => {
  it('translateAuthError нь бүх Supabase Auth англи алдааг цэвэр Монгол кирилл рүү хөрвүүлнэ', () => {
    const sampleErrors = [
      { code: 'invalid_credentials', message: 'Invalid login credentials' },
      { code: 'email_not_confirmed', message: 'Email not confirmed' },
      { code: 'user_already_exists', message: 'User already registered' },
      { code: 'weak_password', message: 'Password should be at least 8 characters' },
      { code: 'over_request_rate_limit', message: 'For security purposes, you can only request this after 60 seconds.' },
      { code: 'otp_expired', message: 'Token has expired or is invalid' },
      { code: 'same_password', message: 'New password should be different from the old password.' },
      { code: 'session_expired', message: 'JWT expired' },
      { message: 'Failed to fetch' },
      { code: '42501', message: 'new row violates row-level security policy' },
      { code: '23505', message: 'duplicate key value violates unique constraint' },
      { status: 429, message: 'Too many requests' },
      { status: 423, message: 'Locked' },
    ];

    for (const err of sampleErrors) {
      const translated = translateAuthError(err);
      expect(translated.length).toBeGreaterThan(5);
      expect(translated).toMatch(/[А-Яа-яӨөҮүЁё]/);
      expect(translated).not.toMatch(/[A-Za-z]/);
    }

    // Монголоор ирсэн RPC алдааг өөрчлөхгүй хэвээр хадгална
    expect(
      translateAuthError({ message: 'Эцэг эхийн ПИН нь аюулгүй 6 оронтой тоо байх ёстой.' }),
    ).toBe('Эцэг эхийн ПИН нь аюулгүй 6 оронтой тоо байх ёстой.');
  });

  it('parseVerifiedClaims нь зөвхөн app_metadata-д итгэж, user_metadata-аас claim хуурамчаар авахгүй', () => {
    // Клиент user_metadata дотор owner гэж хуурамчаар бичсэн ч ОГТ тооцохгүй
    const spoofed = parseVerifiedClaims({
      app_metadata: {},
      user_metadata: {
        app_role: 'parent',
        member_role: 'owner',
        family_id: FAM_UUID,
        child_id: CHILD_UUID,
      },
    });
    expect(spoofed).toEqual({
      appRole: null,
      memberRole: null,
      familyId: null,
      childId: null,
    });

    // Серверийн Custom Access Token Hook-оор бичигдсэн эцэг эхийн claim
    const parentClaims = parseVerifiedClaims({
      app_metadata: {
        app_role: 'parent',
        member_role: 'guardian',
        family_id: FAM_UUID,
        child_id: CHILD_UUID, // parent дээр child_id үргэлж null болж цэвэрлэгдэнэ
      },
    });
    expect(parentClaims).toEqual({
      appRole: 'parent',
      memberRole: 'guardian',
      familyId: FAM_UUID,
      childId: null,
    });

    // Хүүхдийн claim дээр memberRole үргэлж null байна
    const childClaims = parseVerifiedClaims({
      app_metadata: {
        app_role: 'child',
        member_role: 'owner',
        family_id: FAM_UUID,
        child_id: CHILD_UUID,
      },
    });
    expect(childClaims).toEqual({
      appRole: 'child',
      memberRole: null,
      familyId: FAM_UUID,
      childId: CHILD_UUID,
    });

    // Цуцлагдсан (revoked) session ямар ч familyId/childId авахгүй
    const revokedClaims = parseVerifiedClaims({
      app_metadata: {
        app_role: 'revoked',
        member_role: 'owner',
        family_id: FAM_UUID,
        child_id: CHILD_UUID,
      },
    });
    expect(revokedClaims).toEqual({
      appRole: 'revoked',
      memberRole: null,
      familyId: null,
      childId: null,
    });
  });

  it('SupabaseDataAdapter нь verifyChildPin болон verifyParentPin-ийг verify-pin Edge Function-оор дуудаж OTP баталгаажуулна', async () => {
    const invokeMock = vi.fn(async (_fn: string, opts: { body: Record<string, unknown> }) => {
      if (opts.body.mode === 'child') {
        return {
          data: {
            success: true,
            lockedUntil: null,
            remainingAttempts: 5,
            tokenHash: 'hashed-otp-token-123',
            claims: {
              appRole: 'child',
              memberRole: null,
              familyId: FAM_UUID,
              childId: CHILD_UUID,
            },
          },
          error: null,
        };
      }
      return {
        data: {
          success: true,
          lockedUntil: null,
          remainingAttempts: 5,
          claims: {
            appRole: 'parent',
            memberRole: 'owner',
            familyId: FAM_UUID,
            childId: null,
          },
        },
        error: null,
      };
    });

    const verifyOtpMock = vi.fn(async () => ({ data: {}, error: null }));

    const mockClient = {
      functions: { invoke: invokeMock },
      auth: { verifyOtp: verifyOtpMock },
    } as unknown as SupabaseClient;

    const adapter = new SupabaseDataAdapter(mockClient);

    const childRes = await adapter.verifyChildPin(CHILD_UUID, '2581');
    expect(childRes.success).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith(
      'verify-pin',
      expect.objectContaining({
        body: expect.objectContaining({
          action: 'verify',
          mode: 'child',
          childId: CHILD_UUID,
          pin: '2581',
        }),
      }),
    );
    expect(verifyOtpMock).toHaveBeenCalledWith({
      token_hash: 'hashed-otp-token-123',
      type: 'magiclink',
    });

    const parentRes = await adapter.verifyParentPin('owner-1', '482913');
    expect(parentRes.success).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith(
      'verify-pin',
      expect.objectContaining({
        body: expect.objectContaining({
          action: 'verify',
          mode: 'parent',
          pin: '482913',
        }),
      }),
    );
  });

  it('Custom Access Token Hook болон урилгын SQL migration аюулгүй байдлын бүх шаардлагыг хангасан', () => {
    expect(AUTH_SQL).toContain('CREATE TABLE public.family_invitations');
    expect(AUTH_SQL).toContain('CREATE TABLE public.child_sessions');
    expect(AUTH_SQL).toContain('ALTER TABLE public.family_invitations ENABLE ROW LEVEL SECURITY');
    expect(AUTH_SQL).toContain('ALTER TABLE public.child_sessions ENABLE ROW LEVEL SECURITY');
    expect(AUTH_SQL).toContain('REVOKE SELECT ON public.family_invitations FROM anon, authenticated');
    expect(AUTH_SQL).toContain('CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event jsonb)');
    expect(AUTH_SQL).toContain(
      'REVOKE ALL ON FUNCTION public.custom_access_token_hook(jsonb) FROM PUBLIC, anon, authenticated',
    );
    expect(AUTH_SQL).toContain(
      'GRANT EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) TO supabase_auth_admin',
    );
    expect(AUTH_SQL).toContain('CREATE OR REPLACE FUNCTION public.create_family_invitation(');
    expect(AUTH_SQL).toContain('CREATE OR REPLACE FUNCTION public.accept_family_invitation(');
    expect(AUTH_SQL).toContain('CREATE OR REPLACE FUNCTION public.revoke_family_invitation(');

    // Клиентийн user_metadata-г SQL hook дотор ОГТ уншихгүй
    const noComments = AUTH_SQL.replace(/--.*$/gm, '');
    expect(noComments).not.toContain('user_metadata');

    // Бүх SECURITY DEFINER функц SET search_path = public, pg_temp-тэй
    const secDefBlocks = noComments.split('SECURITY DEFINER').slice(1);
    expect(secDefBlocks.length).toBeGreaterThanOrEqual(5);
    for (const block of secDefBlocks) {
      expect(block.slice(0, 120)).toContain('SET search_path = public, pg_temp');
    }
  });

  it('verify-pin Edge Function нь CORS, rate limit, pin_attempts, server claim болон logout_child дэмжинэ', () => {
    expect(VERIFY_PIN_FN).toContain("Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')");
    expect(VERIFY_PIN_FN).toContain("Deno.env.get('PIN_IP_HASH_SALT')");
    expect(VERIFY_PIN_FN).toContain("Deno.env.get('ALLOWED_ORIGIN')");
    expect(VERIFY_PIN_FN).not.toContain("'Access-Control-Allow-Origin': '*'");
    expect(VERIFY_PIN_FN).not.toContain("'Access-Control-Allow-Origin', '*'");
    expect(VERIFY_PIN_FN).toContain("from('pin_attempts')");
    expect(VERIFY_PIN_FN).toContain("'verify_child_pin'");
    expect(VERIFY_PIN_FN).toContain("'verify_parent_pin'");
    expect(VERIFY_PIN_FN).toContain("from('child_sessions')");
    expect(VERIFY_PIN_FN).toContain("action === 'logout_child'");
    expect(VERIFY_PIN_FN).toContain('generateLink');
    const codeOnly = VERIFY_PIN_FN.replace(/\/\/.*$/gm, '');
    expect(codeOnly).not.toContain('pin_hash');
  });

  it('Supabase config.toml болон 5 имэйл загвар бүрэн монгол хэл дээр тохируулагдсан', () => {
    expect(CONFIG_TOML).toContain('[auth.hook.custom_access_token]');
    expect(CONFIG_TOML).toContain('pg-functions://postgres/public/custom_access_token_hook');

    const templateNames = [
      'confirmation',
      'recovery',
      'invite',
      'email_change',
      'magic_link',
    ];

    for (const name of templateNames) {
      expect(CONFIG_TOML).toContain(`[auth.email.template.${name}]`);
      const filePath = path.join(SUPABASE_DIR, 'templates', `${name}.html`);
      expect(fs.existsSync(filePath)).toBe(true);
      const html = fs.readFileSync(filePath, 'utf8');
      expect(html).toContain('lang="mn"');
      expect(html).toContain('Гэрийн Баатар');
      expect(html).toContain('{{ .ConfirmationURL }}');
    }
  });
});
