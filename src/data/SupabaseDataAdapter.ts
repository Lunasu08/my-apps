import type { SupabaseClient } from '@supabase/supabase-js';
import type { WalletSummary } from '@/src/domain';
import type { PinEdgeFunctionResponse } from '@/src/types/auth';
import { translateAuthError } from '@/src/utils/authErrors';
import { validateDataUrlImage } from '@/src/utils/camera';
import {
  SIGNED_URL_TTL_SECONDS,
  resolveSignedPhotoUrls,
} from '@/src/utils/storageUrls';
import {
  DEFAULT_AVATAR_ITEMS,
  DEFAULT_BADGES,
  DEFAULT_CASH_PURPOSES,
  DEFAULT_LEVELS,
  DEFAULT_NON_CASH_REWARDS,
  DEFAULT_SUBSCRIPTION_PLANS,
  DEFAULT_TASK_LIBRARY,
} from '@/src/data/seedCatalog';
import type {
  AddFamilyMemberInput,
  AdminManageSubscriptionInput,
  AdminUpdatePlanInput,
  AdjustWalletInput,
  ApproveOrDeclineCashInput,
  CancelCashRequestInput,
  CancelSubscriptionInput,
  CloseDayInput,
  CorrectReviewInput,
  CreateSubscriptionInvoiceInput,
  CreateTaskInput,
  CreateWishInput,
  DataCatalog,
  DataSnapshot,
  DeleteWishInput,
  EquipAvatarItemInput,
  FulfillNonCashRewardInput,
  IDataAdapter,
  MarkAllNotificationsReadInput,
  MarkCashPaidInput,
  PayCashNowInput,
  PinVerificationResult,
  RejectWishInput,
  RemoveFamilyMemberInput,
  ReorderWishesInput,
  RequestCashInput,
  RequestNonCashRewardInput,
  ResolveCashDisputeInput,
  ReviewSubmissionInput,
  SandboxQPayWebhookInput,
  SandboxQPayWebhookResult,
  SetMainGoalInput,
  SetPointRateInput,
  SetWishPriceInput,
  SubmitTaskInput,
  TogglePausedDayInput,
  UpdateFamilyMemberRoleInput,
  UpdateFamilySettingsInput,
  UpdateTaskInput,
  WishActionInput,
} from '@/src/data/DataAdapter';
import type {
  AuditLogEntry,
  CashPurposeOption,
  CashRequest,
  ChildAvatarItem,
  ChildBadge,
  ChildProfile,
  DayClosing,
  Family,
  FamilyMember,
  FamilySubscription,
  NonCashReward,
  NonCashRewardOption,
  NotificationItem,
  PaymentWebhookEvent,
  PointRateHistoryEntry,
  StarTransaction,
  SubscriptionEvent,
  SubscriptionInvoice,
  SubscriptionPayment,
  SubscriptionPlan,
  SubscriptionStatus,
  SubscriptionTrialClaim,
  Task,
  TaskAssignment,
  TaskSubmission,
  WalletTransaction,
  Wish,
} from '@/src/types/domain';

type AnyRow = Record<string, unknown>;

const CHILD_SAFE_COLUMNS =
  'id, family_id, name, birth_year, avatar_emoji, accent_color, theme_style, pin_fail_count, pin_locked_until, total_stars, level, best_daily_mnt, last_closed_date, active_from, active_until, equipped_avatar_items, created_at';

const MEMBER_SAFE_COLUMNS =
  'id, family_id, user_id, display_name, email, relationship_label, role, status, created_at';

function toNumber(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function toStringOrNull(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function getBrowserDeviceFingerprint(): string {
  if (typeof navigator === 'undefined') {
    return 'server-client';
  }
  const parts = [
    navigator.userAgent ?? '',
    navigator.language ?? '',
    typeof screen !== 'undefined' ? `${screen.width}x${screen.height}` : '',
  ];
  return parts.join('|').slice(0, 128);
}

function mapFamily(row: AnyRow): Family {
  const cashPurposes = Array.isArray(row.cash_purposes)
    ? (row.cash_purposes as CashPurposeOption[])
    : [...DEFAULT_CASH_PURPOSES];
  const nonCashOptions = Array.isArray(row.non_cash_reward_options)
    ? (row.non_cash_reward_options as NonCashRewardOption[])
    : [...DEFAULT_NON_CASH_REWARDS];

  return {
    id: String(row.id),
    name: String(row.name),
    ownerUserId: String(row.owner_user_id),
    pointValueMnt: toNumber(row.point_value_mnt, 500),
    recordMultiplier: toNumber(row.record_multiplier, 2) === 1 ? 1 : 2,
    maxActiveWishes: toNumber(row.max_active_wishes, 10),
    photoRetentionDays: toNumber(row.photo_retention_days, 90),
    pausedDays: Array.isArray(row.paused_days)
      ? row.paused_days.map(String)
      : [],
    cashRequestWeekday: toNumber(row.cash_request_weekday, 6),
    cashPurposes:
      cashPurposes.length > 0 ? cashPurposes : [...DEFAULT_CASH_PURPOSES],
    nonCashRewardOptions:
      nonCashOptions.length > 0 ? nonCashOptions : [...DEFAULT_NON_CASH_REWARDS],
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at ?? row.created_at),
  };
}

function mapMember(row: AnyRow): FamilyMember {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    userId: String(row.user_id),
    displayName: String(row.display_name),
    email: String(row.email),
    relationshipLabel: String(row.relationship_label ?? ''),
    role: row.role as FamilyMember['role'],
    status: row.status === 'invited' ? 'invited' : 'active',
    createdAt: String(row.created_at),
  };
}

function mapChild(row: AnyRow): ChildProfile {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    name: String(row.name),
    birthYear: toNumber(row.birth_year, 2018),
    avatarEmoji: String(row.avatar_emoji ?? '🦁'),
    accentColor: String(row.accent_color ?? '#0d9488'),
    themeStyle: String(row.theme_style ?? 'hero'),
    totalStars: toNumber(row.total_stars, 0),
    level: toNumber(row.level, 1),
    bestDailyMnt: toNumber(row.best_daily_mnt, 0),
    lastClosedDate: toStringOrNull(row.last_closed_date),
    activeFrom: String(row.active_from),
    activeUntil: toStringOrNull(row.active_until),
    pinLockedUntil: toStringOrNull(row.pin_locked_until),
    pinFailCount: toNumber(row.pin_fail_count, 0),
    equippedAvatarItems:
      (row.equipped_avatar_items as ChildProfile['equippedAvatarItems']) ?? {},
    createdAt: String(row.created_at),
  };
}

function mapTask(row: AnyRow): Task {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    title: String(row.title),
    description: String(row.description ?? ''),
    icon: String(row.icon ?? 'sparkles'),
    category: row.category as Task['category'],
    recurrence: row.recurrence as Task['recurrence'],
    selectedWeekdays: Array.isArray(row.selected_weekdays)
      ? row.selected_weekdays.map((n) => toNumber(n))
      : [],
    scheduledDate: toStringOrNull(row.scheduled_date),
    maxPerDay: toNumber(row.max_per_day, 1),
    requiresPhoto: Boolean(row.requires_photo),
    points: toNumber(row.points, 2),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
  };
}

function mapAssignment(row: AnyRow): TaskAssignment {
  return {
    id: String(row.id),
    taskId: String(row.task_id),
    childId: String(row.child_id),
    assignedDate: String(row.assigned_date),
    endDate: toStringOrNull(row.end_date),
  };
}

function mapSubmission(row: AnyRow): TaskSubmission {
  const statusRaw = String(row.status);
  const status =
    statusRaw === 'reversed'
      ? 'rejected'
      : (statusRaw as TaskSubmission['status']);

  return {
    id: String(row.id),
    familyId: String(row.family_id),
    childId: String(row.child_id),
    taskId: String(row.task_id),
    taskTitleSnapshot: String(row.task_title_snapshot),
    taskDate: String(row.task_date),
    photoUrls: Array.isArray(row.photo_paths)
      ? row.photo_paths.map(String)
      : [],
    status,
    previousSubmissionId: toStringOrNull(row.previous_submission_id),
    rating: (row.rating as TaskSubmission['rating']) ?? null,
    awardedPoints: toNumber(row.awarded_points, 0),
    pointValueMntSnapshot:
      row.point_value_mnt_snapshot === null ||
      row.point_value_mnt_snapshot === undefined
        ? null
        : toNumber(row.point_value_mnt_snapshot),
    awardedMnt: toNumber(row.awarded_mnt, 0),
    bonusMnt: toNumber(row.bonus_mnt, 0),
    stars: toNumber(row.stars, 0),
    feedback: String(row.feedback ?? ''),
    sticker: toStringOrNull(row.sticker),
    reviewedBy: toStringOrNull(row.reviewed_by),
    reviewedAt: toStringOrNull(row.reviewed_at),
    createdAt: String(row.created_at),
  };
}

function mapNonCashReward(row: AnyRow): NonCashReward {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    childId: String(row.child_id),
    submissionId: toStringOrNull(row.submission_id),
    rewardTypeCode: String(row.reward_type_code),
    title: String(row.title),
    description: String(row.description ?? ''),
    grantedBy: String(row.granted_by),
    grantedAt: String(row.granted_at),
    status: row.status as NonCashReward['status'],
    requestedAt: toStringOrNull(row.requested_at),
    fulfilledAt: toStringOrNull(row.fulfilled_at),
    fulfilledBy: toStringOrNull(row.fulfilled_by),
    isFulfilled: Boolean(row.is_fulfilled),
  };
}

function mapDayClosing(row: AnyRow): DayClosing {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    childId: String(row.child_id),
    day: String(row.day),
    baseMnt: toNumber(row.base_mnt, 0),
    previousBestMnt: toNumber(row.previous_best_mnt, 0),
    newBestMnt: toNumber(row.new_best_mnt, 0),
    isRecord: Boolean(row.is_record),
    multiplier: toNumber(row.multiplier, 1) === 2 ? 2 : 1,
    amountMnt: toNumber(row.amount_mnt, 0),
    closedBy:
      row.closed_by_type === 'cron'
        ? 'cron'
        : String(row.closed_by ?? 'cron'),
    closedAt: String(row.closed_at),
  };
}

function mapCashRequest(row: AnyRow): CashRequest {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    childId: String(row.child_id),
    amountMnt: toNumber(row.amount_mnt, 0),
    purposeCode: String(row.purpose_code),
    reason: String(row.reason ?? ''),
    status: row.status as CashRequest['status'],
    method:
      row.method === 'instant_handover' ? 'instant_handover' : 'cash_in_hand',
    payoutChannel:
      (row.payout_channel as CashRequest['payoutChannel']) ?? null,
    requestedAt: String(row.requested_at),
    approvedBy: toStringOrNull(row.approved_by),
    approvedAt: toStringOrNull(row.approved_at),
    paidBy: toStringOrNull(row.paid_by),
    paidAt: toStringOrNull(row.paid_at),
    confirmedAt: toStringOrNull(row.confirmed_at),
    autoConfirmed: Boolean(row.auto_confirmed),
    resolutionType:
      (row.resolution_type as CashRequest['resolutionType']) ?? null,
    note: String(row.note ?? ''),
  };
}

function mapWish(row: AnyRow): Wish {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    childId: String(row.child_id),
    title: String(row.title),
    imageUrl: toStringOrNull(row.image_path),
    description: String(row.description ?? ''),
    linkUrl: toStringOrNull(row.link_url),
    priority: toNumber(row.priority, 1),
    isMainGoal: Boolean(row.is_main_goal),
    priceMnt:
      row.price_mnt === null || row.price_mnt === undefined
        ? null
        : toNumber(row.price_mnt),
    parentSharePct: toNumber(row.parent_share_pct, 0),
    childShareMnt:
      row.child_share_mnt === null || row.child_share_mnt === undefined
        ? null
        : toNumber(row.child_share_mnt),
    status: row.status as Wish['status'],
    note: String(row.note ?? ''),
    requestedAt: toStringOrNull(row.requested_at),
    purchasedAt: toStringOrNull(row.purchased_at),
    deliveredAt: toStringOrNull(row.delivered_at),
    createdAt: String(row.created_at),
  };
}

function mapWalletTx(row: AnyRow): WalletTransaction {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    childId: String(row.child_id),
    type: row.type as WalletTransaction['type'],
    amountMnt: toNumber(row.amount_mnt, 0),
    dayClosingId: toStringOrNull(row.day_closing_id),
    wishId: toStringOrNull(row.wish_id),
    cashRequestId: toStringOrNull(row.cash_request_id),
    note: String(row.note ?? ''),
    idempotencyKey: String(row.idempotency_key),
    createdBy: String(row.created_by ?? 'system'),
    createdAt: String(row.created_at),
  };
}

function mapStarTx(row: AnyRow): StarTransaction {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    childId: String(row.child_id),
    deltaStars: toNumber(row.delta_stars, 0),
    submissionId: toStringOrNull(row.submission_id),
    reason: String(row.reason ?? ''),
    createdBy: String(row.created_by ?? 'system'),
    createdAt: String(row.created_at),
  };
}

function mapPointRateHistory(row: AnyRow): PointRateHistoryEntry {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    previousRateMnt: toNumber(row.previous_rate_mnt, 500),
    newRateMnt: toNumber(row.new_rate_mnt, 500),
    changedBy: String(row.changed_by),
    changedAt: String(row.changed_at),
    effectiveFromDate: String(row.effective_from_date),
    note: String(row.note ?? ''),
  };
}

function mapChildBadge(row: AnyRow): ChildBadge {
  return {
    id: String(row.id),
    childId: String(row.child_id),
    badgeCode: String(row.badge_code),
    awardedAt: String(row.awarded_at),
  };
}

function mapChildAvatarItem(row: AnyRow): ChildAvatarItem {
  return {
    id: String(row.id),
    childId: String(row.child_id),
    avatarItemId: String(row.avatar_item_id),
    unlockedAt: String(row.unlocked_at),
  };
}

function mapNotification(row: AnyRow): NotificationItem {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    recipientRole: row.recipient_role === 'child' ? 'child' : 'parent',
    recipientChildId: toStringOrNull(row.recipient_child_id),
    title: String(row.title),
    body: String(row.body),
    isRead: Boolean(row.is_read),
    createdAt: String(row.created_at),
  };
}

function mapAuditLog(row: AnyRow): AuditLogEntry {
  return {
    id: String(row.id),
    familyId: String(row.family_id ?? ''),
    actorId: String(row.actor_id),
    action: String(row.action),
    targetType: String(row.target_type),
    targetId: String(row.target_id),
    details: (row.details as Record<string, unknown>) ?? {},
    createdAt: String(row.created_at),
  };
}

function mapSubscription(row: AnyRow, familyId: string): FamilySubscription {
  return {
    id: String(row.id ?? `sub_${familyId}`),
    familyId,
    planId: String(row.plan_id ?? 'plan_family_monthly'),
    status: (row.status as FamilySubscription['status']) ?? 'trialing',
    trialStartedAt: String(row.trial_started_at ?? new Date().toISOString()),
    trialEndsAt: String(
      row.trial_ends_at ??
        new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    ),
    currentPeriodStart: toStringOrNull(row.current_period_start),
    currentPeriodEnd: toStringOrNull(row.current_period_end),
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    cancelledAt: toStringOrNull(row.cancelled_at),
    provider: String(row.provider ?? 'qpay'),
  };
}

/**
 * §12. SupabaseDataAdapter — IDataAdapter интерфэйсийн жинхэнэ Supabase хэрэгжүүлэлт.
 * Бүх бичилт серверийн SECURITY DEFINER RPC-ээр, бүх уншилт RLS + баганын эрхээр дамжина.
 */
export class SupabaseDataAdapter implements IDataAdapter {
  public readonly mode = 'supabase' as const;
  private readonly client: SupabaseClient;
  private readonly listeners = new Set<() => void>();
  private cachedFamilyId: string | null = null;

  constructor(client: SupabaseClient) {
    this.client = client;
  }

  public getCatalog(): DataCatalog {
    return {
      taskLibrary: DEFAULT_TASK_LIBRARY,
      cashPurposes: DEFAULT_CASH_PURPOSES,
      nonCashRewards: DEFAULT_NON_CASH_REWARDS,
      badges: DEFAULT_BADGES,
      levels: DEFAULT_LEVELS,
      avatarItems: DEFAULT_AVATAR_ITEMS,
      subscriptionPlans: DEFAULT_SUBSCRIPTION_PLANS,
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private async resolveFamilyId(): Promise<string> {
    if (this.cachedFamilyId) {
      return this.cachedFamilyId;
    }
    const { data, error } = await this.client
      .from('families')
      .select('id')
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(error.message || 'Гэр бүлийн мэдээлэл ачаалж чадсангүй.');
    }
    if (!data?.id) {
      throw new Error('Гэр бүлийн бүртгэл олдсонгүй. Эхлээд нэвтэрч гэр бүл үүсгэнэ үү.');
    }
    this.cachedFamilyId = String(data.id);
    return this.cachedFamilyId;
  }

  private async callRpc<T>(
    fnName: string,
    params: Record<string, unknown>,
  ): Promise<T> {
    const { data, error } = await this.client.rpc(fnName, params);
    if (error) {
      throw new Error(translateAuthError(error));
    }
    return data as T;
  }

  private async uploadDataUrlIfNeeded(
    bucket: 'task-photos' | 'wish-photos',
    familyId: string,
    childId: string,
    urlOrPath: string,
  ): Promise<string> {
    if (!urlOrPath.startsWith('data:image/')) {
      return urlOrPath;
    }

    const { mimeType, bytes } = validateDataUrlImage(urlOrPath);
    const ext =
      mimeType === 'image/png'
        ? 'png'
        : mimeType === 'image/webp'
          ? 'webp'
          : 'jpg';

    const filePath = `${familyId}/${childId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await this.client.storage
      .from(bucket)
      .upload(filePath, bytes, { contentType: mimeType, upsert: false });

    if (error) {
      throw new Error('Зураг байршуулахад алдаа гарлаа. Дахин оролдоно уу.');
    }
    return filePath;
  }

  public async getSnapshot(): Promise<DataSnapshot> {
    const { data: familyRow, error: familyErr } = await this.client
      .from('families')
      .select('*')
      .limit(1)
      .maybeSingle();

    if (familyErr) {
      throw new Error(familyErr.message || 'Өгөгдөл ачаалж чадсангүй.');
    }
    if (!familyRow) {
      throw new Error('Гэр бүлийн бүртгэл олдсонгүй. Эхлээд нэвтэрнэ үү.');
    }

    const family = mapFamily(familyRow as AnyRow);
    this.cachedFamilyId = family.id;

    const [
      membersRes,
      childrenRes,
      tasksRes,
      assignmentsRes,
      submissionsRes,
      nonCashRes,
      closingsRes,
      cashReqRes,
      wishesRes,
      walletTxRes,
      starTxRes,
      rateHistRes,
      childBadgesRes,
      childAvatarRes,
      notifRes,
      auditRes,
      subRes,
    ] = await Promise.all([
      this.client
        .from('family_members')
        .select(MEMBER_SAFE_COLUMNS)
        .eq('family_id', family.id)
        .order('created_at', { ascending: true }),
      this.client
        .from('children')
        .select(CHILD_SAFE_COLUMNS)
        .eq('family_id', family.id)
        .order('created_at', { ascending: true }),
      this.client
        .from('tasks')
        .select('*')
        .eq('family_id', family.id)
        .order('created_at', { ascending: true }),
      this.client
        .from('task_assignments')
        .select('*')
        .eq('family_id', family.id),
      this.client
        .from('submissions')
        .select('*')
        .eq('family_id', family.id)
        .order('created_at', { ascending: false }),
      this.client
        .from('non_cash_rewards')
        .select('*')
        .eq('family_id', family.id)
        .order('granted_at', { ascending: false }),
      this.client
        .from('day_closings')
        .select('*')
        .eq('family_id', family.id)
        .order('day', { ascending: false }),
      this.client
        .from('cash_requests')
        .select('*')
        .eq('family_id', family.id)
        .order('requested_at', { ascending: false }),
      this.client
        .from('wishes')
        .select('*')
        .eq('family_id', family.id)
        .order('priority', { ascending: true }),
      this.client
        .from('wallet_tx')
        .select('*')
        .eq('family_id', family.id)
        .order('created_at', { ascending: false }),
      this.client
        .from('star_tx')
        .select('*')
        .eq('family_id', family.id)
        .order('created_at', { ascending: false }),
      this.client
        .from('point_rate_history')
        .select('*')
        .eq('family_id', family.id)
        .order('changed_at', { ascending: false }),
      this.client
        .from('child_badges')
        .select('*')
        .eq('family_id', family.id),
      this.client
        .from('child_avatar_items')
        .select('*')
        .eq('family_id', family.id),
      this.client
        .from('notifications')
        .select('*')
        .eq('family_id', family.id)
        .order('created_at', { ascending: false }),
      this.client
        .from('audit_logs')
        .select('*')
        .eq('family_id', family.id)
        .order('created_at', { ascending: false })
        .limit(200),
      this.client
        .from('family_subscriptions')
        .select('*')
        .eq('family_id', family.id)
        .maybeSingle(),
    ]);

    const rawSubmissions = ((submissionsRes.data ?? []) as AnyRow[]).map(
      mapSubmission,
    );
    const rawWishes = ((wishesRes.data ?? []) as AnyRow[]).map(mapWish);

    // §11: Хувийн bucket-ийн бүх зургийн замд 10 минутын (600 сек) signed URL олгоно
    const taskPhotoPaths = rawSubmissions.flatMap((s) => s.photoUrls);
    const wishPhotoPaths = rawWishes
      .map((w) => w.imageUrl)
      .filter((p): p is string => Boolean(p));

    const [signedTaskUrls, signedWishUrls] = await Promise.all([
      resolveSignedPhotoUrls(
        this.client,
        'task-photos',
        taskPhotoPaths,
        SIGNED_URL_TTL_SECONDS,
      ),
      resolveSignedPhotoUrls(
        this.client,
        'wish-photos',
        wishPhotoPaths,
        SIGNED_URL_TTL_SECONDS,
      ),
    ]);

    const submissions = rawSubmissions.map((s) => ({
      ...s,
      photoUrls: s.photoUrls.map((p) => signedTaskUrls.get(p) ?? p),
    }));

    const wishes = rawWishes.map((w) => ({
      ...w,
      imageUrl: w.imageUrl ? (signedWishUrls.get(w.imageUrl) ?? w.imageUrl) : null,
    }));

    return {
      isDemo: family.isDemo,
      generatedAt: new Date().toISOString(),
      family,
      members: ((membersRes.data ?? []) as AnyRow[]).map(mapMember),
      children: ((childrenRes.data ?? []) as AnyRow[]).map(mapChild),
      tasks: ((tasksRes.data ?? []) as AnyRow[]).map(mapTask),
      taskAssignments: ((assignmentsRes.data ?? []) as AnyRow[]).map(mapAssignment),
      submissions,
      nonCashRewards: ((nonCashRes.data ?? []) as AnyRow[]).map(mapNonCashReward),
      dayClosings: ((closingsRes.data ?? []) as AnyRow[]).map(mapDayClosing),
      cashRequests: ((cashReqRes.data ?? []) as AnyRow[]).map(mapCashRequest),
      wishes,
      walletTx: ((walletTxRes.data ?? []) as AnyRow[]).map(mapWalletTx),
      starTransactions: ((starTxRes.data ?? []) as AnyRow[]).map(mapStarTx),
      pointRateHistory: ((rateHistRes.data ?? []) as AnyRow[]).map(mapPointRateHistory),
      childBadges: ((childBadgesRes.data ?? []) as AnyRow[]).map(mapChildBadge),
      childAvatarItems: ((childAvatarRes.data ?? []) as AnyRow[]).map(mapChildAvatarItem),
      notifications: ((notifRes.data ?? []) as AnyRow[]).map(mapNotification),
      auditLogs: ((auditRes.data ?? []) as AnyRow[]).map(mapAuditLog),
      subscription: mapSubscription((subRes.data ?? {}) as AnyRow, family.id),
      subscriptionPlans: DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({
        ...p,
        features: [...p.features],
      })),
      subscriptionInvoices: [],
      subscriptionPayments: [],
      subscriptionEvents: [],
      webhookEvents: [],
      trialClaims: [],
    };
  }

  public async resetDemoData(): Promise<DataSnapshot> {
    throw new Error('Бодит өгөгдлийн горимд туршилтын өгөгдлийг дахин үүсгэх боломжгүй.');
  }

  public async setDemoSaturdayMode(_enabled: boolean): Promise<DataSnapshot> {
    throw new Error('Энэ тохиргоо зөвхөн туршилтын горимд ажиллана.');
  }

  public async getChildWalletSummary(childId: string): Promise<WalletSummary> {
    const { data, error } = await this.client
      .from('wallet_summary')
      .select('*')
      .eq('child_id', childId)
      .maybeSingle();

    if (error) {
      throw new Error(error.message || 'Хэтэвчний мэдээлэл ачаалж чадсангүй.');
    }

    const row = (data ?? {}) as AnyRow;
    return {
      totalEarned: toNumber(row.total_earned_mnt, 0),
      totalCashedOut: toNumber(row.total_cashed_out_mnt, 0),
      totalWishSpent: toNumber(row.total_wish_spent_mnt, 0),
      balance: toNumber(row.balance_mnt, 0),
      reserved: toNumber(row.reserved_mnt, 0),
      available: toNumber(row.available_mnt, 0),
    };
  }

  public async verifyChildPin(
    childId: string,
    pin: string,
  ): Promise<PinVerificationResult> {
    // §3: Бодит Supabase клиент дээр Edge Function «verify-pin»-ээр шалгаж,
    // сервер талын claim-тэй хүүхдийн session (magiclink OTP) олгоно.
    if (typeof this.client.functions?.invoke === 'function') {
      const { data, error } = await this.client.functions.invoke<PinEdgeFunctionResponse>(
        'verify-pin',
        {
          body: {
            action: 'verify',
            mode: 'child',
            childId,
            pin,
            deviceFingerprint: getBrowserDeviceFingerprint(),
          },
        },
      );

      if (error && !data) {
        return {
          success: false,
          lockedUntil: null,
          remainingAttempts: 0,
          reason: translateAuthError(error),
        };
      }

      const payload = (data ?? {}) as Partial<PinEdgeFunctionResponse>;
      if (payload.success && payload.tokenHash && this.client.auth?.verifyOtp) {
        const { error: otpErr } = await this.client.auth.verifyOtp({
          token_hash: payload.tokenHash,
          type: 'magiclink',
        });
        if (otpErr) {
          return {
            success: false,
            lockedUntil: null,
            remainingAttempts: 0,
            reason: translateAuthError(otpErr),
          };
        }
      }

      return {
        success: Boolean(payload.success),
        lockedUntil: toStringOrNull(payload.lockedUntil),
        remainingAttempts: toNumber(payload.remainingAttempts, 0),
        reason: payload.reason ?? payload.message ?? undefined,
      };
    }

    const row = await this.callRpc<AnyRow>('verify_child_pin', {
      p_child_id: childId,
      p_pin: pin,
    });
    return {
      success: Boolean(row.success),
      lockedUntil: toStringOrNull(row.locked_until),
      remainingAttempts: toNumber(row.remaining_attempts, 0),
      reason: toStringOrNull(row.reason) ?? undefined,
    };
  }

  public async verifyParentPin(
    _userId: string,
    pin: string,
  ): Promise<PinVerificationResult> {
    if (typeof this.client.functions?.invoke === 'function') {
      const { data, error } = await this.client.functions.invoke<PinEdgeFunctionResponse>(
        'verify-pin',
        {
          body: {
            action: 'verify',
            mode: 'parent',
            pin,
            deviceFingerprint: getBrowserDeviceFingerprint(),
          },
        },
      );

      if (error && !data) {
        return {
          success: false,
          lockedUntil: null,
          remainingAttempts: 0,
          reason: translateAuthError(error),
        };
      }

      const payload = (data ?? {}) as Partial<PinEdgeFunctionResponse>;
      return {
        success: Boolean(payload.success),
        lockedUntil: toStringOrNull(payload.lockedUntil),
        remainingAttempts: toNumber(payload.remainingAttempts, 0),
        reason: payload.reason ?? payload.message ?? undefined,
      };
    }

    const familyId = await this.resolveFamilyId();
    const row = await this.callRpc<AnyRow>('verify_parent_pin', {
      p_family_id: familyId,
      p_pin: pin,
    });
    return {
      success: Boolean(row.success),
      lockedUntil: toStringOrNull(row.locked_until),
      remainingAttempts: toNumber(row.remaining_attempts, 0),
      reason: toStringOrNull(row.reason) ?? undefined,
    };
  }

  public async setChildPin(
    _actorId: string,
    childId: string,
    newPin: string,
  ): Promise<void> {
    await this.callRpc<void>('set_child_pin', {
      p_child_id: childId,
      p_new_pin: newPin,
    });
    this.emit();
  }

  public async setFamilyPointRate(
    input: SetPointRateInput,
  ): Promise<PointRateHistoryEntry> {
    const familyId = await this.resolveFamilyId();
    const row = await this.callRpc<AnyRow>('set_family_point_rate', {
      p_family_id: familyId,
      p_new_rate_mnt: input.newRateMnt,
      p_note: input.note,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapPointRateHistory(row);
  }

  public async updateFamilySettings(
    input: UpdateFamilySettingsInput,
  ): Promise<Family> {
    const familyId = await this.resolveFamilyId();
    const row = await this.callRpc<AnyRow>('update_family_settings', {
      p_family_id: familyId,
      p_record_multiplier: input.recordMultiplier,
      p_cash_request_weekday: input.cashRequestWeekday,
      p_max_active_wishes: input.maxActiveWishes,
      p_photo_retention_days: input.photoRetentionDays,
      p_cash_purposes: input.cashPurposes,
      p_non_cash_reward_options: input.nonCashRewardOptions,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapFamily(row);
  }

  public async addFamilyMember(
    input: AddFamilyMemberInput,
  ): Promise<FamilyMember> {
    const familyId = await this.resolveFamilyId();
    const row = await this.callRpc<AnyRow>('invite_family_member', {
      p_family_id: familyId,
      p_user_id: crypto.randomUUID(),
      p_display_name: input.displayName,
      p_email: input.email,
      p_relationship_label: input.relationshipLabel,
      p_role: input.role,
      p_pin: input.pin,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapMember(row);
  }

  public async updateFamilyMemberRole(
    input: UpdateFamilyMemberRoleInput,
  ): Promise<FamilyMember> {
    const row = await this.callRpc<AnyRow>('update_family_member_role', {
      p_member_id: input.memberId,
      p_role: input.role,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapMember(row);
  }

  public async removeFamilyMember(input: RemoveFamilyMemberInput): Promise<void> {
    await this.callRpc<void>('remove_family_member', {
      p_member_id: input.memberId,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
  }

  public async createTask(input: CreateTaskInput): Promise<Task> {
    const familyId = await this.resolveFamilyId();
    const row = await this.callRpc<AnyRow>('create_task', {
      p_family_id: familyId,
      p_title: input.title,
      p_description: input.description,
      p_icon: input.icon,
      p_category: input.category,
      p_recurrence: input.recurrence,
      p_selected_weekdays: input.selectedWeekdays ?? [],
      p_scheduled_date: input.scheduledDate ?? null,
      p_max_per_day: input.maxPerDay ?? 1,
      p_requires_photo: input.requiresPhoto,
      p_points: input.points ?? 2,
      p_assigned_child_ids: input.assignedChildIds,
    });
    this.emit();
    return mapTask(row);
  }

  public async updateTask(input: UpdateTaskInput): Promise<Task> {
    const row = await this.callRpc<AnyRow>('update_task', {
      p_task_id: input.taskId,
      p_title: input.title,
      p_description: input.description,
      p_icon: input.icon,
      p_category: input.category,
      p_recurrence: input.recurrence,
      p_selected_weekdays: input.selectedWeekdays ?? [],
      p_scheduled_date: input.scheduledDate ?? null,
      p_max_per_day: input.maxPerDay ?? 1,
      p_requires_photo: input.requiresPhoto,
      p_points: input.points ?? 2,
      p_is_active: input.isActive,
      p_assigned_child_ids: input.assignedChildIds,
    });
    this.emit();
    return mapTask(row);
  }

  public async deactivateTask(_actorId: string, taskId: string): Promise<void> {
    await this.callRpc<void>('deactivate_task', { p_task_id: taskId });
    this.emit();
  }

  public async submitTask(input: SubmitTaskInput): Promise<TaskSubmission> {
    const familyId = await this.resolveFamilyId();
    const uploadedPaths = await Promise.all(
      input.photoUrls.map((p) =>
        this.uploadDataUrlIfNeeded('task-photos', familyId, input.childId, p),
      ),
    );
    const row = await this.callRpc<AnyRow>('submit_task', {
      p_child_id: input.childId,
      p_task_id: input.taskId,
      p_task_date: input.taskDate,
      p_photo_paths: uploadedPaths,
      p_previous_submission_id: input.previousSubmissionId ?? null,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapSubmission(row);
  }

  public async reviewSubmission(
    input: ReviewSubmissionInput,
  ): Promise<TaskSubmission> {
    const row = await this.callRpc<AnyRow>('review_submission', {
      p_submission_id: input.submissionId,
      p_rating: input.rating,
      p_bonus_mnt: input.bonusMnt ?? 0,
      p_feedback: input.feedback ?? '',
      p_sticker: input.sticker ?? null,
      p_non_cash_reward: input.nonCashReward
        ? {
            reward_type_code: input.nonCashReward.rewardTypeCode,
            title: input.nonCashReward.title,
            description: input.nonCashReward.description,
          }
        : null,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapSubmission(row);
  }

  public async correctReview(input: CorrectReviewInput): Promise<TaskSubmission> {
    const row = await this.callRpc<AnyRow>('correct_review', {
      p_submission_id: input.submissionId,
      p_rating: input.rating,
      p_bonus_mnt: input.bonusMnt ?? 0,
      p_feedback: input.feedback ?? '',
      p_sticker: input.sticker ?? null,
      p_reason: input.reason,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapSubmission(row);
  }

  public async closeDay(input: CloseDayInput): Promise<DayClosing> {
    const row = await this.callRpc<AnyRow>('close_day', {
      p_child_id: input.childId,
      p_day: input.day,
      p_allow_today: Boolean(input.allowToday),
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapDayClosing(row);
  }

  public async togglePausedDay(input: TogglePausedDayInput): Promise<string[]> {
    const familyId = await this.resolveFamilyId();
    const days = await this.callRpc<string[]>('toggle_paused_day', {
      p_family_id: familyId,
      p_day: input.day,
      p_is_paused: input.isPaused,
      p_reason: input.reason,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return Array.isArray(days) ? days.map(String) : [];
  }

  public async requestCash(input: RequestCashInput): Promise<CashRequest> {
    const row = await this.callRpc<AnyRow>('request_cash', {
      p_child_id: input.childId,
      p_amount_mnt: input.amountMnt,
      p_purpose_code: input.purposeCode,
      p_reason: input.reason,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapCashRequest(row);
  }

  public async approveCashRequest(
    input: ApproveOrDeclineCashInput,
  ): Promise<CashRequest> {
    const row = await this.callRpc<AnyRow>('approve_cash_request', {
      p_cash_request_id: input.cashRequestId,
      p_note: input.note ?? '',
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapCashRequest(row);
  }

  public async declineCashRequest(
    input: ApproveOrDeclineCashInput,
  ): Promise<CashRequest> {
    const row = await this.callRpc<AnyRow>('decline_cash_request', {
      p_cash_request_id: input.cashRequestId,
      p_note: input.note ?? '',
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapCashRequest(row);
  }

  public async cancelCashRequest(
    input: CancelCashRequestInput,
  ): Promise<CashRequest> {
    const row = await this.callRpc<AnyRow>('cancel_cash_request', {
      p_cash_request_id: input.cashRequestId,
      p_note: input.note ?? '',
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapCashRequest(row);
  }

  public async markCashPaid(input: MarkCashPaidInput): Promise<CashRequest> {
    const row = await this.callRpc<AnyRow>('mark_cash_paid', {
      p_cash_request_id: input.cashRequestId,
      p_payout_channel: input.payoutChannel ?? 'cash',
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapCashRequest(row);
  }

  public async payCashNow(input: PayCashNowInput): Promise<CashRequest> {
    const row = await this.callRpc<AnyRow>('pay_cash_now', {
      p_child_id: input.childId,
      p_amount_mnt: input.amountMnt,
      p_purpose_code: input.purposeCode,
      p_reason: input.reason,
      p_payout_channel: input.payoutChannel ?? 'cash',
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapCashRequest(row);
  }

  public async confirmCashReceived(
    _childId: string,
    cashRequestId: string,
  ): Promise<CashRequest> {
    const row = await this.callRpc<AnyRow>('confirm_cash_received', {
      p_cash_request_id: cashRequestId,
    });
    this.emit();
    return mapCashRequest(row);
  }

  public async disputeCash(
    _childId: string,
    cashRequestId: string,
    note: string,
  ): Promise<CashRequest> {
    const row = await this.callRpc<AnyRow>('dispute_cash', {
      p_cash_request_id: cashRequestId,
      p_note: note,
    });
    this.emit();
    return mapCashRequest(row);
  }

  public async resolveCashDispute(
    input: ResolveCashDisputeInput,
  ): Promise<CashRequest> {
    const row = await this.callRpc<AnyRow>('resolve_cash_dispute', {
      p_cash_request_id: input.cashRequestId,
      p_resolution_type: input.resolutionType,
      p_note: input.note,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapCashRequest(row);
  }

  public async adjustWallet(
    input: AdjustWalletInput,
  ): Promise<WalletTransaction> {
    const row = await this.callRpc<AnyRow>('adjust_wallet', {
      p_child_id: input.childId,
      p_amount_mnt: input.amountMnt,
      p_note: input.note,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapWalletTx(row);
  }

  public async createWish(input: CreateWishInput): Promise<Wish> {
    const familyId = await this.resolveFamilyId();
    const imagePath = input.imageUrl
      ? await this.uploadDataUrlIfNeeded(
          'wish-photos',
          familyId,
          input.childId,
          input.imageUrl,
        )
      : null;

    const row = await this.callRpc<AnyRow>('create_wish', {
      p_child_id: input.childId,
      p_title: input.title,
      p_description: input.description,
      p_image_path: imagePath,
      p_link_url: input.linkUrl ?? null,
      p_is_main_goal: Boolean(input.isMainGoal),
    });
    this.emit();
    return mapWish(row);
  }

  public async setWishPrice(input: SetWishPriceInput): Promise<Wish> {
    const row = await this.callRpc<AnyRow>('set_wish_price', {
      p_wish_id: input.wishId,
      p_price_mnt: input.priceMnt,
      p_parent_share_pct: input.parentSharePct,
      p_note: input.note ?? '',
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapWish(row);
  }

  public async requestWish(input: WishActionInput): Promise<Wish> {
    const row = await this.callRpc<AnyRow>('request_wish', {
      p_wish_id: input.wishId,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapWish(row);
  }

  public async cancelWishRequest(input: WishActionInput): Promise<Wish> {
    const row = await this.callRpc<AnyRow>('cancel_wish_request', {
      p_wish_id: input.wishId,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapWish(row);
  }

  public async rejectWish(input: RejectWishInput): Promise<Wish> {
    const row = await this.callRpc<AnyRow>('reject_wish', {
      p_wish_id: input.wishId,
      p_note: input.note,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapWish(row);
  }

  public async purchaseWish(input: WishActionInput): Promise<Wish> {
    const row = await this.callRpc<AnyRow>('purchase_wish', {
      p_wish_id: input.wishId,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapWish(row);
  }

  public async confirmWishReceived(
    _childId: string,
    wishId: string,
  ): Promise<Wish> {
    const row = await this.callRpc<AnyRow>('confirm_wish_received', {
      p_wish_id: wishId,
    });
    this.emit();
    return mapWish(row);
  }

  public async setMainGoalWish(input: SetMainGoalInput): Promise<Wish> {
    const row = await this.callRpc<AnyRow>('set_main_goal_wish', {
      p_child_id: input.childId,
      p_wish_id: input.wishId,
    });
    this.emit();
    return mapWish(row);
  }

  public async reorderWishes(input: ReorderWishesInput): Promise<Wish[]> {
    const rows = await this.callRpc<AnyRow[]>('reorder_wishes', {
      p_child_id: input.childId,
      p_ordered_wish_ids: input.orderedWishIds,
    });
    this.emit();
    return Array.isArray(rows) ? rows.map(mapWish) : [];
  }

  public async deleteWish(input: DeleteWishInput): Promise<Wish> {
    const row = await this.callRpc<AnyRow>('delete_wish', {
      p_wish_id: input.wishId,
      p_note: input.note ?? '',
    });
    this.emit();
    return mapWish(row);
  }

  public async equipAvatarItem(
    input: EquipAvatarItemInput,
  ): Promise<ChildProfile> {
    const row = await this.callRpc<AnyRow>('equip_avatar_item', {
      p_child_id: input.childId,
      p_slot: input.slot,
      p_avatar_item_id: input.avatarItemId,
    });
    this.emit();
    return mapChild(row);
  }

  public async requestNonCashReward(
    input: RequestNonCashRewardInput,
  ): Promise<NonCashReward> {
    const row = await this.callRpc<AnyRow>('request_non_cash_reward', {
      p_reward_id: input.rewardId,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapNonCashReward(row);
  }

  public async fulfillNonCashReward(
    input: FulfillNonCashRewardInput,
  ): Promise<NonCashReward> {
    const row = await this.callRpc<AnyRow>('fulfill_non_cash_reward', {
      p_reward_id: input.rewardId,
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    return mapNonCashReward(row);
  }

  public async markNotificationRead(notificationId: string): Promise<void> {
    const { error } = await this.client
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', notificationId);
    if (error) {
      throw new Error(error.message || 'Мэдэгдэл шинэчлэхэд алдаа гарлаа.');
    }
    this.emit();
  }

  public async markAllNotificationsRead(
    input: MarkAllNotificationsReadInput,
  ): Promise<void> {
    const familyId = await this.resolveFamilyId();
    let query = this.client
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('family_id', familyId)
      .eq('recipient_role', input.recipientRole)
      .eq('is_read', false);

    if (input.recipientRole === 'child' && input.childId) {
      query = query.eq('recipient_child_id', input.childId);
    }

    const { error } = await query;
    if (error) {
      throw new Error(error.message || 'Мэдэгдлүүдийг шинэчлэхэд алдаа гарлаа.');
    }
    this.emit();
  }

  public async createSubscriptionInvoice(
    input: CreateSubscriptionInvoiceInput,
  ): Promise<SubscriptionInvoice> {
    const familyId = await this.resolveFamilyId();
    const row = await this.callRpc<AnyRow>('create_subscription_invoice', {
      p_family_id: familyId,
      p_plan_id: input.planId,
      p_provider: 'qpay_sandbox',
      p_idempotency_key: input.idempotencyKey,
    });
    this.emit();
    const snap = (row.plan_snapshot ?? {}) as AnyRow;
    return {
      id: String(row.id ?? ''),
      familyId: String(row.family_id ?? familyId),
      subscriptionId: String(row.subscription_id ?? ''),
      planId: String(snap.plan_id ?? input.planId),
      planName: String(snap.name ?? 'Гэр бүлийн багц'),
      amountMnt: toNumber(row.amount_mnt, 0),
      status: String(row.status ?? 'pending') as SubscriptionInvoice['status'],
      provider: String(row.provider ?? 'qpay_sandbox'),
      providerInvoiceRef: String(row.provider_invoice_ref ?? ''),
      providerPaymentRef: toStringOrNull(row.provider_payment_ref),
      checkoutUrl: toStringOrNull(row.checkout_url),
      qrPayload: toStringOrNull(row.qr_payload),
      issuedAt: String(row.issued_at ?? new Date().toISOString()),
      expiresAt: String(row.expires_at ?? new Date().toISOString()),
      paidAt: toStringOrNull(row.paid_at),
      refundedAt: toStringOrNull(row.refunded_at),
    };
  }

  public async processSandboxQPayWebhook(
    _input: SandboxQPayWebhookInput,
  ): Promise<SandboxQPayWebhookResult> {
    throw new Error(
      'Бодит орчинд төлбөрийн мэдэгдлийг зөвхөн серверийн qpay-webhook функц хүлээн авна.',
    );
  }

  public async cancelSubscriptionAtPeriodEnd(
    input: CancelSubscriptionInput,
  ): Promise<FamilySubscription> {
    const familyId = await this.resolveFamilyId();
    const row = await this.callRpc<AnyRow>('cancel_subscription_at_period_end', {
      p_family_id: familyId,
      p_reason: input.reason ?? '',
    });
    this.emit();
    return mapSubscription(row, familyId);
  }

  public async adminUpdateSubscriptionPlan(
    input: AdminUpdatePlanInput,
  ): Promise<SubscriptionPlan> {
    const row = await this.callRpc<AnyRow>('admin_upsert_subscription_plan', {
      p_plan_id: input.planId,
      p_name: input.name,
      p_price_mnt: input.priceMnt,
      p_max_children: input.maxChildren,
      p_max_guardians: input.maxGuardians,
      p_is_active: input.isActive,
    });
    this.emit();
    return {
      id: String(row.id ?? input.planId),
      code: String(row.code ?? ''),
      name: String(row.name ?? input.name),
      priceMnt: row.price_mnt === null ? null : toNumber(row.price_mnt, 0),
      currency: 'MNT',
      billingInterval: 'month',
      maxChildren: toNumber(row.max_children, input.maxChildren),
      maxGuardians: toNumber(row.max_guardians, input.maxGuardians),
      features: Array.isArray(row.features) ? row.features.map(String) : [],
      isActive: Boolean(row.is_active),
    };
  }

  public async adminManageFamilySubscription(
    input: AdminManageSubscriptionInput,
  ): Promise<FamilySubscription> {
    const familyId = input.familyId ?? (await this.resolveFamilyId());
    const row = await this.callRpc<AnyRow>('admin_manage_family_subscription', {
      p_family_id: familyId,
      p_action: input.action,
      p_days: input.days ?? 30,
      p_reason: input.reason,
    });
    this.emit();
    return mapSubscription(row, familyId);
  }

  public async setDemoSubscriptionStatus(
    _status: SubscriptionStatus,
  ): Promise<DataSnapshot> {
    throw new Error('Энэ туршилтын төлөв солигч зөвхөн туршилтын горимд ажиллана.');
  }

  public async registerDemoTrialClaim(
    _ownerUserId: string,
    _familyId: string,
    _familyName: string,
  ): Promise<SubscriptionTrialClaim> {
    throw new Error('Туршилтын эрсдэл шалгах функц зөвхөн туршилтын горимд ажиллана.');
  }
}
