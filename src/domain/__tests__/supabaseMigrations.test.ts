import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AVATAR_ITEMS,
  DEFAULT_BADGES,
  DEFAULT_CASH_PURPOSES,
  DEFAULT_NON_CASH_REWARDS,
  DEFAULT_TASK_LIBRARY,
} from '@/src/data/seedCatalog';

const SUPABASE_DIR = path.resolve(process.cwd(), 'supabase');
const SCHEMA_SQL = fs.readFileSync(
  path.join(SUPABASE_DIR, 'migrations/202612100001_initial_schema.sql'),
  'utf8',
);
const RLS_SQL = fs.readFileSync(
  path.join(SUPABASE_DIR, 'migrations/202612100002_rls_and_storage.sql'),
  'utf8',
);
const SEED_SQL = fs.readFileSync(path.join(SUPABASE_DIR, 'seed.sql'), 'utf8');

function extractCreatedTables(sql: string): string[] {
  const matches = [...sql.matchAll(/CREATE TABLE public\.([a-z0-9_]+)\s*\(/g)];
  return matches.map((m) => m[1]);
}

function extractTableBlock(sql: string, tableName: string): string {
  const regex = new RegExp(
    `CREATE TABLE public\\.${tableName}\\s*\\([\\s\\S]*?\\n\\);`,
    'm',
  );
  const match = sql.match(regex);
  return match ? match[0] : '';
}

describe('§12 ба §13: Supabase SQL migration, RLS, trigger, view ба seed (Алхам 10)', () => {
  it('Бүх шаардлагатай хүснэгт үүссэн бөгөөд tasks/task_library-д price_mnt байхгүй', () => {
    const tables = extractCreatedTables(SCHEMA_SQL);
    const requiredTables = [
      'task_library',
      'cash_purpose_catalog',
      'non_cash_reward_catalog',
      'level_definitions',
      'badges',
      'avatar_items',
      'families',
      'point_rate_history',
      'family_members',
      'children',
      'tasks',
      'task_assignments',
      'submissions',
      'non_cash_rewards',
      'day_closings',
      'cash_requests',
      'wishes',
      'wallet_tx',
      'star_tx',
      'child_badges',
      'child_avatar_items',
      'notifications',
      'idempotency_keys',
      'pin_attempts',
      'audit_logs',
      'subscription_plans',
      'family_subscriptions',
      'subscription_invoices',
      'subscription_payments',
      'subscription_events',
      'payment_webhook_events',
      'subscription_trial_claims',
    ];

    for (const table of requiredTables) {
      expect(tables).toContain(table);
    }

    // §0, §4.1, §12: tasks ба task_library дээр price_mnt / price_snapshot_mnt хориотой
    const tasksBlock = extractTableBlock(SCHEMA_SQL, 'tasks');
    const taskLibBlock = extractTableBlock(SCHEMA_SQL, 'task_library');
    expect(tasksBlock).not.toMatch(/price_mnt|price_snapshot_mnt/i);
    expect(taskLibBlock).not.toMatch(/price_mnt|price_snapshot_mnt/i);
    expect(tasksBlock).toMatch(/points smallint NOT NULL DEFAULT 2 CHECK \(points BETWEEN 1 AND 100\)/);
  });

  it('Хүснэгтүүдийн CHECK, partial unique index, view (wallet_summary, avg_daily_income_7d) зөв тодорхойлогдсон', () => {
    // Partial unique indexes
    const requiredUniqueIndexes = [
      'uq_family_members_single_owner',
      'uq_submissions_previous_submission',
      'uq_cash_requests_one_open_per_child',
      'uq_wishes_one_main_goal_per_child',
      'uq_wallet_tx_day_closing',
      'uq_wallet_tx_cash_request',
      'uq_wallet_tx_wish',
      'uq_wallet_tx_child_idempotency',
      'uq_star_tx_positive_submission',
      'uq_subscription_invoices_one_pending_per_family',
    ];
    for (const idx of requiredUniqueIndexes) {
      expect(SCHEMA_SQL).toContain(`CREATE UNIQUE INDEX ${idx}`);
    }

    // Standard composite unique constraints
    expect(SCHEMA_SQL).toContain('UNIQUE (child_id, day)');
    expect(SCHEMA_SQL).toContain('UNIQUE (actor_id, operation, key)');
    expect(SCHEMA_SQL).toContain('UNIQUE (provider, provider_event_id)');

    // Key business CHECKs
    expect(SCHEMA_SQL).toContain('point_value_mnt bigint NOT NULL DEFAULT 500 CHECK (point_value_mnt >= 1)');
    expect(SCHEMA_SQL).toContain('record_multiplier smallint NOT NULL DEFAULT 2 CHECK (record_multiplier IN (1, 2))');
    expect(SCHEMA_SQL).toContain('bonus_mnt bigint NOT NULL DEFAULT 0 CHECK (bonus_mnt BETWEEN 0 AND 2000)');
    expect(SCHEMA_SQL).toContain('min_stars integer NOT NULL CHECK (min_stars = 5 * level * (level - 1))');

    // Views with security_invoker = true
    expect(SCHEMA_SQL).toMatch(
      /CREATE OR REPLACE VIEW public\.wallet_summary\s+WITH \(security_invoker = true\)/,
    );
    expect(SCHEMA_SQL).toMatch(
      /CREATE OR REPLACE VIEW public\.avg_daily_income_7d\s+WITH \(security_invoker = true\)/,
    );
    expect(SCHEMA_SQL).toContain('available_mnt');
    expect(SCHEMA_SQL).toContain('reserved_mnt');
    expect(SCHEMA_SQL).toContain('avg_daily_income_7d_mnt');
  });

  it('wallet_tx, star_tx болон immutable түүхийн хүснэгтүүд INSERT-only trigger-тэй', () => {
    const immutableTables = [
      'wallet_tx',
      'star_tx',
      'point_rate_history',
      'audit_logs',
      'subscription_events',
    ];
    for (const table of immutableTables) {
      const pattern = new RegExp(
        `CREATE TRIGGER trg_${table}_insert_only\\s+BEFORE UPDATE OR DELETE ON public\\.${table}[\\s\\S]*?prevent_immutable_table_mutation\\(\\)`,
      );
      expect(SCHEMA_SQL).toMatch(pattern);
    }
  });

  it('Үүссэн БҮХ хүснэгтэд RLS идэвхтэй бөгөөд аюулгүй байдлын хатуу шаардлагуудыг хангасан', () => {
    const tables = extractCreatedTables(SCHEMA_SQL);
    expect(tables.length).toBeGreaterThanOrEqual(32);

    // Бүх хүснэгтэд ENABLE ROW LEVEL SECURITY заавал байна
    for (const table of tables) {
      expect(RLS_SQL).toContain(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`,
      );
    }

    // user_metadata-д хэзээ ч итгэхгүй (зөвхөн app_metadata)
    expect(RLS_SQL).not.toMatch(/auth\.jwt\(\)\s*->\s*'user_metadata'/);
    expect(RLS_SQL).toContain("auth.jwt() -> 'app_metadata'");

    // SECURITY DEFINER функц бүр search_path тогтоосон байна
    const rlsSqlNoComments = RLS_SQL.replace(/--.*$/gm, '');
    const secDefBlocks = rlsSqlNoComments.split('SECURITY DEFINER').slice(1);
    expect(secDefBlocks.length).toBeGreaterThanOrEqual(9);
    for (const block of secDefBlocks) {
      expect(block.slice(0, 120)).toContain('SET search_path = public, pg_temp');
    }

    // PIN hash багануудын table-level SELECT эрхийг хасаж, column-level GRANT-аас хассан
    expect(RLS_SQL).toContain('REVOKE SELECT ON public.children FROM anon, authenticated;');
    expect(RLS_SQL).toContain('REVOKE SELECT ON public.family_members FROM anon, authenticated;');
    const childrenGrantMatch = RLS_SQL.match(
      /GRANT SELECT \([\s\S]*?\) ON public\.children TO authenticated;/,
    );
    expect(childrenGrantMatch?.[0]).toBeTruthy();
    expect(childrenGrantMatch?.[0]).not.toContain('pin_hash');

    const membersGrantMatch = RLS_SQL.match(
      /GRANT SELECT \([\s\S]*?\) ON public\.family_members TO authenticated;/,
    );
    expect(membersGrantMatch?.[0]).toBeTruthy();
    expect(membersGrantMatch?.[0]).not.toContain('parent_pin_hash');

    // wallet_tx ба star_tx-д клиент INSERT/UPDATE/DELETE policy огт байхгүй
    expect(RLS_SQL).not.toMatch(/ON public\.wallet_tx FOR (INSERT|UPDATE|DELETE)/);
    expect(RLS_SQL).not.toMatch(/ON public\.star_tx FOR (INSERT|UPDATE|DELETE)/);

    // Хувийн storage bucket-ууд ба RLS policy
    expect(RLS_SQL).toContain("'task-photos'");
    expect(RLS_SQL).toContain("'wish-photos'");
    expect(RLS_SQL).toContain('ON storage.objects FOR SELECT');
    expect(RLS_SQL).toContain('ON storage.objects FOR INSERT');
  });

  it('§13 seed.sql нь бүх анхдагч каталог (даалгавар, зориулалт, эрх, тэмдэг, 50 түвшин, аватар, багц)-ыг бүрэн агуулсан', () => {
    for (const t of DEFAULT_TASK_LIBRARY) {
      expect(SEED_SQL).toContain(`'${t.code}'`);
    }
    for (const p of DEFAULT_CASH_PURPOSES) {
      expect(SEED_SQL).toContain(`'${p.code}'`);
    }
    for (const r of DEFAULT_NON_CASH_REWARDS) {
      expect(SEED_SQL).toContain(`'${r.code}'`);
    }
    for (const b of DEFAULT_BADGES) {
      expect(SEED_SQL).toContain(`'${b.code}'`);
    }
    for (const a of DEFAULT_AVATAR_ITEMS) {
      expect(SEED_SQL).toContain(`'${a.id}'`);
    }

    // 50 түвшний босго 5 * L * (L - 1)
    expect(SEED_SQL).toContain('generate_series(1, 50)');
    expect(SEED_SQL).toContain('5 * l * (l - 1)');

    // Анхдагч багц (үнэ NULL — админ тохируулна)
    expect(SEED_SQL).toContain("'plan_family_monthly'");
    expect(SEED_SQL).toContain('ON CONFLICT');
  });
});
