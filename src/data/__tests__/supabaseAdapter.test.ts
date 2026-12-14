import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { SupabaseDataAdapter } from '@/src/data/SupabaseDataAdapter';

const SUPABASE_DIR = path.resolve(process.cwd(), 'supabase');
const CORE_RPC_SQL = fs.readFileSync(
  path.join(SUPABASE_DIR, 'migrations/202612100003_rpcs_core.sql'),
  'utf8',
);
const WALLET_RPC_SQL = fs.readFileSync(
  path.join(SUPABASE_DIR, 'migrations/202612100004_rpcs_wallet_wishes_cron.sql'),
  'utf8',
);
const PGTAP_SQL = fs.readFileSync(
  path.join(SUPABASE_DIR, 'tests/rls_and_rpcs.test.sql'),
  'utf8',
);

function createMockSupabaseClient() {
  const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
  const selectedColumnsByTable: Record<string, string> = {};

  const tableResponses: Record<string, unknown> = {
    families: {
      id: 'fam-1',
      name: 'Бат-Эрдэнийн гэр бүл',
      owner_user_id: 'owner-1',
      point_value_mnt: 500,
      record_multiplier: 2,
      max_active_wishes: 10,
      photo_retention_days: 90,
      paused_days: [],
      cash_request_weekday: 6,
      cash_purposes: [],
      non_cash_reward_options: [],
      is_demo: false,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
    family_members: [
      {
        id: 'mem-1',
        family_id: 'fam-1',
        user_id: 'owner-1',
        display_name: 'Аав',
        email: 'aav@ger.mn',
        relationship_label: 'Аав',
        role: 'owner',
        status: 'active',
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    children: [
      {
        id: 'child-1',
        family_id: 'fam-1',
        name: 'Тэмүүлэн',
        birth_year: 2017,
        avatar_emoji: '🦁',
        accent_color: '#0d9488',
        theme_style: 'hero',
        pin_fail_count: 0,
        pin_locked_until: null,
        total_stars: 12,
        level: 2,
        best_daily_mnt: 1500,
        last_closed_date: '2026-12-09',
        active_from: '2026-12-01',
        active_until: null,
        equipped_avatar_items: {},
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    wallet_summary: {
      child_id: 'child-1',
      family_id: 'fam-1',
      total_earned_mnt: 5000,
      total_cashed_out_mnt: 1000,
      total_wish_spent_mnt: 500,
      balance_mnt: 3500,
      reserved_mnt: 1000,
      available_mnt: 2500,
    },
  };

  const makeQuery = (table: string) => {
    const query: Record<string, unknown> = {
      select: (cols: string) => {
        selectedColumnsByTable[table] = cols;
        return query;
      },
      update: () => query,
      eq: () => query,
      order: () => query,
      limit: () => query,
      maybeSingle: async () => ({
        data: tableResponses[table] ?? null,
        error: null,
      }),
      then: (
        resolve: (value: { data: unknown; error: null }) => void,
      ) => {
        resolve({ data: tableResponses[table] ?? [], error: null });
      },
    };
    return query;
  };

  const rpcResponses: Record<string, unknown> = {
    close_day: {
      id: 'dc-1',
      family_id: 'fam-1',
      child_id: 'child-1',
      day: '2026-12-09',
      base_mnt: 2000,
      previous_best_mnt: 1500,
      new_best_mnt: 2000,
      is_record: true,
      multiplier: 2,
      amount_mnt: 4000,
      closed_by_type: 'parent',
      closed_by: 'owner-1',
      closed_at: '2026-12-10T01:00:00Z',
    },
    set_family_point_rate: {
      id: 'prh-1',
      family_id: 'fam-1',
      previous_rate_mnt: 500,
      new_rate_mnt: 700,
      effective_from_date: '2026-12-11',
      changed_by: 'owner-1',
      changed_at: '2026-12-10T01:00:00Z',
      note: 'Шинэ ханш',
    },
    verify_child_pin: {
      success: true,
      locked_until: null,
      remaining_attempts: 5,
    },
    adjust_wallet: {
      id: 'tx-1',
      family_id: 'fam-1',
      child_id: 'child-1',
      type: 'adjustment',
      amount_mnt: 500,
      day_closing_id: null,
      wish_id: null,
      cash_request_id: null,
      note: 'Шагнал',
      idempotency_key: 'adj-1',
      created_by: 'owner-1',
      created_at: '2026-12-10T01:00:00Z',
    },
  };

  const client = {
    from: (table: string) => makeQuery(table),
    rpc: vi.fn(async (fn: string, params: Record<string, unknown>) => {
      rpcCalls.push({ fn, params });
      return { data: rpcResponses[fn] ?? {}, error: null };
    }),
    storage: {
      from: () => ({
        upload: vi.fn(async () => ({ data: { path: 'fam-1/child-1/test.jpg' }, error: null })),
      }),
    },
  } as unknown as SupabaseClient;

  return { client, rpcCalls, selectedColumnsByTable };
}

describe('§12: Серверийн RPC, SupabaseDataAdapter ба pgTAP шалгалт (Алхам 11)', () => {
  it('Бүх шаардлагатай серверийн RPC функцүүд SECURITY DEFINER + search_path + GRANT/REVOKE-тэй бичигдсэн', () => {
    const combinedSql = `${CORE_RPC_SQL}\n${WALLET_RPC_SQL}`;
    const requiredRpcs = [
      'create_family',
      'set_family_point_rate',
      'update_family_settings',
      'toggle_paused_day',
      'invite_family_member',
      'update_family_member_role',
      'remove_family_member',
      'create_child',
      'update_child',
      'set_child_pin',
      'unlock_child_pin',
      'verify_child_pin',
      'verify_parent_pin',
      'create_task',
      'update_task',
      'deactivate_task',
      'delete_unused_task',
      'submit_task',
      'review_submission',
      'reverse_review',
      'correct_review',
      'evaluate_badges',
      'close_day',
      'close_pending_days',
      'request_cash',
      'approve_cash_request',
      'decline_cash_request',
      'cancel_cash_request',
      'mark_cash_paid',
      'pay_cash_now',
      'confirm_cash_received',
      'dispute_cash',
      'resolve_cash_dispute',
      'adjust_wallet',
      'create_wish',
      'set_wish_price',
      'request_wish',
      'cancel_wish_request',
      'reject_wish',
      'purchase_wish',
      'confirm_wish_received',
      'set_main_goal_wish',
      'reorder_wishes',
      'delete_wish',
      'equip_avatar_item',
      'request_non_cash_reward',
      'fulfill_non_cash_reward',
      'auto_confirm_cash_requests',
      'remind_pending_requests',
      'purge_old_photos',
    ];

    for (const fn of requiredRpcs) {
      expect(combinedSql).toContain(`CREATE OR REPLACE FUNCTION public.${fn}(`);
      expect(combinedSql).toContain(`REVOKE ALL ON FUNCTION public.${fn}(`);
    }

    // Бүх SECURITY DEFINER функц SET search_path = public, pg_temp тохиргоотой
    const noComments = combinedSql.replace(/--.*$/gm, '');
    const secDefBlocks = noComments.split('SECURITY DEFINER').slice(1);
    expect(secDefBlocks.length).toBeGreaterThanOrEqual(requiredRpcs.length);
    for (const block of secDefBlocks) {
      expect(block.slice(0, 120)).toContain('SET search_path = public, pg_temp');
    }
  });

  it('close_day нь яг 10 алхам, FOR UPDATE түгжээ, idempotency, audit_logs, notifications-тэй', () => {
    for (let step = 1; step <= 10; step++) {
      expect(CORE_RPC_SQL).toContain(`АЛХАМ ${step}:`);
    }
    expect(CORE_RPC_SQL).toContain('FOR UPDATE');
    expect(CORE_RPC_SQL).toContain('_check_idempotency');
    expect(CORE_RPC_SQL).toContain('_store_idempotency');
    expect(CORE_RPC_SQL).toContain('_write_audit_log');
    expect(CORE_RPC_SQL).toContain('_notify');
  });

  it('SupabaseDataAdapter нь IDataAdapter-ийг бүрэн хэрэгжүүлж, PIN hash уншихгүйгээр RPC дууддаг', async () => {
    const { client, rpcCalls, selectedColumnsByTable } = createMockSupabaseClient();
    const adapter = new SupabaseDataAdapter(client);

    expect(adapter.mode).toBe('supabase');

    const snapshot = await adapter.getSnapshot();
    expect(snapshot.family.id).toBe('fam-1');
    expect(snapshot.family.pointValueMnt).toBe(500);
    expect(snapshot.children[0].name).toBe('Тэмүүлэн');
    expect(snapshot.members[0].role).toBe('owner');

    // PIN hash баганууд SELECT жагсаалтад огт ороогүй байна
    expect(selectedColumnsByTable.children).not.toContain('pin_hash');
    expect(selectedColumnsByTable.family_members).not.toContain('parent_pin_hash');

    const summary = await adapter.getChildWalletSummary('child-1');
    expect(summary).toEqual({
      totalEarned: 5000,
      totalCashedOut: 1000,
      totalWishSpent: 500,
      balance: 3500,
      reserved: 1000,
      available: 2500,
    });

    const listener = vi.fn();
    const unsubscribe = adapter.subscribe(listener);

    const closing = await adapter.closeDay({
      actorId: 'owner-1',
      childId: 'child-1',
      day: '2026-12-09',
      idempotencyKey: 'close-k1',
    });
    expect(closing.isRecord).toBe(true);
    expect(closing.multiplier).toBe(2);
    expect(closing.amountMnt).toBe(4000);
    expect(listener).toHaveBeenCalledTimes(1);

    const rateEntry = await adapter.setFamilyPointRate({
      actorId: 'owner-1',
      newRateMnt: 700,
      note: 'Шинэ ханш',
      idempotencyKey: 'rate-k1',
    });
    expect(rateEntry.newRateMnt).toBe(700);
    expect(rateEntry.effectiveFromDate).toBe('2026-12-11');

    const pinRes = await adapter.verifyChildPin('child-1', '2581');
    expect(pinRes.success).toBe(true);

    const adj = await adapter.adjustWallet({
      actorId: 'owner-1',
      childId: 'child-1',
      amountMnt: 500,
      note: 'Шагнал',
      idempotencyKey: 'adj-1',
    });
    expect(adj.amountMnt).toBe(500);

    expect(rpcCalls.map((c) => c.fn)).toEqual([
      'close_day',
      'set_family_point_rate',
      'verify_child_pin',
      'adjust_wallet',
    ]);

    unsubscribe();

    // Бодит горимд demo reset хориглогдоно
    await expect(adapter.resetDemoData()).rejects.toThrow();
  });

  it('pgTAP тестийн файл нь давхар дуудалт, зэрэг хүсэлт болон эрхийн сөрөг тестүүдийг бүрэн агуулсан', () => {
    expect(PGTAP_SQL).toContain('CREATE EXTENSION IF NOT EXISTS pgtap;');
    expect(PGTAP_SQL).toContain('SELECT plan(34);');
    expect(PGTAP_SQL).toContain('SELECT * FROM finish();');
    expect(PGTAP_SQL).toContain('ROLLBACK;');
    // Давхар дуудалт, 409 зөрчил, immutable trigger, эрхийн сөрөг тестүүд
    expect(PGTAP_SQL).toContain('idem_sub_1');
    expect(PGTAP_SQL).toContain('close_day1_key');
    expect(PGTAP_SQL).toContain('paid_key_1');
    expect(PGTAP_SQL).toContain('23505');
    expect(PGTAP_SQL).toContain('42501');
    expect(PGTAP_SQL).toContain('children.pin_hash');
  });

  it('Frontend код дотор SUPABASE_SERVICE_ROLE_KEY хэзээ ч ашиглагдаагүй байна', () => {
    const clientSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/supabaseClient.ts'),
      'utf8',
    );
    const adapterSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/data/SupabaseDataAdapter.ts'),
      'utf8',
    );
    expect(clientSrc).not.toContain('SERVICE_ROLE');
    expect(adapterSrc).not.toContain('SERVICE_ROLE');
  });
});
