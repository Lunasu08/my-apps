import {
  addDaysIso,
  addDaysToDateKey,
  addMonthsIso,
  assertWriteEntitlement,
  buildSandboxQPayPayload,
  calculateActiveStreakDays,
  calculateChildWishShare,
  calculateDailyBaseEarnings,
  calculateDailyClosing,
  calculateLevelFromStars,
  calculateTaskSubmissionEvaluation,
  calculateWalletSummary,
  computeDeterministicSandboxSignature,
  constantTimeEqual,
  DEFAULT_CASH_REQUEST_WEEKDAY,
  DEFAULT_POINT_RATE_MNT,
  detectRepeatTrialRisk,
  evaluateEligibleBadgeCodes,
  getDateKeyUB,
  getEffectivePointRateForDate,
  hasWeeklyCashRequestUsed,
  INVOICE_EXPIRY_MINUTES,
  isActiveWishStatus,
  isAvatarItemUnlocked,
  isCashRequestAllowedOnWeekday,
  isWithinDisputeWindow,
  MAX_ACTIVE_WISHES,
  SANDBOX_QPAY_PROVIDER,
  sanitizeWishLinkUrl,
  schedulePointRateFromTomorrow,
  TRIAL_DURATION_DAYS,
  validateCashRequestAmount,
  validateWalletAdjustment,
} from '@/src/domain';
import type { WalletSummary } from '@/src/domain';
import { createDemoDatabase, hashPinDemo } from '@/src/data/demoSeed';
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
  ApproveOrDeclineCashInput,
  AdjustWalletInput,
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
  CashRequest,
  ChildProfile,
  DayClosing,
  DemoDatabaseState,
  Family,
  FamilyMember,
  FamilyMemberRole,
  FamilySubscription,
  NonCashReward,
  PointRateHistoryEntry,
  SubscriptionInvoice,
  SubscriptionPlan,
  SubscriptionStatus,
  SubscriptionTrialClaim,
  Task,
  TaskSubmission,
  WalletTransaction,
  Wish,
} from '@/src/types/domain';

const DEMO_STORAGE_KEY = 'geriyn-baatar-demo-db-v1';
const FORBIDDEN_PINS = new Set(['0000', '1111', '1234', '4321', '2222', '9999']);
export const DEMO_SANDBOX_WEBHOOK_KEY = 'geriyn_baatar_sandbox_demo';

function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function stableHashPayload(payload: unknown): string {
  return JSON.stringify(payload);
}

function resolveEffectiveRateForDb(
  db: DemoDatabaseState,
  dateKeyUB: string,
): number {
  const chronologicalSchedule = [...db.pointRateHistory]
    .reverse()
    .map((entry) => ({
      rateMnt: entry.newRateMnt,
      effectiveFromDate: entry.effectiveFromDate,
    }));
  const fallback =
    Number.isInteger(db.family.pointValueMnt) && db.family.pointValueMnt >= 1
      ? db.family.pointValueMnt
      : DEFAULT_POINT_RATE_MNT;
  return getEffectivePointRateForDate(
    dateKeyUB,
    chronologicalSchedule,
    fallback,
  );
}

function toSnapshot(db: DemoDatabaseState): DataSnapshot {
  const {
    pinHashesByChildId: _hiddenPins,
    parentPinHashesByUserId: _hiddenParentPins,
    parentPinLockState: _hiddenParentLocks,
    idempotencyStore: _hiddenKeys,
    ...safeState
  } = db;
  const cloned = structuredClone(safeState);
  cloned.family.pointValueMnt = resolveEffectiveRateForDb(
    db,
    getDateKeyUB(new Date()),
  );
  return cloned;
}

export class MockDataAdapter implements IDataAdapter {
  public readonly mode = 'demo' as const;
  private db: DemoDatabaseState;
  private listeners = new Set<() => void>();
  private readonly storageKey: string;

  constructor(storageKey = DEMO_STORAGE_KEY) {
    this.storageKey = storageKey;
    this.db = this.loadInitialState();
  }

  private loadInitialState(): DemoDatabaseState {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(this.storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as DemoDatabaseState;
          if (parsed && parsed.isDemo && parsed.family && Array.isArray(parsed.children)) {
            const freshFallback = createDemoDatabase();
            if (!Array.isArray(parsed.family.pausedDays)) {
              parsed.family.pausedDays = [];
            }
            if (typeof parsed.family.cashRequestWeekday !== 'number') {
              parsed.family.cashRequestWeekday = DEFAULT_CASH_REQUEST_WEEKDAY;
            }
            if (typeof parsed.family.maxActiveWishes !== 'number') {
              parsed.family.maxActiveWishes = MAX_ACTIVE_WISHES;
            }
            if (!Array.isArray(parsed.family.cashPurposes)) {
              parsed.family.cashPurposes = DEFAULT_CASH_PURPOSES.map((p) => ({
                ...p,
              }));
            }
            if (!Array.isArray(parsed.family.nonCashRewardOptions)) {
              parsed.family.nonCashRewardOptions = DEFAULT_NON_CASH_REWARDS.map(
                (r) => ({ ...r }),
              );
            }
            if (typeof parsed.family.demoSimulateSaturday !== 'boolean') {
              parsed.family.demoSimulateSaturday = false;
            }
            if (!parsed.parentPinHashesByUserId) {
              parsed.parentPinHashesByUserId = freshFallback.parentPinHashesByUserId;
            }
            if (!parsed.parentPinLockState) {
              parsed.parentPinLockState = {};
            }
            if (Array.isArray(parsed.nonCashRewards)) {
              parsed.nonCashRewards = parsed.nonCashRewards.map((r) => ({
                ...r,
                status:
                  r.status ?? (r.isFulfilled ? 'fulfilled' : 'granted'),
                requestedAt: r.requestedAt ?? null,
                fulfilledAt: r.fulfilledAt ?? null,
                fulfilledBy: r.fulfilledBy ?? null,
              }));
            }
            if (!Array.isArray(parsed.subscriptionPlans)) {
              parsed.subscriptionPlans = freshFallback.subscriptionPlans;
            }
            if (!Array.isArray(parsed.subscriptionInvoices)) {
              parsed.subscriptionInvoices = [];
            }
            if (!Array.isArray(parsed.subscriptionPayments)) {
              parsed.subscriptionPayments = [];
            }
            if (!Array.isArray(parsed.subscriptionEvents)) {
              parsed.subscriptionEvents = freshFallback.subscriptionEvents;
            }
            if (!Array.isArray(parsed.webhookEvents)) {
              parsed.webhookEvents = [];
            }
            if (!Array.isArray(parsed.trialClaims)) {
              parsed.trialClaims = freshFallback.trialClaims;
            }
            return parsed;
          }
        }
      } catch {
        // Fallback to fresh demo seed
      }
    }
    const fresh = createDemoDatabase();
    this.persist(fresh);
    return fresh;
  }

  private persist(state: DemoDatabaseState): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(this.storageKey, JSON.stringify(state));
      } catch {
        // Ignore storage quota errors in restricted sandboxes
      }
    }
  }

  private commit(): void {
    this.persist(this.db);
    for (const listener of this.listeners) {
      listener();
    }
  }

  private resolveActorRole(actorId: string): FamilyMemberRole | null {
    if (this.db.isDemo && actorId === 'demo_user_viewer') {
      return 'viewer';
    }
    const member = this.db.members.find((m) => m.userId === actorId);
    if (!member || member.status !== 'active') {
      return null;
    }
    return member.role;
  }

  private assertParentWriter(actorId: string): void {
    const role = this.resolveActorRole(actorId);
    if (role !== 'owner' && role !== 'guardian') {
      throw new Error(
        role === 'viewer'
          ? '«Зөвхөн харах» эрхтэй гишүүн өөрчлөлт оруулах боломжгүй.'
          : 'Энэ үйлдлийг хийх эцэг эх/асран хамгаалагчийн эрхгүй байна.',
      );
    }
  }

  private assertOwner(actorId: string): void {
    const role = this.resolveActorRole(actorId);
    if (role !== 'owner') {
      throw new Error('Энэ тохиргоог зөвхөн гэр бүлийн эзэмшигч өөрчилнө.');
    }
  }

  private assertCanChangeRate(actorId: string): void {
    const role = this.resolveActorRole(actorId);
    if (role !== 'owner') {
      throw new Error('1 онооны ханшийг зөвхөн гэр бүлийн эзэмшигч өөрчилнө.');
    }
  }

  private runIdempotent<T>(
    actor: string,
    operation: string,
    key: string,
    payload: unknown,
    fn: () => T,
  ): T {
    if (!key || key.trim().length === 0) {
      throw new Error('idempotencyKey заавал шаардлагатай.');
    }
    const compositeKey = `${actor}:${operation}:${key}`;
    const requestHash = stableHashPayload(payload);
    const existing = this.db.idempotencyStore[compositeKey];
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new Error('409: Ижил idempotencyKey дээр өөр өгөгдөл ирлээ.');
      }
      return structuredClone(existing.result) as T;
    }

    const result = fn();
    this.db.idempotencyStore[compositeKey] = {
      requestHash,
      result: structuredClone(result),
    };
    this.commit();
    return result;
  }

  private computeWalletSummaryForChild(childId: string): WalletSummary {
    const txs = this.db.walletTx.filter((t) => t.childId === childId);
    const reqs = this.db.cashRequests.filter((r) => r.childId === childId);
    const childWishes = this.db.wishes
      .filter((w) => w.childId === childId && w.childShareMnt !== null)
      .map((w) => ({
        status: w.status,
        childShareMnt: w.childShareMnt ?? 0,
      }));
    return calculateWalletSummary(txs, reqs, childWishes);
  }

  private evaluateBadgesAndAvatarUnlocks(childId: string, nowIso: string): void {
    const child = this.db.children.find((c) => c.id === childId);
    if (!child) return;

    const childSubs = this.db.submissions.filter((s) => s.childId === childId);
    const childClosings = this.db.dayClosings.filter(
      (c) => c.childId === childId,
    );
    const childWishes = this.db.wishes.filter((w) => w.childId === childId);
    const todayUB = getDateKeyUB(nowIso);
    const streakDays = calculateActiveStreakDays(
      this.db.submissions,
      childId,
      todayUB,
    );

    const eligibleCodes = evaluateEligibleBadgeCodes({
      submissions: childSubs,
      dayClosings: childClosings,
      wishes: childWishes,
      streakDays,
      totalStars: child.totalStars,
    });

    const existingBadgeCodes = new Set(
      this.db.childBadges
        .filter((cb) => cb.childId === childId)
        .map((cb) => cb.badgeCode),
    );

    for (const code of eligibleCodes) {
      if (existingBadgeCodes.has(code)) continue;
      existingBadgeCodes.add(code);
      this.db.childBadges.push({
        id: createId('cb'),
        childId,
        badgeCode: code,
        awardedAt: nowIso,
      });
      const def = DEFAULT_BADGES.find((b) => b.code === code);
      this.db.notifications.unshift({
        id: createId('notif'),
        familyId: this.db.family.id,
        recipientRole: 'child',
        recipientChildId: childId,
        title: 'Шинэ тэмдэг авлаа!',
        body: def
          ? `«${def.title}» — ${def.description}`
          : `Шинэ амжилтын тэмдэг нээгдлээ.`,
        isRead: false,
        createdAt: nowIso,
      });
    }

    const unlockedAvatarIds = new Set(
      this.db.childAvatarItems
        .filter((item) => item.childId === childId)
        .map((item) => item.avatarItemId),
    );

    for (const avatarItem of DEFAULT_AVATAR_ITEMS) {
      if (unlockedAvatarIds.has(avatarItem.id)) continue;
      if (isAvatarItemUnlocked(avatarItem, child.level, existingBadgeCodes)) {
        unlockedAvatarIds.add(avatarItem.id);
        this.db.childAvatarItems.push({
          id: createId('cai'),
          childId,
          avatarItemId: avatarItem.id,
          unlockedAt: nowIso,
        });
      }
    }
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

  public async getSnapshot(): Promise<DataSnapshot> {
    return toSnapshot(this.db);
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public async resetDemoData(): Promise<DataSnapshot> {
    this.db = createDemoDatabase(new Date());
    this.commit();
    return toSnapshot(this.db);
  }

  public async getChildWalletSummary(childId: string): Promise<WalletSummary> {
    return this.computeWalletSummaryForChild(childId);
  }

  public async verifyChildPin(
    childId: string,
    pin: string,
  ): Promise<PinVerificationResult> {
    const child = this.db.children.find((c) => c.id === childId);
    if (!child) {
      throw new Error('Хүүхдийн профайл олдсонгүй.');
    }

    const nowMs = Date.now();
    if (child.pinLockedUntil && new Date(child.pinLockedUntil).getTime() > nowMs) {
      return {
        success: false,
        lockedUntil: child.pinLockedUntil,
        remainingAttempts: 0,
        reason: 'pin_locked',
      };
    }

    const storedHash = this.db.pinHashesByChildId[childId];
    if (storedHash && hashPinDemo(pin) === storedHash) {
      child.pinFailCount = 0;
      child.pinLockedUntil = null;
      this.commit();
      return {
        success: true,
        lockedUntil: null,
        remainingAttempts: 5,
      };
    }

    child.pinFailCount += 1;
    let lockedUntil: string | null = null;
    if (child.pinFailCount >= 5) {
      const lockMinutes = child.pinFailCount >= 10 ? 60 : 15;
      lockedUntil = new Date(nowMs + lockMinutes * 60 * 1000).toISOString();
      child.pinLockedUntil = lockedUntil;
    }
    this.commit();

    return {
      success: false,
      lockedUntil,
      remainingAttempts: Math.max(0, 5 - (child.pinFailCount % 5 || 5)),
      reason: lockedUntil ? 'pin_locked' : 'invalid_pin',
    };
  }

  public async verifyParentPin(
    userId: string,
    pin: string,
  ): Promise<PinVerificationResult> {
    const role = this.resolveActorRole(userId);
    const storedHash = this.db.parentPinHashesByUserId[userId];
    if (!role || !storedHash) {
      throw new Error('Эцэг эхийн профайл олдсонгүй.');
    }

    const lock = this.db.parentPinLockState[userId] ?? {
      failCount: 0,
      lockedUntil: null,
    };
    const nowMs = Date.now();
    if (lock.lockedUntil && new Date(lock.lockedUntil).getTime() > nowMs) {
      return {
        success: false,
        lockedUntil: lock.lockedUntil,
        remainingAttempts: 0,
        reason: 'pin_locked',
      };
    }

    if (hashPinDemo(pin) === storedHash) {
      this.db.parentPinLockState[userId] = { failCount: 0, lockedUntil: null };
      this.commit();
      return {
        success: true,
        lockedUntil: null,
        remainingAttempts: 5,
      };
    }

    const nextFailCount = lock.failCount + 1;
    let lockedUntil: string | null = null;
    if (nextFailCount >= 5) {
      const lockMinutes = nextFailCount >= 10 ? 60 : 15;
      lockedUntil = new Date(nowMs + lockMinutes * 60 * 1000).toISOString();
    }
    this.db.parentPinLockState[userId] = {
      failCount: nextFailCount,
      lockedUntil,
    };
    this.commit();

    return {
      success: false,
      lockedUntil,
      remainingAttempts: Math.max(0, 5 - (nextFailCount % 5 || 5)),
      reason: lockedUntil ? 'pin_locked' : 'invalid_pin',
    };
  }

  public async setChildPin(
    actorId: string,
    childId: string,
    newPin: string,
  ): Promise<void> {
    this.assertParentWriter(actorId);
    if (!/^\d{4}$/.test(newPin) || FORBIDDEN_PINS.has(newPin)) {
      throw new Error('Хэт энгийн эсвэл буруу 4 оронтой ПИН байна.');
    }
    const child = this.db.children.find((c) => c.id === childId);
    if (!child) {
      throw new Error('Хүүхэд олдсонгүй.');
    }
    this.db.pinHashesByChildId[childId] = hashPinDemo(newPin);
    child.pinFailCount = 0;
    child.pinLockedUntil = null;
    this.commit();
  }

  public async setFamilyPointRate(
    input: SetPointRateInput,
  ): Promise<PointRateHistoryEntry> {
    this.assertCanChangeRate(input.actorId);
    return this.runIdempotent(
      input.actorId,
      'set_family_point_rate',
      input.idempotencyKey,
      { newRateMnt: input.newRateMnt, note: input.note },
      () => {
        if (!Number.isInteger(input.newRateMnt) || input.newRateMnt < 1) {
          throw new Error('1 онооны ханш 1₮-өөс багагүй бүхэл тоо байна.');
        }
        const now = new Date();
        const todayUB = getDateKeyUB(now);
        const scheduled = schedulePointRateFromTomorrow(input.newRateMnt, now);
        const previousRate = resolveEffectiveRateForDb(this.db, todayUB);

        const entry: PointRateHistoryEntry = {
          id: createId('rate'),
          familyId: this.db.family.id,
          previousRateMnt: previousRate,
          newRateMnt: input.newRateMnt,
          changedBy: input.actorId,
          changedAt: now.toISOString(),
          effectiveFromDate: scheduled.effectiveFromDate,
          note: input.note.trim() || '1 онооны ханш шинэчлэл',
        };
        this.db.pointRateHistory.unshift(entry);
        this.db.family.pointValueMnt = resolveEffectiveRateForDb(this.db, todayUB);
        this.db.family.updatedAt = now.toISOString();
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'set_family_point_rate',
          targetType: 'family',
          targetId: this.db.family.id,
          details: {
            previousRate,
            newRateMnt: input.newRateMnt,
            effectiveFromDate: scheduled.effectiveFromDate,
          },
          createdAt: now.toISOString(),
        });
        return entry;
      },
    );
  }

  public async updateFamilySettings(
    input: UpdateFamilySettingsInput,
  ): Promise<Family> {
    this.assertOwner(input.actorId);
    return this.runIdempotent(
      input.actorId,
      'update_family_settings',
      input.idempotencyKey,
      input,
      () => {
        if (input.recordMultiplier !== 1 && input.recordMultiplier !== 2) {
          throw new Error('Рекордын үржвэр зөвхөн 1 эсвэл 2 байна.');
        }
        if (
          !Number.isInteger(input.cashRequestWeekday) ||
          input.cashRequestWeekday < 1 ||
          input.cashRequestWeekday > 7
        ) {
          throw new Error('Мөнгө хүсэх гараг Даваа–Ням (1–7) хооронд байна.');
        }
        if (
          !Number.isInteger(input.maxActiveWishes) ||
          input.maxActiveWishes < 1 ||
          input.maxActiveWishes > 20
        ) {
          throw new Error('Идэвхтэй хүслийн дээд тоо 1–20 хооронд байна.');
        }
        if (
          !Number.isInteger(input.photoRetentionDays) ||
          input.photoRetentionDays < 7 ||
          input.photoRetentionDays > 365
        ) {
          throw new Error('Зураг хадгалах хугацаа 7–365 хоног байна.');
        }
        if (input.cashPurposes.length === 0) {
          throw new Error('Дор хаяж 1 мөнгө хүсэх зориулалт заавал байна.');
        }
        if (input.nonCashRewardOptions.length === 0) {
          throw new Error('Дор хаяж 1 эрхийн урамшуулал заавал байна.');
        }

        const nowIso = new Date().toISOString();
        this.db.family.recordMultiplier = input.recordMultiplier;
        this.db.family.cashRequestWeekday = input.cashRequestWeekday;
        this.db.family.maxActiveWishes = input.maxActiveWishes;
        this.db.family.photoRetentionDays = input.photoRetentionDays;
        this.db.family.cashPurposes = input.cashPurposes.map((p) => ({
          code: p.code.trim(),
          label: p.label.trim(),
          icon: p.icon || 'tag',
        }));
        this.db.family.nonCashRewardOptions = input.nonCashRewardOptions.map(
          (r) => ({
            code: r.code.trim(),
            label: r.label.trim(),
            description: r.description.trim(),
            icon: r.icon || 'sparkles',
          }),
        );
        this.db.family.updatedAt = nowIso;

        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'update_family_settings',
          targetType: 'family',
          targetId: this.db.family.id,
          details: {
            recordMultiplier: input.recordMultiplier,
            cashRequestWeekday: input.cashRequestWeekday,
            maxActiveWishes: input.maxActiveWishes,
            photoRetentionDays: input.photoRetentionDays,
            cashPurposeCount: input.cashPurposes.length,
            nonCashRewardCount: input.nonCashRewardOptions.length,
          },
          createdAt: nowIso,
        });

        return structuredClone(this.db.family);
      },
    );
  }

  public async addFamilyMember(
    input: AddFamilyMemberInput,
  ): Promise<FamilyMember> {
    this.assertOwner(input.actorId);
    assertWriteEntitlement(this.db.subscription);
    const displayName = input.displayName.trim();
    const email = input.email.trim().toLowerCase();
    const relationshipLabel = input.relationshipLabel.trim();
    if (!displayName) {
      throw new Error('Гишүүний нэрийг заавал оруулна уу.');
    }
    if (!/^\d{6}$/.test(input.pin) || ['000000', '111111', '123456', '654321'].includes(input.pin)) {
      throw new Error('Хэт энгийн биш 6 оронтой ПИН код оруулна уу.');
    }

    return this.runIdempotent(
      input.actorId,
      'add_family_member',
      input.idempotencyKey,
      input,
      () => {
        if (
          email &&
          this.db.members.some((m) => m.email.toLowerCase() === email)
        ) {
          throw new Error('Энэ имэйл хаягтай гишүүн аль хэдийн бүртгэлтэй байна.');
        }

        const nowIso = new Date().toISOString();
        const userId = createId('member_user');
        const member: FamilyMember = {
          id: createId('member'),
          familyId: this.db.family.id,
          userId,
          displayName,
          email: email || `${userId}@ger.mn`,
          relationshipLabel:
            relationshipLabel ||
            (input.role === 'guardian' ? 'Туслагч' : 'Зөвхөн харах'),
          role: input.role,
          status: 'active',
          createdAt: nowIso,
        };
        this.db.members.push(member);
        this.db.parentPinHashesByUserId[userId] = hashPinDemo(input.pin);

        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'add_family_member',
          targetType: 'family_member',
          targetId: member.id,
          details: { displayName: member.displayName, role: member.role },
          createdAt: nowIso,
        });
        return member;
      },
    );
  }

  public async updateFamilyMemberRole(
    input: UpdateFamilyMemberRoleInput,
  ): Promise<FamilyMember> {
    this.assertOwner(input.actorId);
    return this.runIdempotent(
      input.actorId,
      'update_family_member_role',
      input.idempotencyKey,
      input,
      () => {
        const member = this.db.members.find((m) => m.id === input.memberId);
        if (!member) {
          throw new Error('Гэр бүлийн гишүүн олдсонгүй.');
        }
        if (member.role === 'owner' || member.userId === this.db.family.ownerUserId) {
          throw new Error('Гэр бүлийн эзэмшигчийн эрхийг бууруулах боломжгүй.');
        }
        const previousRole = member.role;
        member.role = input.role;
        const nowIso = new Date().toISOString();
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'update_family_member_role',
          targetType: 'family_member',
          targetId: member.id,
          details: { previousRole, nextRole: input.role },
          createdAt: nowIso,
        });
        return member;
      },
    );
  }

  public async removeFamilyMember(
    input: RemoveFamilyMemberInput,
  ): Promise<void> {
    this.assertOwner(input.actorId);
    this.runIdempotent(
      input.actorId,
      'remove_family_member',
      input.idempotencyKey,
      input,
      () => {
        const member = this.db.members.find((m) => m.id === input.memberId);
        if (!member) {
          throw new Error('Гэр бүлийн гишүүн олдсонгүй.');
        }
        if (member.role === 'owner' || member.userId === this.db.family.ownerUserId) {
          throw new Error('Гэр бүлийн эзэмшигчийг хасах боломжгүй.');
        }
        this.db.members = this.db.members.filter((m) => m.id !== input.memberId);
        delete this.db.parentPinHashesByUserId[member.userId];
        delete this.db.parentPinLockState[member.userId];

        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'remove_family_member',
          targetType: 'family_member',
          targetId: member.id,
          details: { displayName: member.displayName, role: member.role },
          createdAt: new Date().toISOString(),
        });
        return true;
      },
    );
  }

  public async createTask(input: CreateTaskInput): Promise<Task> {
    this.assertParentWriter(input.actorId);
    assertWriteEntitlement(this.db.subscription);
    const title = input.title.trim();
    if (!title) {
      throw new Error('Даалгаврын нэр заавал оруулна уу.');
    }
    const points = input.points ?? 2;
    if (!Number.isInteger(points) || points < 1 || points > 100) {
      throw new Error('Даалгаврын оноо 1–100 хооронд бүхэл тоо байна.');
    }
    if (input.recurrence === 'selected_days' && (!input.selectedWeekdays || input.selectedWeekdays.length === 0)) {
      throw new Error('Сонгосон гараг горимд дор хаяж 1 гараг сонгоно уу.');
    }
    if (input.recurrence === 'once' && !input.scheduledDate) {
      throw new Error('Нэг удаагийн даалгаварт огноо заавал сонгоно уу.');
    }

    const nowIso = new Date().toISOString();
    const todayUB = getDateKeyUB(nowIso);
    const task: Task = {
      id: createId('task'),
      familyId: this.db.family.id,
      title,
      description: input.description.trim(),
      icon: input.icon,
      category: input.category,
      recurrence: input.recurrence,
      selectedWeekdays: input.selectedWeekdays ?? [],
      scheduledDate: input.scheduledDate ?? null,
      maxPerDay: Math.max(1, Math.min(10, input.maxPerDay ?? 1)),
      requiresPhoto: input.requiresPhoto,
      points,
      isActive: true,
      createdAt: nowIso,
    };
    this.db.tasks.push(task);
    for (const childId of input.assignedChildIds) {
      this.db.taskAssignments.push({
        id: createId('assign'),
        taskId: task.id,
        childId,
        assignedDate: todayUB,
        endDate: null,
      });
    }
    this.db.auditLogs.unshift({
      id: createId('audit'),
      familyId: this.db.family.id,
      actorId: input.actorId,
      action: 'create_task',
      targetType: 'task',
      targetId: task.id,
      details: { title: task.title, points, recurrence: task.recurrence },
      createdAt: nowIso,
    });
    this.commit();
    return structuredClone(task);
  }

  public async updateTask(input: UpdateTaskInput): Promise<Task> {
    this.assertParentWriter(input.actorId);
    assertWriteEntitlement(this.db.subscription);
    const task = this.db.tasks.find((t) => t.id === input.taskId);
    if (!task) {
      throw new Error('Даалгавар олдсонгүй.');
    }
    const title = input.title.trim();
    if (!title) {
      throw new Error('Даалгаврын нэр заавал оруулна уу.');
    }
    const points = input.points ?? task.points ?? 2;
    if (!Number.isInteger(points) || points < 1 || points > 100) {
      throw new Error('Даалгаврын оноо 1–100 хооронд бүхэл тоо байна.');
    }
    if (input.recurrence === 'selected_days' && (!input.selectedWeekdays || input.selectedWeekdays.length === 0)) {
      throw new Error('Сонгосон гараг горимд дор хаяж 1 гараг сонгоно уу.');
    }
    if (input.recurrence === 'once' && !input.scheduledDate) {
      throw new Error('Нэг удаагийн даалгаварт огноо заавал сонгоно уу.');
    }

    const nowIso = new Date().toISOString();
    const todayUB = getDateKeyUB(nowIso);
    const yesterdayUB = addDaysToDateKey(todayUB, -1);

    task.title = title;
    task.description = input.description.trim();
    task.icon = input.icon;
    task.category = input.category;
    task.recurrence = input.recurrence;
    task.selectedWeekdays = [...(input.selectedWeekdays ?? [])];
    task.scheduledDate = input.scheduledDate ?? null;
    task.maxPerDay = Math.max(1, Math.min(10, input.maxPerDay ?? 1));
    task.requiresPhoto = input.requiresPhoto;
    task.points = points;
    task.isActive = input.isActive;

    const desiredChildSet = new Set(input.assignedChildIds);
    for (const assignment of this.db.taskAssignments) {
      if (assignment.taskId !== task.id) continue;
      if (desiredChildSet.has(assignment.childId)) {
        assignment.endDate = null;
      } else if (!assignment.endDate || assignment.endDate >= todayUB) {
        assignment.endDate = yesterdayUB;
      }
    }
    for (const childId of desiredChildSet) {
      const existing = this.db.taskAssignments.find(
        (a) => a.taskId === task.id && a.childId === childId,
      );
      if (!existing) {
        this.db.taskAssignments.push({
          id: createId('assign'),
          taskId: task.id,
          childId,
          assignedDate: todayUB,
          endDate: null,
        });
      }
    }

    this.db.auditLogs.unshift({
      id: createId('audit'),
      familyId: this.db.family.id,
      actorId: input.actorId,
      action: 'update_task',
      targetType: 'task',
      targetId: task.id,
      details: { title: task.title, points, isActive: task.isActive },
      createdAt: nowIso,
    });
    this.commit();
    return structuredClone(task);
  }

  public async deactivateTask(actorId: string, taskId: string): Promise<void> {
    this.assertParentWriter(actorId);
    const task = this.db.tasks.find((t) => t.id === taskId);
    if (task) {
      task.isActive = false;
      this.db.auditLogs.unshift({
        id: createId('audit'),
        familyId: this.db.family.id,
        actorId,
        action: 'deactivate_task',
        targetType: 'task',
        targetId: task.id,
        details: { title: task.title },
        createdAt: new Date().toISOString(),
      });
      this.commit();
    }
  }

  public async submitTask(input: SubmitTaskInput): Promise<TaskSubmission> {
    assertWriteEntitlement(this.db.subscription);
    return this.runIdempotent(
      input.childId,
      'submit_task',
      input.idempotencyKey,
      input,
      () => {
        const task = this.db.tasks.find((t) => t.id === input.taskId && t.isActive);
        if (!task) {
          throw new Error('Идэвхтэй даалгавар олдсонгүй.');
        }
        const isClosed = this.db.dayClosings.some(
          (c) => c.childId === input.childId && c.day === input.taskDate,
        );
        if (isClosed) {
          throw new Error('Хаагдсан өдөр шинэ илгээлт авахгүй.');
        }
        if (task.requiresPhoto && input.photoUrls.length === 0) {
          throw new Error('Энэ даалгаварт 1–3 зураг шаардлагатай.');
        }
        if (input.photoUrls.length > 3) {
          throw new Error('Хамгийн ихдээ 3 зураг илгээнэ.');
        }
        const countToday = this.db.submissions.filter(
          (s) =>
            s.childId === input.childId &&
            s.taskId === input.taskId &&
            s.taskDate === input.taskDate &&
            (s.status === 'pending' || s.status === 'approved'),
        ).length;
        if (countToday >= task.maxPerDay) {
          throw new Error('Өнөөдрийн даалгаврын дээд тоонд хүрсэн байна.');
        }

        const submission: TaskSubmission = {
          id: createId('sub'),
          familyId: this.db.family.id,
          childId: input.childId,
          taskId: task.id,
          taskTitleSnapshot: task.title,
          taskDate: input.taskDate,
          photoUrls: [...input.photoUrls],
          status: 'pending',
          previousSubmissionId: input.previousSubmissionId ?? null,
          rating: null,
          awardedPoints: 0,
          pointValueMntSnapshot: null,
          awardedMnt: 0,
          bonusMnt: 0,
          stars: 0,
          feedback: '',
          sticker: null,
          reviewedBy: null,
          reviewedAt: null,
          createdAt: new Date().toISOString(),
        };
        this.db.submissions.unshift(submission);
        return submission;
      },
    );
  }

  public async reviewSubmission(
    input: ReviewSubmissionInput,
  ): Promise<TaskSubmission> {
    this.assertParentWriter(input.actorId);
    assertWriteEntitlement(this.db.subscription);
    return this.runIdempotent(
      input.actorId,
      'review_submission',
      input.idempotencyKey,
      input,
      () => {
        const sub = this.db.submissions.find((s) => s.id === input.submissionId);
        if (!sub || sub.status !== 'pending') {
          throw new Error('Зөвхөн «Хянагдаж байна» төлөвтэй илгээлтийг үнэлнэ.');
        }
        if (
          (input.rating === 'redo' || input.rating === 'rejected') &&
          (!input.feedback || input.feedback.trim().length === 0)
        ) {
          throw new Error('Дахин хийх эсвэл татгалзах үед тайлбар заавал бичнэ.');
        }

        const task = this.db.tasks.find((t) => t.id === sub.taskId);
        const taskPoints = task?.points ?? 2;
        const activeRateToday = resolveEffectiveRateForDb(
          this.db,
          getDateKeyUB(new Date()),
        );
        const evaluation = calculateTaskSubmissionEvaluation(
          input.rating,
          activeRateToday,
          taskPoints,
          input.bonusMnt ?? 0,
        );
        const nowIso = new Date().toISOString();

        sub.status =
          input.rating === 'redo'
            ? 'redo'
            : input.rating === 'rejected'
              ? 'rejected'
              : 'approved';
        sub.rating = input.rating;
        sub.awardedPoints = evaluation.awardedPoints;
        sub.pointValueMntSnapshot = evaluation.pointValueMntSnapshot;
        sub.awardedMnt = evaluation.awardedMnt;
        sub.bonusMnt = evaluation.bonusMnt;
        sub.stars = evaluation.stars;
        sub.feedback = input.feedback?.trim() ?? '';
        sub.sticker = input.sticker ?? null;
        sub.reviewedBy = input.actorId;
        sub.reviewedAt = nowIso;

        if (evaluation.stars > 0) {
          const child = this.db.children.find((c) => c.id === sub.childId);
          if (child) {
            this.db.starTransactions.push({
              id: createId('star'),
              familyId: this.db.family.id,
              childId: child.id,
              deltaStars: evaluation.stars,
              submissionId: sub.id,
              reason: `${sub.taskTitleSnapshot} · үнэлгээ`,
              createdBy: input.actorId,
              createdAt: nowIso,
            });
            const totalStars = Math.max(
              0,
              this.db.starTransactions
                .filter((st) => st.childId === child.id)
                .reduce((sum, st) => sum + st.deltaStars, 0),
            );
            child.totalStars = totalStars;
            child.level = calculateLevelFromStars(totalStars, child.level);
          }
        }

        if (sub.status === 'approved' && input.nonCashReward) {
          this.db.nonCashRewards.unshift({
            id: createId('ncr'),
            familyId: this.db.family.id,
            childId: sub.childId,
            submissionId: sub.id,
            rewardTypeCode: input.nonCashReward.rewardTypeCode,
            title: input.nonCashReward.title.trim(),
            description: input.nonCashReward.description.trim(),
            grantedBy: input.actorId,
            grantedAt: nowIso,
            status: 'granted',
            requestedAt: null,
            fulfilledAt: null,
            fulfilledBy: null,
            isFulfilled: false,
          });
        }

        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'child',
          recipientChildId: sub.childId,
          title:
            sub.status === 'approved'
              ? 'Даалгавар батлагдлаа'
              : sub.status === 'redo'
                ? 'Дахин хийх тайлбар ирлээ'
                : 'Илгээлт татгалзагдлаа',
          body:
            sub.status === 'approved'
              ? `«${sub.taskTitleSnapshot}» шалгагдаж +${evaluation.stars} од олгогдлоо.`
              : `«${sub.taskTitleSnapshot}»: ${sub.feedback}`,
          isRead: false,
          createdAt: nowIso,
        });

        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'review_submission',
          targetType: 'submission',
          targetId: sub.id,
          details: {
            rating: sub.rating,
            awardedMnt: sub.awardedMnt,
            bonusMnt: sub.bonusMnt,
            stars: sub.stars,
          },
          createdAt: nowIso,
        });

        if (sub.status === 'approved') {
          this.evaluateBadgesAndAvatarUnlocks(sub.childId, nowIso);
        }

        return sub;
      },
    );
  }

  public async correctReview(
    input: CorrectReviewInput,
  ): Promise<TaskSubmission> {
    this.assertParentWriter(input.actorId);
    const reason = input.reason.trim();
    if (!reason) {
      throw new Error('Үнэлгээ засах шалтгаан заавал бичнэ.');
    }
    return this.runIdempotent(
      input.actorId,
      'correct_review',
      input.idempotencyKey,
      input,
      () => {
        const sub = this.db.submissions.find((s) => s.id === input.submissionId);
        if (!sub || sub.status === 'pending' || sub.status === 'unsent') {
          throw new Error('Зөвхөн өмнө нь шалгасан илгээлтийн үнэлгээг засна.');
        }
        const isDayClosed = this.db.dayClosings.some(
          (c) => c.childId === sub.childId && c.day === sub.taskDate,
        );
        if (isDayClosed) {
          throw new Error(
            'Хаагдсан өдрийн үнэлгээг шууд засах боломжгүй. Хэтэвчний залруулга ашиглана уу.',
          );
        }
        if (
          (input.rating === 'redo' || input.rating === 'rejected') &&
          (!input.feedback || input.feedback.trim().length === 0)
        ) {
          throw new Error('Дахин хийх эсвэл татгалзах үед тайлбар заавал бичнэ.');
        }

        const task = this.db.tasks.find((t) => t.id === sub.taskId);
        const taskPoints = task?.points ?? 2;
        const rateSnapshot =
          sub.pointValueMntSnapshot ??
          resolveEffectiveRateForDb(this.db, getDateKeyUB(new Date()));
        const nextEval = calculateTaskSubmissionEvaluation(
          input.rating,
          rateSnapshot,
          taskPoints,
          input.bonusMnt ?? 0,
        );
        const nowIso = new Date().toISOString();

        const prevRating = sub.rating;
        const prevStars = sub.stars;
        const prevAwardedMnt = sub.awardedMnt;
        const prevBonusMnt = sub.bonusMnt;

        const child = this.db.children.find((c) => c.id === sub.childId);
        if (child && prevStars > 0) {
          this.db.starTransactions.push({
            id: createId('star'),
            familyId: this.db.family.id,
            childId: child.id,
            deltaStars: -prevStars,
            submissionId: sub.id,
            reason: `${sub.taskTitleSnapshot} · үнэлгээ засвар буцаалт (${reason})`,
            createdBy: input.actorId,
            createdAt: nowIso,
          });
        }

        sub.status =
          input.rating === 'redo'
            ? 'redo'
            : input.rating === 'rejected'
              ? 'rejected'
              : 'approved';
        sub.rating = input.rating;
        sub.awardedPoints = nextEval.awardedPoints;
        sub.pointValueMntSnapshot = nextEval.pointValueMntSnapshot;
        sub.awardedMnt = nextEval.awardedMnt;
        sub.bonusMnt = nextEval.bonusMnt;
        sub.stars = nextEval.stars;
        sub.feedback = input.feedback?.trim() ?? sub.feedback;
        sub.sticker = input.sticker !== undefined ? input.sticker : sub.sticker;
        sub.reviewedBy = input.actorId;
        sub.reviewedAt = nowIso;

        if (child) {
          if (nextEval.stars > 0) {
            this.db.starTransactions.push({
              id: createId('star'),
              familyId: this.db.family.id,
              childId: child.id,
              deltaStars: nextEval.stars,
              submissionId: sub.id,
              reason: `${sub.taskTitleSnapshot} · зассан үнэлгээ (${reason})`,
              createdBy: input.actorId,
              createdAt: nowIso,
            });
          }
          const totalStars = Math.max(
            0,
            this.db.starTransactions
              .filter((st) => st.childId === child.id)
              .reduce((sum, st) => sum + st.deltaStars, 0),
          );
          child.totalStars = totalStars;
          child.level = calculateLevelFromStars(totalStars, child.level);
        }

        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'correct_review',
          targetType: 'submission',
          targetId: sub.id,
          details: {
            reason,
            previous: {
              rating: prevRating,
              awardedMnt: prevAwardedMnt,
              bonusMnt: prevBonusMnt,
              stars: prevStars,
            },
            next: {
              rating: sub.rating,
              awardedMnt: sub.awardedMnt,
              bonusMnt: sub.bonusMnt,
              stars: sub.stars,
            },
          },
          createdAt: nowIso,
        });

        if (sub.status === 'approved') {
          this.evaluateBadgesAndAvatarUnlocks(sub.childId, nowIso);
        }

        return sub;
      },
    );
  }

  public async closeDay(input: CloseDayInput): Promise<DayClosing> {
    this.assertParentWriter(input.actorId);
    assertWriteEntitlement(this.db.subscription);
    return this.runIdempotent(
      input.actorId,
      'close_day',
      input.idempotencyKey,
      input,
      () => {
        const existing = this.db.dayClosings.find(
          (c) => c.childId === input.childId && c.day === input.day,
        );
        if (existing) {
          return existing;
        }

        const todayUB = getDateKeyUB(new Date());
        if (input.day > todayUB) {
          throw new Error('Ирээдүйн өдрийг хаах боломжгүй.');
        }
        if (input.day === todayUB && !input.allowToday) {
          throw new Error(
            'Өнөөдрийн өдрийг эрт хаахын тулд баталгаажуулалт шаардлагатай.',
          );
        }
        if (this.db.family.pausedDays.includes(input.day)) {
          throw new Error('Амралтын/түр зогсоосон өдрийг хаах шаардлагагүй.');
        }

        const child = this.db.children.find((c) => c.id === input.childId);
        if (!child) {
          throw new Error('Хүүхэд олдсонгүй.');
        }

        const startDay = child.lastClosedDate
          ? addDaysToDateKey(child.lastClosedDate, 1)
          : child.activeFrom;
        let cursor = startDay;
        while (cursor < input.day) {
          const isPaused = this.db.family.pausedDays.includes(cursor);
          const alreadyClosed = this.db.dayClosings.some(
            (c) => c.childId === child.id && c.day === cursor,
          );
          if (!isPaused && !alreadyClosed) {
            throw new Error(
              `Өдрүүдийг дарааллаар нь хаана уу. Эхлээд ${cursor} өдрийг хаана уу.`,
            );
          }
          cursor = addDaysToDateKey(cursor, 1);
        }

        const hasPending = this.db.submissions.some(
          (s) =>
            s.childId === input.childId &&
            s.taskDate === input.day &&
            s.status === 'pending',
        );
        if (hasPending) {
          throw new Error('Хянагдаж буй илгээлт байгаа тул өдөр хаах боломжгүй.');
        }

        const daySubmissions = this.db.submissions
          .filter((s) => s.childId === input.childId && s.taskDate === input.day)
          .map((s) => ({
            status:
              s.status === 'approved' ||
              s.status === 'pending' ||
              s.status === 'redo' ||
              s.status === 'rejected'
                ? s.status
                : ('pending' as const),
            awardedMnt: s.awardedMnt,
            bonusMnt: s.bonusMnt,
          }));

        const baseMnt = calculateDailyBaseEarnings(daySubmissions);
        const calc = calculateDailyClosing({
          baseMnt,
          previousBestMnt: child.bestDailyMnt,
          allowedMultiplier: this.db.family.recordMultiplier,
        });

        const nowIso = new Date().toISOString();
        const closing: DayClosing = {
          id: createId('closing'),
          familyId: this.db.family.id,
          childId: child.id,
          day: input.day,
          baseMnt: calc.baseMnt,
          previousBestMnt: calc.previousBestMnt,
          newBestMnt: calc.newBestMnt,
          isRecord: calc.isRecord,
          multiplier: calc.multiplier,
          amountMnt: calc.amountMnt,
          closedBy: input.actorId,
          closedAt: nowIso,
        };
        this.db.dayClosings.push(closing);
        child.bestDailyMnt = calc.newBestMnt;
        if (!child.lastClosedDate || input.day > child.lastClosedDate) {
          child.lastClosedDate = input.day;
        }

        if (calc.shouldCreateWalletTx) {
          this.db.walletTx.push({
            id: createId('tx'),
            familyId: this.db.family.id,
            childId: child.id,
            type: 'day_earning',
            amountMnt: calc.amountMnt,
            dayClosingId: closing.id,
            wishId: null,
            cashRequestId: null,
            note: calc.isRecord
              ? `${input.day} өдрийн орлого (Рекорд ×${calc.multiplier})`
              : `${input.day} өдрийн орлого`,
            idempotencyKey: `day_closing_${closing.id}`,
            createdBy: input.actorId,
            createdAt: nowIso,
          });
        }

        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'close_day',
          targetType: 'day_closing',
          targetId: closing.id,
          details: {
            childId: child.id,
            day: input.day,
            baseMnt: calc.baseMnt,
            isRecord: calc.isRecord,
            multiplier: calc.multiplier,
            amountMnt: calc.amountMnt,
          },
          createdAt: nowIso,
        });

        this.evaluateBadgesAndAvatarUnlocks(child.id, nowIso);

        return closing;
      },
    );
  }

  public async togglePausedDay(input: TogglePausedDayInput): Promise<string[]> {
    this.assertParentWriter(input.actorId);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.day)) {
      throw new Error('Огнооны формат буруу байна.');
    }
    return this.runIdempotent(
      input.actorId,
      'toggle_paused_day',
      input.idempotencyKey,
      input,
      () => {
        if (input.isPaused) {
          const alreadyClosed = this.db.dayClosings.some(
            (c) => c.day === input.day,
          );
          if (alreadyClosed) {
            throw new Error(
              'Аль нэг хүүхдийн өдөр аль хэдийн хаагдсан тул амралтын өдөр болгох боломжгүй.',
            );
          }
          if (!this.db.family.pausedDays.includes(input.day)) {
            this.db.family.pausedDays.push(input.day);
            this.db.family.pausedDays.sort();
          }
        } else {
          this.db.family.pausedDays = this.db.family.pausedDays.filter(
            (d) => d !== input.day,
          );
        }

        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'toggle_paused_day',
          targetType: 'family',
          targetId: this.db.family.id,
          details: {
            day: input.day,
            isPaused: input.isPaused,
            reason: input.reason.trim(),
          },
          createdAt: new Date().toISOString(),
        });

        return [...this.db.family.pausedDays];
      },
    );
  }

  public async setDemoSaturdayMode(enabled: boolean): Promise<DataSnapshot> {
    if (!this.db.isDemo) {
      throw new Error('Зөвхөн туршилтын горимд ашиглана.');
    }
    this.db.family.demoSimulateSaturday = enabled;
    this.db.family.updatedAt = new Date().toISOString();
    this.commit();
    return toSnapshot(this.db);
  }

  public async requestCash(input: RequestCashInput): Promise<CashRequest> {
    assertWriteEntitlement(this.db.subscription);
    return this.runIdempotent(
      input.childId,
      'request_cash',
      input.idempotencyKey,
      input,
      () => {
        if (!input.purposeCode || input.purposeCode.trim().length === 0) {
          throw new Error('Зориулалт заавал сонгоно уу.');
        }
        const now = new Date();
        const todayUB = getDateKeyUB(now);
        const simulateSat = Boolean(
          this.db.isDemo && this.db.family.demoSimulateSaturday,
        );
        const weekdayAllowed = isCashRequestAllowedOnWeekday(
          todayUB,
          this.db.family.cashRequestWeekday ?? DEFAULT_CASH_REQUEST_WEEKDAY,
          simulateSat,
        );
        if (!weekdayAllowed) {
          throw new Error(
            'Мөнгө авах хүсэлтийг зөвхөн тогтоосон гарагт гаргах боломжтой.',
          );
        }

        const childRequests = this.db.cashRequests.filter(
          (r) => r.childId === input.childId,
        );
        const weeklyUsed = hasWeeklyCashRequestUsed(
          childRequests.map((r) => ({
            status: r.status,
            requestedDateKeyUB: getDateKeyUB(r.requestedAt),
          })),
          todayUB,
        );
        if (weeklyUsed) {
          throw new Error('7 хоногт зөвхөн нэг удаа мөнгө авах хүсэлт гаргана.');
        }

        const wallet = this.computeWalletSummaryForChild(input.childId);
        const hasOpen = childRequests.some(
          (r) => r.status === 'pending' || r.status === 'approved',
        );
        const check = validateCashRequestAmount(
          input.amountMnt,
          wallet.available,
          hasOpen,
        );
        if (!check.valid) {
          if (check.reason === 'open_request_exists') {
            throw new Error('Шийдвэрлэгдээгүй мөнгө авах хүсэлт аль хэдийн байна.');
          }
          if (check.reason === 'exceeds_available_balance') {
            throw new Error('Ашиглах боломжтой үлдэгдлээс их дүн хүсэх боломжгүй.');
          }
          throw new Error('Хүсэх мөнгөний дүн 1₮-өөс багагүй бүхэл тоо байна.');
        }

        const nowIso = now.toISOString();
        const child = this.db.children.find((c) => c.id === input.childId);
        const req: CashRequest = {
          id: createId('cash_req'),
          familyId: this.db.family.id,
          childId: input.childId,
          amountMnt: input.amountMnt,
          purposeCode: input.purposeCode.trim(),
          reason: input.reason.trim(),
          status: 'pending',
          method: 'cash_in_hand',
          payoutChannel: null,
          requestedAt: nowIso,
          approvedBy: null,
          approvedAt: null,
          paidBy: null,
          paidAt: null,
          confirmedAt: null,
          autoConfirmed: false,
          resolutionType: null,
          note: '',
        };
        this.db.cashRequests.unshift(req);

        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'parent',
          recipientChildId: null,
          title: 'Мөнгө авах шинэ хүсэлт',
          body: `${child?.name ?? 'Хүүхэд'} ${input.amountMnt.toLocaleString('en-US')}₮ авах хүсэлт илгээлээ.`,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.childId,
          action: 'request_cash',
          targetType: 'cash_request',
          targetId: req.id,
          details: { amountMnt: req.amountMnt, purposeCode: req.purposeCode },
          createdAt: nowIso,
        });
        return req;
      },
    );
  }

  public async approveCashRequest(
    input: ApproveOrDeclineCashInput,
  ): Promise<CashRequest> {
    this.assertParentWriter(input.actorId);
    return this.runIdempotent(
      input.actorId,
      'approve_cash_request',
      input.idempotencyKey,
      input,
      () => {
        const req = this.db.cashRequests.find(
          (r) => r.id === input.cashRequestId,
        );
        if (!req || req.status !== 'pending') {
          throw new Error('Зөвхөн хүлээгдэж буй хүсэлтийг зөвшөөрнө.');
        }
        const wallet = this.computeWalletSummaryForChild(req.childId);
        if (req.amountMnt > wallet.available) {
          throw new Error('Ашиглах боломжтой үлдэгдэл хүрэлцэхгүй байна.');
        }
        const nowIso = new Date().toISOString();
        req.status = 'approved';
        req.approvedBy = input.actorId;
        req.approvedAt = nowIso;
        if (input.note) req.note = input.note.trim();

        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'child',
          recipientChildId: req.childId,
          title: 'Мөнгөний хүсэлт зөвшөөрөгдлөө',
          body: `${req.amountMnt.toLocaleString('en-US')}₮-ийн хүсэлт зөвшөөрөгдөж түгжигдлээ.`,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'approve_cash_request',
          targetType: 'cash_request',
          targetId: req.id,
          details: { childId: req.childId, amountMnt: req.amountMnt },
          createdAt: nowIso,
        });
        return req;
      },
    );
  }

  public async declineCashRequest(
    input: ApproveOrDeclineCashInput,
  ): Promise<CashRequest> {
    this.assertParentWriter(input.actorId);
    if (!input.note || input.note.trim().length === 0) {
      throw new Error('Татгалзах шалтгаан заавал бичнэ.');
    }
    return this.runIdempotent(
      input.actorId,
      'decline_cash_request',
      input.idempotencyKey,
      input,
      () => {
        const req = this.db.cashRequests.find(
          (r) => r.id === input.cashRequestId,
        );
        if (!req || (req.status !== 'pending' && req.status !== 'approved')) {
          throw new Error('Энэ төлөвтэй хүсэлтийг татгалзах боломжгүй.');
        }
        const nowIso = new Date().toISOString();
        req.status = 'declined';
        req.note = input.note!.trim();

        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'child',
          recipientChildId: req.childId,
          title: 'Мөнгөний хүсэлтээс татгалзлаа',
          body: req.note,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'decline_cash_request',
          targetType: 'cash_request',
          targetId: req.id,
          details: { childId: req.childId, note: req.note },
          createdAt: nowIso,
        });
        return req;
      },
    );
  }

  public async cancelCashRequest(
    input: CancelCashRequestInput,
  ): Promise<CashRequest> {
    return this.runIdempotent(
      input.actorId,
      'cancel_cash_request',
      input.idempotencyKey,
      input,
      () => {
        const req = this.db.cashRequests.find(
          (r) => r.id === input.cashRequestId,
        );
        if (!req) {
          throw new Error('Мөнгө авах хүсэлт олдсонгүй.');
        }
        const isChildOwner = input.actorId === req.childId;
        if (isChildOwner) {
          if (req.status !== 'pending') {
            throw new Error(
              'Хүүхэд зөвхөн «Хүлээгдэж байна» төлөвтэй хүсэлтийг цуцална.',
            );
          }
        } else {
          this.assertParentWriter(input.actorId);
          if (req.status !== 'pending' && req.status !== 'approved') {
            throw new Error('Энэ төлөвтэй хүсэлтийг цуцлах боломжгүй.');
          }
        }

        const nowIso = new Date().toISOString();
        req.status = 'cancelled';
        req.note =
          input.note?.trim() ||
          (isChildOwner ? 'Хүүхэд өөрөө цуцалсан' : 'Эцэг эх цуцалсан');

        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'cancel_cash_request',
          targetType: 'cash_request',
          targetId: req.id,
          details: { childId: req.childId, note: req.note },
          createdAt: nowIso,
        });
        return req;
      },
    );
  }

  public async markCashPaid(input: MarkCashPaidInput): Promise<CashRequest> {
    this.assertParentWriter(input.actorId);
    return this.runIdempotent(
      input.actorId,
      'mark_cash_paid',
      input.idempotencyKey,
      input,
      () => {
        const req = this.db.cashRequests.find(
          (r) => r.id === input.cashRequestId,
        );
        if (!req || req.status !== 'approved') {
          throw new Error('Зөвхөн зөвшөөрөгдсөн хүсэлтийг өгсөн болгоно.');
        }
        const wallet = this.computeWalletSummaryForChild(req.childId);
        if (wallet.balance - req.amountMnt < 0) {
          throw new Error('Сөрөг үлдэгдэл үүсэх тул төлөх боломжгүй.');
        }
        const channel = input.payoutChannel ?? 'cash';
        const channelLabel = channel === 'bank' ? 'Банкаар' : 'Бэлнээр';
        const nowIso = new Date().toISOString();
        req.status = 'paid';
        req.payoutChannel = channel;
        req.paidBy = input.actorId;
        req.paidAt = nowIso;

        this.db.walletTx.push({
          id: createId('tx'),
          familyId: this.db.family.id,
          childId: req.childId,
          type: 'cash_out',
          amountMnt: -req.amountMnt,
          dayClosingId: null,
          wishId: null,
          cashRequestId: req.id,
          note: `${req.reason || 'Мөнгө гардуулсан'} (${channelLabel})`,
          idempotencyKey: `cash_out_${req.id}`,
          createdBy: input.actorId,
          createdAt: nowIso,
        });

        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'child',
          recipientChildId: req.childId,
          title: 'Мөнгө өглөө гэж бүртгэгдлээ',
          body: `${req.amountMnt.toLocaleString('en-US')}₮ (${channelLabel}) өгөгдлөө. Хүлээн авснаа баталгаажуулна уу.`,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'mark_cash_paid',
          targetType: 'cash_request',
          targetId: req.id,
          details: {
            childId: req.childId,
            amountMnt: req.amountMnt,
            payoutChannel: channel,
          },
          createdAt: nowIso,
        });
        return req;
      },
    );
  }

  public async payCashNow(input: PayCashNowInput): Promise<CashRequest> {
    this.assertParentWriter(input.actorId);
    return this.runIdempotent(
      input.actorId,
      'pay_cash_now',
      input.idempotencyKey,
      input,
      () => {
        if (!input.purposeCode || input.purposeCode.trim().length === 0) {
          throw new Error('Зориулалт заавал сонгоно уу.');
        }
        const wallet = this.computeWalletSummaryForChild(input.childId);
        if (!Number.isInteger(input.amountMnt) || input.amountMnt < 1) {
          throw new Error('Дүн 1₮-өөс багагүй бүхэл тоо байна.');
        }
        if (input.amountMnt > wallet.available) {
          throw new Error('Ашиглах боломжтой үлдэгдэл хүрэлцэхгүй байна.');
        }
        const channel = input.payoutChannel ?? 'cash';
        const channelLabel = channel === 'bank' ? 'Банкаар' : 'Бэлнээр';
        const nowIso = new Date().toISOString();
        const req: CashRequest = {
          id: createId('cash_req'),
          familyId: this.db.family.id,
          childId: input.childId,
          amountMnt: input.amountMnt,
          purposeCode: input.purposeCode.trim(),
          reason: input.reason.trim(),
          status: 'paid',
          method: 'instant_handover',
          payoutChannel: channel,
          requestedAt: nowIso,
          approvedBy: input.actorId,
          approvedAt: nowIso,
          paidBy: input.actorId,
          paidAt: nowIso,
          confirmedAt: null,
          autoConfirmed: false,
          resolutionType: null,
          note: `Шууд гардуулсан (${channelLabel})`,
        };
        this.db.cashRequests.unshift(req);
        this.db.walletTx.push({
          id: createId('tx'),
          familyId: this.db.family.id,
          childId: input.childId,
          type: 'cash_out',
          amountMnt: -input.amountMnt,
          dayClosingId: null,
          wishId: null,
          cashRequestId: req.id,
          note: `${req.reason || 'Шууд мөнгө өгсөн'} (${channelLabel})`,
          idempotencyKey: `cash_out_${req.id}`,
          createdBy: input.actorId,
          createdAt: nowIso,
        });

        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'child',
          recipientChildId: input.childId,
          title: 'Мөнгө шууд өглөө',
          body: `${input.amountMnt.toLocaleString('en-US')}₮ (${channelLabel}) өглөө гэж бүртгэгдлээ.`,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'pay_cash_now',
          targetType: 'cash_request',
          targetId: req.id,
          details: {
            childId: input.childId,
            amountMnt: input.amountMnt,
            payoutChannel: channel,
          },
          createdAt: nowIso,
        });
        return req;
      },
    );
  }

  public async confirmCashReceived(
    childId: string,
    cashRequestId: string,
  ): Promise<CashRequest> {
    const req = this.db.cashRequests.find(
      (r) => r.id === cashRequestId && r.childId === childId,
    );
    if (!req || req.status !== 'paid') {
      throw new Error('Зөвхөн «Өгсөн» төлөвтэй хүсэлтийг батална.');
    }
    const nowIso = new Date().toISOString();
    req.status = 'received';
    req.confirmedAt = nowIso;
    this.db.auditLogs.unshift({
      id: createId('audit'),
      familyId: this.db.family.id,
      actorId: childId,
      action: 'confirm_cash_received',
      targetType: 'cash_request',
      targetId: req.id,
      details: { amountMnt: req.amountMnt },
      createdAt: nowIso,
    });
    this.commit();
    return structuredClone(req);
  }

  public async disputeCash(
    childId: string,
    cashRequestId: string,
    note: string,
  ): Promise<CashRequest> {
    const req = this.db.cashRequests.find(
      (r) => r.id === cashRequestId && r.childId === childId,
    );
    if (!req || req.status !== 'paid') {
      throw new Error('Зөвхөн «Өгсөн» төлөвтэй хүсэлт дээр маргаан нээнэ.');
    }
    if (!req.paidAt || !isWithinDisputeWindow(req.paidAt)) {
      throw new Error('72 цаг хэтэрсэн тул маргаан нээх хугацаа дууссан байна.');
    }
    const nowIso = new Date().toISOString();
    const child = this.db.children.find((c) => c.id === childId);
    req.status = 'disputed';
    req.note = note.trim() || 'Аваагүй гэж мэдэгдсэн';

    this.db.notifications.unshift({
      id: createId('notif'),
      familyId: this.db.family.id,
      recipientRole: 'parent',
      recipientChildId: null,
      title: 'Мөнгө аваагүй гэж мэдэгдлээ',
      body: `${child?.name ?? 'Хүүхэд'} ${req.amountMnt.toLocaleString('en-US')}₮-ийг аваагүй гэж мэдэгдлээ: ${req.note}`,
      isRead: false,
      createdAt: nowIso,
    });
    this.db.auditLogs.unshift({
      id: createId('audit'),
      familyId: this.db.family.id,
      actorId: childId,
      action: 'dispute_cash',
      targetType: 'cash_request',
      targetId: req.id,
      details: { note: req.note },
      createdAt: nowIso,
    });
    this.commit();
    return structuredClone(req);
  }

  public async resolveCashDispute(
    input: ResolveCashDisputeInput,
  ): Promise<CashRequest> {
    this.assertParentWriter(input.actorId);
    if (!input.note || input.note.trim().length === 0) {
      throw new Error('Маргаан шийдвэрлэх тайлбар заавал бичнэ.');
    }
    return this.runIdempotent(
      input.actorId,
      'resolve_cash_dispute',
      input.idempotencyKey,
      input,
      () => {
        const req = this.db.cashRequests.find(
          (r) => r.id === input.cashRequestId,
        );
        if (!req || req.status !== 'disputed') {
          throw new Error(
            'Зөвхөн «Аваагүй гэж мэдэгдсэн» төлөвтэй хүсэлтийг шийдвэрлэнэ.',
          );
        }
        const nowIso = new Date().toISOString();
        const reasonText = input.note.trim();
        req.status = 'resolved';
        req.resolutionType = input.resolutionType;
        req.note = reasonText;

        if (input.resolutionType === 'refund_adjustment') {
          this.db.walletTx.push({
            id: createId('tx'),
            familyId: this.db.family.id,
            childId: req.childId,
            type: 'adjustment',
            amountMnt: req.amountMnt,
            dayClosingId: null,
            wishId: null,
            cashRequestId: req.id,
            note: `Маргааны буцаан олголт: ${reasonText}`,
            idempotencyKey: `resolve_refund_${req.id}`,
            createdBy: input.actorId,
            createdAt: nowIso,
          });
        }

        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'child',
          recipientChildId: req.childId,
          title: 'Мөнгөний маргаан шийдвэрлэгдлээ',
          body: reasonText,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'resolve_cash_dispute',
          targetType: 'cash_request',
          targetId: req.id,
          details: {
            childId: req.childId,
            resolutionType: input.resolutionType,
            amountMnt: req.amountMnt,
            note: reasonText,
          },
          createdAt: nowIso,
        });
        return req;
      },
    );
  }

  public async adjustWallet(input: AdjustWalletInput): Promise<WalletTransaction> {
    this.assertParentWriter(input.actorId);
    return this.runIdempotent(
      input.actorId,
      'adjust_wallet',
      input.idempotencyKey,
      input,
      () => {
        const wallet = this.computeWalletSummaryForChild(input.childId);
        const check = validateWalletAdjustment(
          wallet.balance,
          input.amountMnt,
          input.note,
        );
        if (!check.valid) {
          throw new Error(
            check.reason === 'note_required'
              ? 'Залруулгын шалтгаан заавал бичнэ.'
              : check.reason === 'negative_balance_forbidden'
                ? 'Сөрөг үлдэгдэл үүсгэх залруулга хийх боломжгүй.'
                : 'Залруулгын дүн 0 биш бүхэл тоо байна.',
          );
        }
        const nowIso = new Date().toISOString();
        const tx: WalletTransaction = {
          id: createId('tx'),
          familyId: this.db.family.id,
          childId: input.childId,
          type: 'adjustment',
          amountMnt: input.amountMnt,
          dayClosingId: null,
          wishId: null,
          cashRequestId: null,
          note: input.note.trim(),
          idempotencyKey: input.idempotencyKey,
          createdBy: input.actorId,
          createdAt: nowIso,
        };
        this.db.walletTx.push(tx);
        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'child',
          recipientChildId: input.childId,
          title: 'Хэтэвчний залруулга хийгдлээ',
          body: `${input.amountMnt > 0 ? '+' : ''}${input.amountMnt.toLocaleString('en-US')}₮ · ${tx.note}`,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'adjust_wallet',
          targetType: 'wallet_tx',
          targetId: tx.id,
          details: {
            childId: input.childId,
            amountMnt: input.amountMnt,
            note: tx.note,
          },
          createdAt: nowIso,
        });
        return tx;
      },
    );
  }

  public async createWish(input: CreateWishInput): Promise<Wish> {
    assertWriteEntitlement(this.db.subscription);
    const title = input.title.trim();
    if (!title) {
      throw new Error('Хүслийн нэрийг заавал оруулна уу.');
    }
    const maxWishes = this.db.family.maxActiveWishes || MAX_ACTIVE_WISHES;
    const activeCount = this.db.wishes.filter(
      (w) => w.childId === input.childId && isActiveWishStatus(w.status),
    ).length;
    if (activeCount >= maxWishes) {
      throw new Error(
        `Идэвхтэй хүслийн дээд тоо (${maxWishes}) дүүрсэн байна. Эхлээд хуучин хүслээ цэгцлэнэ үү.`,
      );
    }

    let cleanLink: string | null = null;
    if (input.linkUrl && input.linkUrl.trim().length > 0) {
      cleanLink = sanitizeWishLinkUrl(input.linkUrl);
      if (!cleanLink) {
        throw new Error('Холбоос зөвхөн http:// эсвэл https:// хаяг байна.');
      }
    }

    const nowIso = new Date().toISOString();
    const childWishes = this.db.wishes.filter((w) => w.childId === input.childId);
    const hasMain = childWishes.some(
      (w) => w.isMainGoal && isActiveWishStatus(w.status),
    );
    const shouldBeMain = Boolean(input.isMainGoal) || !hasMain;
    if (shouldBeMain) {
      for (const w of this.db.wishes) {
        if (w.childId === input.childId) w.isMainGoal = false;
      }
    }

    const maxPriority = childWishes.reduce(
      (max, w) => Math.max(max, w.priority),
      0,
    );

    const wish: Wish = {
      id: createId('wish'),
      familyId: this.db.family.id,
      childId: input.childId,
      title,
      imageUrl: input.imageUrl ?? null,
      description: input.description.trim(),
      linkUrl: cleanLink,
      priority: maxPriority + 1,
      isMainGoal: shouldBeMain,
      priceMnt: null,
      parentSharePct: 0,
      childShareMnt: null,
      status: 'awaiting_price',
      note: '',
      requestedAt: null,
      purchasedAt: null,
      deliveredAt: null,
      createdAt: nowIso,
    };
    this.db.wishes.unshift(wish);

    const child = this.db.children.find((c) => c.id === input.childId);
    this.db.notifications.unshift({
      id: createId('notif'),
      familyId: this.db.family.id,
      recipientRole: 'parent',
      recipientChildId: null,
      title: 'Үнэ тогтоох шинэ хүсэл',
      body: `${child?.name ?? 'Хүүхэд'} «${wish.title}» хүсэл нэмлээ.`,
      isRead: false,
      createdAt: nowIso,
    });
    this.db.auditLogs.unshift({
      id: createId('audit'),
      familyId: this.db.family.id,
      actorId: input.childId,
      action: 'create_wish',
      targetType: 'wish',
      targetId: wish.id,
      details: { title: wish.title, isMainGoal: wish.isMainGoal },
      createdAt: nowIso,
    });
    this.commit();
    return structuredClone(wish);
  }

  public async setWishPrice(input: SetWishPriceInput): Promise<Wish> {
    this.assertParentWriter(input.actorId);
    return this.runIdempotent(
      input.actorId,
      'set_wish_price',
      input.idempotencyKey,
      input,
      () => {
        const wish = this.db.wishes.find((w) => w.id === input.wishId);
        if (!wish) {
          throw new Error('Хүсэл олдсонгүй.');
        }
        if (
          wish.status === 'purchased' ||
          wish.status === 'delivered' ||
          wish.status === 'deleted'
        ) {
          throw new Error('Энэ төлөвтэй хүслийн үнийг өөрчлөх боломжгүй.');
        }

        const wasRequested = wish.status === 'requested';
        const share = calculateChildWishShare(input.priceMnt, input.parentSharePct);
        const nowIso = new Date().toISOString();

        wish.priceMnt = share.priceMnt;
        wish.parentSharePct = share.parentSharePct;
        wish.childShareMnt = share.childShareMnt;
        wish.status = 'goal';
        wish.requestedAt = null;
        if (input.note !== undefined) wish.note = input.note.trim();

        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'child',
          recipientChildId: wish.childId,
          title: wasRequested
            ? 'Хүслийн үнэ шинэчлэгдэж хүсэлт цуцлагдлаа'
            : 'Хүслийн үнэ тогтоогдлоо',
          body: wasRequested
            ? `«${wish.title}»-ийн үнэ эсвэл хувь өөрчлөгдсөн тул авах хүсэлт цуцлагдаж мөнгө суларлаа. Дахин хүсэлт гаргаарай.`
            : `«${wish.title}»: ${share.priceMnt.toLocaleString('en-US')}₮ (Эцэг эхийн хувь ${share.parentSharePct}%).`,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'set_wish_price',
          targetType: 'wish',
          targetId: wish.id,
          details: {
            priceMnt: share.priceMnt,
            parentSharePct: share.parentSharePct,
            childShareMnt: share.childShareMnt,
            releasedPreviousRequestLock: wasRequested,
          },
          createdAt: nowIso,
        });
        return wish;
      },
    );
  }

  public async requestWish(input: WishActionInput): Promise<Wish> {
    return this.runIdempotent(
      input.actorId,
      'request_wish',
      input.idempotencyKey,
      input,
      () => {
        const wish = this.db.wishes.find((w) => w.id === input.wishId);
        if (!wish || wish.status !== 'goal' || wish.childShareMnt === null) {
          throw new Error('Үнэ тогтоосон «Зорилго» хүсэл дээр л хүсэлт гаргана.');
        }
        const wallet = this.computeWalletSummaryForChild(wish.childId);
        if (wish.childShareMnt > wallet.available) {
          throw new Error('Хүүхдийн ашиглах боломжтой үлдэгдэл хүрэлцэхгүй байна.');
        }
        const nowIso = new Date().toISOString();
        wish.status = 'requested';
        wish.requestedAt = nowIso;

        const child = this.db.children.find((c) => c.id === wish.childId);
        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'parent',
          recipientChildId: null,
          title: 'Хүслээ авах хүсэлт ирлээ',
          body: `${child?.name ?? 'Хүүхэд'} «${wish.title}» хүслээ худалдан авах хүсэлт илгээлээ.`,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'request_wish',
          targetType: 'wish',
          targetId: wish.id,
          details: {
            childShareMnt: wish.childShareMnt,
            parentSharePct: wish.parentSharePct,
          },
          createdAt: nowIso,
        });
        return wish;
      },
    );
  }

  public async cancelWishRequest(input: WishActionInput): Promise<Wish> {
    return this.runIdempotent(
      input.actorId,
      'cancel_wish_request',
      input.idempotencyKey,
      input,
      () => {
        const wish = this.db.wishes.find((w) => w.id === input.wishId);
        if (!wish || wish.status !== 'requested') {
          throw new Error('Хүсэлт гаргасан төлөвтэй хүсэл олдсонгүй.');
        }
        if (input.actorId !== wish.childId) {
          this.assertParentWriter(input.actorId);
        }
        const nowIso = new Date().toISOString();
        wish.status = 'goal';
        wish.requestedAt = null;
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'cancel_wish_request',
          targetType: 'wish',
          targetId: wish.id,
          details: { title: wish.title },
          createdAt: nowIso,
        });
        return wish;
      },
    );
  }

  public async rejectWish(input: RejectWishInput): Promise<Wish> {
    this.assertParentWriter(input.actorId);
    if (!input.note || input.note.trim().length === 0) {
      throw new Error('Хүслээс татгалзах шалтгаан заавал бичнэ.');
    }
    return this.runIdempotent(
      input.actorId,
      'reject_wish',
      input.idempotencyKey,
      input,
      () => {
        const wish = this.db.wishes.find((w) => w.id === input.wishId);
        if (
          !wish ||
          (wish.status !== 'awaiting_price' &&
            wish.status !== 'goal' &&
            wish.status !== 'requested')
        ) {
          throw new Error('Энэ төлөвтэй хүслээс татгалзах боломжгүй.');
        }
        const nowIso = new Date().toISOString();
        wish.status = 'rejected';
        wish.isMainGoal = false;
        wish.requestedAt = null;
        wish.note = input.note.trim();

        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'child',
          recipientChildId: wish.childId,
          title: 'Хүслийн төлөв шинэчлэгдлээ',
          body: `«${wish.title}»: ${wish.note}`,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'reject_wish',
          targetType: 'wish',
          targetId: wish.id,
          details: { title: wish.title, note: wish.note },
          createdAt: nowIso,
        });
        return wish;
      },
    );
  }

  public async purchaseWish(input: WishActionInput): Promise<Wish> {
    this.assertParentWriter(input.actorId);
    return this.runIdempotent(
      input.actorId,
      'purchase_wish',
      input.idempotencyKey,
      input,
      () => {
        const wish = this.db.wishes.find((w) => w.id === input.wishId);
        if (!wish || wish.status !== 'requested' || wish.childShareMnt === null) {
          throw new Error('Зөвхөн хүсэлт гаргасан хүслийг худалдаж авна.');
        }
        const nowIso = new Date().toISOString();

        if (wish.childShareMnt > 0) {
          const wallet = this.computeWalletSummaryForChild(wish.childId);
          if (wallet.balance - wish.childShareMnt < 0) {
            throw new Error('Хэтэвчний үлдэгдэл хүрэлцэхгүй байна.');
          }
          this.db.walletTx.push({
            id: createId('tx'),
            familyId: this.db.family.id,
            childId: wish.childId,
            type: 'wish_purchase',
            amountMnt: -wish.childShareMnt,
            dayClosingId: null,
            wishId: wish.id,
            cashRequestId: null,
            note: `${wish.title} худалдан авалт`,
            idempotencyKey: `wish_purchase_${wish.id}`,
            createdBy: input.actorId,
            createdAt: nowIso,
          });
        }

        wish.status = 'purchased';
        wish.purchasedAt = nowIso;

        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'child',
          recipientChildId: wish.childId,
          title: 'Хүслийг тань худалдаж авлаа!',
          body:
            wish.childShareMnt === 0
              ? `«${wish.title}» (100% эцэг эхийн дэмжлэгтэй) худалдаж авлаа. Гардан авснаа баталгаажуулаарай.`
              : `«${wish.title}» худалдаж авлаа. Хүлээн авснаа баталгаажуулаарай.`,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'purchase_wish',
          targetType: 'wish',
          targetId: wish.id,
          details: {
            childShareMnt: wish.childShareMnt,
            parentSharePct: wish.parentSharePct,
            createdWalletTx: wish.childShareMnt > 0,
          },
          createdAt: nowIso,
        });

        return wish;
      },
    );
  }

  public async confirmWishReceived(childId: string, wishId: string): Promise<Wish> {
    const wish = this.db.wishes.find(
      (w) => w.id === wishId && w.childId === childId,
    );
    if (!wish || wish.status !== 'purchased') {
      throw new Error('Худалдаж авсан хүсэл олдсонгүй.');
    }
    const nowIso = new Date().toISOString();
    wish.status = 'delivered';
    wish.deliveredAt = nowIso;
    wish.isMainGoal = false;

    this.db.auditLogs.unshift({
      id: createId('audit'),
      familyId: this.db.family.id,
      actorId: childId,
      action: 'confirm_wish_received',
      targetType: 'wish',
      targetId: wish.id,
      details: { title: wish.title },
      createdAt: nowIso,
    });
    this.evaluateBadgesAndAvatarUnlocks(childId, nowIso);
    this.commit();
    return structuredClone(wish);
  }

  public async setMainGoalWish(input: SetMainGoalInput): Promise<Wish> {
    if (input.actorId !== input.childId) {
      this.assertParentWriter(input.actorId);
    }
    const target = this.db.wishes.find(
      (w) => w.id === input.wishId && w.childId === input.childId,
    );
    if (!target || !isActiveWishStatus(target.status)) {
      throw new Error('Зөвхөн идэвхтэй хүслийг гол зорилго болгоно.');
    }
    for (const w of this.db.wishes) {
      if (w.childId === input.childId) {
        w.isMainGoal = w.id === target.id;
      }
    }
    this.commit();
    return structuredClone(target);
  }

  public async reorderWishes(input: ReorderWishesInput): Promise<Wish[]> {
    if (input.actorId !== input.childId) {
      this.assertParentWriter(input.actorId);
    }
    const childWishes = this.db.wishes.filter(
      (w) => w.childId === input.childId,
    );
    const orderMap = new Map<string, number>();
    input.orderedWishIds.forEach((id, idx) => {
      orderMap.set(id, idx + 1);
    });
    let fallbackPriority = input.orderedWishIds.length + 1;
    for (const w of childWishes) {
      const assigned = orderMap.get(w.id);
      if (assigned !== undefined) {
        w.priority = assigned;
      } else {
        w.priority = fallbackPriority++;
      }
    }
    this.commit();
    return structuredClone(
      childWishes.sort((a, b) => a.priority - b.priority),
    );
  }

  public async deleteWish(input: DeleteWishInput): Promise<Wish> {
    const wish = this.db.wishes.find((w) => w.id === input.wishId);
    if (!wish) {
      throw new Error('Хүсэл олдсонгүй.');
    }
    const isChildOwner = input.actorId === wish.childId;
    if (!isChildOwner) {
      this.assertParentWriter(input.actorId);
    }
    if (wish.status === 'purchased' || wish.status === 'delivered') {
      throw new Error(
        'Худалдаж авсан эсвэл биелсэн хүслийг устгах боломжгүй.',
      );
    }
    if (isChildOwner && wish.status === 'requested') {
      throw new Error(
        'Эхлээд авах хүсэлтээ цуцалсны дараа устгана уу.',
      );
    }

    const nowIso = new Date().toISOString();
    wish.status = 'deleted';
    wish.isMainGoal = false;
    wish.requestedAt = null;
    if (input.note) {
      wish.note = input.note.trim();
    }

    this.db.auditLogs.unshift({
      id: createId('audit'),
      familyId: this.db.family.id,
      actorId: input.actorId,
      action: 'delete_wish',
      targetType: 'wish',
      targetId: wish.id,
      details: { title: wish.title },
      createdAt: nowIso,
    });
    this.commit();
    return structuredClone(wish);
  }

  public async equipAvatarItem(
    input: EquipAvatarItemInput,
  ): Promise<ChildProfile> {
    const child = this.db.children.find((c) => c.id === input.childId);
    if (!child) {
      throw new Error('Хүүхдийн профайл олдсонгүй.');
    }

    const slotKeyMap = {
      outfit: 'outfitId',
      hat: 'hatId',
      frame: 'frameId',
      background: 'backgroundId',
    } as const;
    const targetKey = slotKeyMap[input.slot];

    if (input.avatarItemId === null) {
      delete child.equippedAvatarItems[targetKey];
      this.commit();
      return structuredClone(child);
    }

    const item = DEFAULT_AVATAR_ITEMS.find(
      (it) => it.id === input.avatarItemId,
    );
    if (!item || item.slot !== input.slot) {
      throw new Error('Аватарын гоёл олдсонгүй эсвэл төрөл таарахгүй байна.');
    }

    const earnedBadgeCodes = new Set(
      this.db.childBadges
        .filter((cb) => cb.childId === child.id)
        .map((cb) => cb.badgeCode),
    );
    const unlockedViaRecord = this.db.childAvatarItems.some(
      (cai) => cai.childId === child.id && cai.avatarItemId === item.id,
    );
    const unlockedViaRules = isAvatarItemUnlocked(
      item,
      child.level,
      earnedBadgeCodes,
    );
    if (!unlockedViaRecord && !unlockedViaRules) {
      throw new Error('Энэ аватарын гоёл хараахан нээгдээгүй байна.');
    }

    if (!unlockedViaRecord && unlockedViaRules) {
      this.db.childAvatarItems.push({
        id: createId('cai'),
        childId: child.id,
        avatarItemId: item.id,
        unlockedAt: new Date().toISOString(),
      });
    }

    child.equippedAvatarItems[targetKey] = item.id;
    this.commit();
    return structuredClone(child);
  }

  public async requestNonCashReward(
    input: RequestNonCashRewardInput,
  ): Promise<NonCashReward> {
    return this.runIdempotent(
      input.childId,
      'request_non_cash_reward',
      input.idempotencyKey,
      input,
      () => {
        const reward = this.db.nonCashRewards.find(
          (r) => r.id === input.rewardId && r.childId === input.childId,
        );
        if (!reward || reward.status !== 'granted') {
          throw new Error(
            'Зөвхөн «Олгосон» төлөвтэй эрхийн урамшууллыг ашиглах хүсэлт гаргана.',
          );
        }
        const nowIso = new Date().toISOString();
        reward.status = 'requested';
        reward.requestedAt = nowIso;

        const child = this.db.children.find((c) => c.id === input.childId);
        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'parent',
          recipientChildId: null,
          title: 'Эрхийн урамшуулал ашиглах хүсэлт',
          body: `${child?.name ?? 'Хүүхэд'} «${reward.title}» эрхээ ашиглах хүсэлт илгээлээ.`,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.childId,
          action: 'request_non_cash_reward',
          targetType: 'non_cash_reward',
          targetId: reward.id,
          details: { title: reward.title },
          createdAt: nowIso,
        });
        return reward;
      },
    );
  }

  public async fulfillNonCashReward(
    input: FulfillNonCashRewardInput,
  ): Promise<NonCashReward> {
    this.assertParentWriter(input.actorId);
    return this.runIdempotent(
      input.actorId,
      'fulfill_non_cash_reward',
      input.idempotencyKey,
      input,
      () => {
        const reward = this.db.nonCashRewards.find(
          (r) => r.id === input.rewardId,
        );
        if (!reward) {
          throw new Error('Эрхийн урамшуулал олдсонгүй.');
        }
        if (reward.status === 'fulfilled') {
          return reward;
        }
        const nowIso = new Date().toISOString();
        reward.status = 'fulfilled';
        reward.isFulfilled = true;
        reward.fulfilledAt = nowIso;
        reward.fulfilledBy = input.actorId;

        this.db.notifications.unshift({
          id: createId('notif'),
          familyId: this.db.family.id,
          recipientRole: 'child',
          recipientChildId: reward.childId,
          title: 'Эрхийн урамшуулал ашиглагдлаа',
          body: `«${reward.title}» урамшуулал ашиглагдлаа гэж бүртгэгдлээ.`,
          isRead: false,
          createdAt: nowIso,
        });
        this.db.auditLogs.unshift({
          id: createId('audit'),
          familyId: this.db.family.id,
          actorId: input.actorId,
          action: 'fulfill_non_cash_reward',
          targetType: 'non_cash_reward',
          targetId: reward.id,
          details: { childId: reward.childId, title: reward.title },
          createdAt: nowIso,
        });
        return reward;
      },
    );
  }

  public async markNotificationRead(notificationId: string): Promise<void> {
    const item = this.db.notifications.find((n) => n.id === notificationId);
    if (item && !item.isRead) {
      item.isRead = true;
      this.commit();
    }
  }

  public async markAllNotificationsRead(
    input: MarkAllNotificationsReadInput,
  ): Promise<void> {
    let changed = false;
    for (const item of this.db.notifications) {
      if (item.isRead) continue;
      if (input.recipientRole === 'parent' && item.recipientRole === 'parent') {
        item.isRead = true;
        changed = true;
      } else if (
        input.recipientRole === 'child' &&
        item.recipientRole === 'child' &&
        (item.recipientChildId === input.childId ||
          item.recipientChildId === null)
      ) {
        item.isRead = true;
        changed = true;
      }
    }
    if (changed) {
      this.commit();
    }
  }

  public async createSubscriptionInvoice(
    input: CreateSubscriptionInvoiceInput,
  ): Promise<SubscriptionInvoice> {
    this.assertOwner(input.actorId);
    const plan = this.db.subscriptionPlans.find(
      (p) => p.id === input.planId && p.isActive,
    );
    if (!plan) {
      throw new Error('Идэвхтэй багц олдсонгүй.');
    }
    if (plan.priceMnt === null || plan.priceMnt < 1) {
      throw new Error(
        'Багцын үнэ хараахан тохируулагдаагүй байна. Системийн удирдлагаас үнэ тохируулсны дараа нэхэмжлэх үүсгэнэ үү.',
      );
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    // Хугацаа дууссан pending нэхэмжлэхүүдийг expired болгох
    for (const inv of this.db.subscriptionInvoices) {
      if (inv.status === 'pending' && Date.parse(inv.expiresAt) <= nowMs) {
        inv.status = 'expired';
      }
    }

    // Нэг гэр бүлд хүлээгдэж буй давхар pending нэхэмжлэх үүсгэхгүй
    const existingPending = this.db.subscriptionInvoices.find(
      (inv) =>
        inv.familyId === this.db.family.id &&
        inv.status === 'pending' &&
        Date.parse(inv.expiresAt) > nowMs,
    );
    if (existingPending) {
      return structuredClone(existingPending);
    }

    const invoiceRef = `QPAY_SBX_${Date.now().toString(36).toUpperCase()}_${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;
    const { qrPayload, checkoutUrl } = buildSandboxQPayPayload({
      invoiceRef,
      amountMnt: plan.priceMnt,
      planName: plan.name,
    });

    const invoice: SubscriptionInvoice = {
      id: createId('inv'),
      familyId: this.db.family.id,
      subscriptionId: this.db.subscription.id,
      planId: plan.id,
      planName: plan.name,
      amountMnt: plan.priceMnt,
      status: 'pending',
      provider: SANDBOX_QPAY_PROVIDER,
      providerInvoiceRef: invoiceRef,
      providerPaymentRef: null,
      checkoutUrl,
      qrPayload,
      issuedAt: nowIso,
      expiresAt: new Date(
        nowMs + INVOICE_EXPIRY_MINUTES * 60 * 1000,
      ).toISOString(),
      paidAt: null,
      refundedAt: null,
    };

    this.db.subscriptionInvoices.unshift(invoice);
    this.db.subscriptionEvents.unshift({
      id: createId('subevt'),
      familyId: this.db.family.id,
      subscriptionId: this.db.subscription.id,
      eventType: 'invoice_created',
      previousStatus: this.db.subscription.status,
      newStatus: this.db.subscription.status,
      actorId: input.actorId,
      reason: 'Туршилтын төлбөрийн нэхэмжлэх үүсгэлээ',
      metadata: {
        invoiceId: invoice.id,
        providerInvoiceRef: invoice.providerInvoiceRef,
        amountMnt: invoice.amountMnt,
        idempotencyKey: input.idempotencyKey,
      },
      createdAt: nowIso,
    });
    this.db.auditLogs.unshift({
      id: createId('audit'),
      familyId: this.db.family.id,
      actorId: input.actorId,
      action: 'create_subscription_invoice',
      targetType: 'subscription_invoice',
      targetId: invoice.id,
      details: { planId: plan.id, amountMnt: plan.priceMnt },
      createdAt: nowIso,
    });

    this.commit();
    return structuredClone(invoice);
  }

  public async processSandboxQPayWebhook(
    input: SandboxQPayWebhookInput,
  ): Promise<SandboxQPayWebhookResult> {
    const nowIso = new Date().toISOString();
    const provider = SANDBOX_QPAY_PROVIDER;

    // 1) Idempotency шалгалт (provider, providerEventId)
    const duplicate = this.db.webhookEvents.find(
      (ev) =>
        ev.provider === provider &&
        ev.providerEventId === input.providerEventId,
    );
    if (duplicate) {
      return {
        status: 'duplicate',
        eventId: duplicate.id,
        errorCode: duplicate.errorCode ?? undefined,
      };
    }

    const canonicalPayload =
      input.rawPayload ??
      JSON.stringify({
        event_id: input.providerEventId,
        invoice_ref: input.providerInvoiceRef,
        payment_ref: input.providerPaymentRef,
        amount_mnt: input.amountMnt,
      });

    const expectedSig = computeDeterministicSandboxSignature(
      canonicalPayload,
      DEMO_SANDBOX_WEBHOOK_KEY,
    );
    const signatureValid = constantTimeEqual(
      input.signature.trim(),
      expectedSig,
    );
    const payloadHash = computeDeterministicSandboxSignature(
      canonicalPayload,
      'payload_hash',
    );

    const webhookEvent = {
      id: createId('wh'),
      provider,
      providerEventId: input.providerEventId,
      signatureValid,
      payloadHash,
      processingStatus: (signatureValid ? 'received' : 'failed') as
        | 'received'
        | 'processed'
        | 'ignored'
        | 'failed',
      errorCode: signatureValid ? null : 'INVALID_SIGNATURE',
      receivedAt: nowIso,
      processedAt: signatureValid ? null : nowIso,
    };
    this.db.webhookEvents.unshift(webhookEvent);

    // 2) Буруу гарын үсэг бол шууд татгалзана
    if (!signatureValid) {
      this.commit();
      return {
        status: 'rejected',
        errorCode: 'INVALID_SIGNATURE',
        eventId: webhookEvent.id,
      };
    }

    const invoice = this.db.subscriptionInvoices.find(
      (inv) => inv.providerInvoiceRef === input.providerInvoiceRef,
    );
    if (!invoice) {
      webhookEvent.processingStatus = 'failed';
      webhookEvent.errorCode = 'INVOICE_NOT_FOUND';
      webhookEvent.processedAt = nowIso;
      this.commit();
      return {
        status: 'rejected',
        errorCode: 'INVOICE_NOT_FOUND',
        eventId: webhookEvent.id,
      };
    }

    if (invoice.status === 'paid') {
      webhookEvent.processingStatus = 'ignored';
      webhookEvent.errorCode = 'ALREADY_PAID';
      webhookEvent.processedAt = nowIso;
      this.commit();
      return {
        status: 'already_paid',
        eventId: webhookEvent.id,
        invoiceId: invoice.id,
      };
    }

    // 3) Дүнгийн тохирол шалгах
    if (input.amountMnt !== invoice.amountMnt) {
      webhookEvent.processingStatus = 'failed';
      webhookEvent.errorCode = 'AMOUNT_MISMATCH';
      webhookEvent.processedAt = nowIso;
      this.db.subscriptionEvents.unshift({
        id: createId('subevt'),
        familyId: this.db.family.id,
        subscriptionId: this.db.subscription.id,
        eventType: 'payment_amount_mismatch',
        previousStatus: this.db.subscription.status,
        newStatus: this.db.subscription.status,
        actorId: null,
        reason: 'Төлбөрийн дүн нэхэмжлэхтэй таараагүй тул хаагдлаа',
        metadata: {
          expected: invoice.amountMnt,
          received: input.amountMnt,
          eventId: webhookEvent.id,
        },
        createdAt: nowIso,
      });
      this.commit();
      return {
        status: 'rejected',
        errorCode: 'AMOUNT_MISMATCH',
        eventId: webhookEvent.id,
        invoiceId: invoice.id,
      };
    }

    // 4) Төлбөр баталгаажуулах + захиалга 1 сар сунгах
    invoice.status = 'paid';
    invoice.providerPaymentRef = input.providerPaymentRef;
    invoice.paidAt = nowIso;

    this.db.subscriptionPayments.unshift({
      id: createId('pay'),
      invoiceId: invoice.id,
      familyId: this.db.family.id,
      provider,
      providerPaymentRef: input.providerPaymentRef,
      amountMnt: input.amountMnt,
      status: 'verified',
      verifiedAt: nowIso,
      rawEventId: webhookEvent.id,
    });

    const prevStatus = this.db.subscription.status;
    const anchorIso =
      this.db.subscription.currentPeriodEnd &&
      Date.parse(this.db.subscription.currentPeriodEnd) > Date.now()
        ? this.db.subscription.currentPeriodEnd
        : nowIso;
    const newPeriodEnd = addMonthsIso(anchorIso, 1);

    this.db.subscription.status = 'active';
    this.db.subscription.currentPeriodStart =
      this.db.subscription.currentPeriodStart ?? nowIso;
    this.db.subscription.currentPeriodEnd = newPeriodEnd;
    this.db.subscription.cancelAtPeriodEnd = false;
    this.db.subscription.cancelledAt = null;
    this.db.subscription.provider = provider;

    this.db.subscriptionEvents.unshift({
      id: createId('subevt'),
      familyId: this.db.family.id,
      subscriptionId: this.db.subscription.id,
      eventType: 'payment_verified',
      previousStatus: prevStatus,
      newStatus: 'active',
      actorId: null,
      reason: 'Туршилтын төлбөр баталгаажиж захиалга 1 сараар сунгагдлаа',
      metadata: {
        invoiceId: invoice.id,
        amountMnt: input.amountMnt,
        newPeriodEnd,
      },
      createdAt: nowIso,
    });

    this.db.notifications.unshift({
      id: createId('notif'),
      familyId: this.db.family.id,
      recipientRole: 'parent',
      recipientChildId: null,
      title: 'Захиалга идэвхэжлээ',
      body: 'Гэр бүлийн сарын багцын төлбөр баталгаажиж бүх боломж нээгдлээ.',
      isRead: false,
      createdAt: nowIso,
    });

    webhookEvent.processingStatus = 'processed';
    webhookEvent.processedAt = nowIso;
    this.commit();
    return {
      status: 'processed',
      eventId: webhookEvent.id,
      invoiceId: invoice.id,
    };
  }

  public async cancelSubscriptionAtPeriodEnd(
    input: CancelSubscriptionInput,
  ): Promise<FamilySubscription> {
    this.assertOwner(input.actorId);
    const nowIso = new Date().toISOString();
    const prevStatus = this.db.subscription.status;
    this.db.subscription.cancelAtPeriodEnd = true;
    this.db.subscription.cancelledAt = nowIso;

    this.db.subscriptionEvents.unshift({
      id: createId('subevt'),
      familyId: this.db.family.id,
      subscriptionId: this.db.subscription.id,
      eventType: 'cancel_scheduled',
      previousStatus: prevStatus,
      newStatus: this.db.subscription.status,
      actorId: input.actorId,
      reason:
        input.reason?.trim() || 'Эзэмшигч дараагийн сарын сунгалтаа зогсоолоо',
      metadata: { cancelAtPeriodEnd: true },
      createdAt: nowIso,
    });
    this.db.auditLogs.unshift({
      id: createId('audit'),
      familyId: this.db.family.id,
      actorId: input.actorId,
      action: 'cancel_subscription',
      targetType: 'family_subscription',
      targetId: this.db.subscription.id,
      details: { reason: input.reason ?? '' },
      createdAt: nowIso,
    });
    this.commit();
    return structuredClone(this.db.subscription);
  }

  public async adminUpdateSubscriptionPlan(
    input: AdminUpdatePlanInput,
  ): Promise<SubscriptionPlan> {
    if (!input.isAppAdmin) {
      throw new Error('Зөвхөн апп админ багцын үнэ болон хязгаарыг өөрчилнө.');
    }
    if (
      input.priceMnt !== null &&
      (!Number.isInteger(input.priceMnt) || input.priceMnt < 1)
    ) {
      throw new Error('Багцын үнэ 1₮-өөс их бүхэл тоо байх ёстой.');
    }
    const plan = this.db.subscriptionPlans.find((p) => p.id === input.planId);
    if (!plan) {
      throw new Error('Багц олдсонгүй.');
    }
    const nowIso = new Date().toISOString();
    const prevPrice = plan.priceMnt;
    plan.name = input.name.trim() || plan.name;
    plan.priceMnt = input.priceMnt;
    plan.maxChildren = Math.max(1, Math.round(input.maxChildren));
    plan.maxGuardians = Math.max(1, Math.round(input.maxGuardians));
    plan.isActive = input.isActive;

    this.db.auditLogs.unshift({
      id: createId('audit'),
      familyId: this.db.family.id,
      actorId: input.actorId,
      action: 'admin_update_plan',
      targetType: 'subscription_plan',
      targetId: plan.id,
      details: {
        previousPriceMnt: prevPrice,
        newPriceMnt: plan.priceMnt,
        maxChildren: plan.maxChildren,
        maxGuardians: plan.maxGuardians,
      },
      createdAt: nowIso,
    });
    this.commit();
    return structuredClone(plan);
  }

  public async adminManageFamilySubscription(
    input: AdminManageSubscriptionInput,
  ): Promise<FamilySubscription> {
    if (!input.isAppAdmin) {
      throw new Error('Зөвхөн апп админ гэр бүлийн эрхийг гараар удирдах эрхтэй.');
    }
    const cleanReason = input.reason.trim();
    if (!cleanReason) {
      throw new Error('Админы үйлдэлд шалтгаан заавал бичнэ үү.');
    }

    const nowIso = new Date().toISOString();
    const prevStatus = this.db.subscription.status;
    const anchorIso =
      this.db.subscription.currentPeriodEnd &&
      Date.parse(this.db.subscription.currentPeriodEnd) > Date.now()
        ? this.db.subscription.currentPeriodEnd
        : nowIso;

    switch (input.action) {
      case 'grant_days': {
        const days = Math.max(1, Math.round(input.days ?? 30));
        this.db.subscription.status = 'active';
        this.db.subscription.currentPeriodStart =
          this.db.subscription.currentPeriodStart ?? nowIso;
        this.db.subscription.currentPeriodEnd = addDaysIso(anchorIso, days);
        this.db.subscription.cancelAtPeriodEnd = false;
        this.db.subscription.cancelledAt = null;
        break;
      }
      case 'extend_month': {
        this.db.subscription.status = 'active';
        this.db.subscription.currentPeriodStart =
          this.db.subscription.currentPeriodStart ?? nowIso;
        this.db.subscription.currentPeriodEnd = addMonthsIso(anchorIso, 1);
        this.db.subscription.cancelAtPeriodEnd = false;
        this.db.subscription.cancelledAt = null;
        break;
      }
      case 'activate': {
        this.db.subscription.status = 'active';
        this.db.subscription.currentPeriodStart =
          this.db.subscription.currentPeriodStart ?? nowIso;
        if (
          !this.db.subscription.currentPeriodEnd ||
          Date.parse(this.db.subscription.currentPeriodEnd) <= Date.now()
        ) {
          this.db.subscription.currentPeriodEnd = addMonthsIso(nowIso, 1);
        }
        this.db.subscription.cancelAtPeriodEnd = false;
        this.db.subscription.cancelledAt = null;
        break;
      }
      case 'suspend': {
        this.db.subscription.status = 'suspended';
        break;
      }
      case 'cancel': {
        this.db.subscription.status = 'cancelled';
        this.db.subscription.cancelAtPeriodEnd = true;
        this.db.subscription.cancelledAt = nowIso;
        break;
      }
    }

    this.db.subscriptionEvents.unshift({
      id: createId('subevt'),
      familyId: this.db.family.id,
      subscriptionId: this.db.subscription.id,
      eventType: `admin_${input.action}`,
      previousStatus: prevStatus,
      newStatus: this.db.subscription.status,
      actorId: input.actorId,
      reason: cleanReason,
      metadata: { days: input.days ?? null, action: input.action },
      createdAt: nowIso,
    });
    this.db.auditLogs.unshift({
      id: createId('audit'),
      familyId: this.db.family.id,
      actorId: input.actorId,
      action: `admin_${input.action}`,
      targetType: 'family_subscription',
      targetId: this.db.subscription.id,
      details: {
        previousStatus: prevStatus,
        newStatus: this.db.subscription.status,
        reason: cleanReason,
      },
      createdAt: nowIso,
    });
    this.commit();
    return structuredClone(this.db.subscription);
  }

  public async setDemoSubscriptionStatus(
    status: SubscriptionStatus,
  ): Promise<DataSnapshot> {
    const nowIso = new Date().toISOString();
    const prevStatus = this.db.subscription.status;
    this.db.subscription.status = status;

    if (status === 'trialing') {
      this.db.subscription.trialStartedAt = nowIso;
      this.db.subscription.trialEndsAt = addDaysIso(nowIso, TRIAL_DURATION_DAYS);
      this.db.subscription.currentPeriodEnd = null;
      this.db.subscription.cancelAtPeriodEnd = false;
    } else if (status === 'active') {
      this.db.subscription.currentPeriodStart = nowIso;
      this.db.subscription.currentPeriodEnd = addMonthsIso(nowIso, 1);
      this.db.subscription.cancelAtPeriodEnd = false;
    } else if (status === 'past_due') {
      this.db.subscription.currentPeriodStart = addDaysIso(nowIso, -31);
      this.db.subscription.currentPeriodEnd = addDaysIso(nowIso, -1);
    } else if (status === 'expired') {
      this.db.subscription.trialEndsAt = addDaysIso(nowIso, -2);
      this.db.subscription.currentPeriodEnd = addDaysIso(nowIso, -5);
    } else if (status === 'cancelled') {
      this.db.subscription.currentPeriodEnd = addDaysIso(nowIso, -1);
      this.db.subscription.cancelAtPeriodEnd = true;
      this.db.subscription.cancelledAt = nowIso;
    } else if (status === 'pending_payment') {
      this.db.subscription.trialEndsAt = addDaysIso(nowIso, -1);
      this.db.subscription.currentPeriodEnd = null;
    }

    this.db.subscriptionEvents.unshift({
      id: createId('subevt'),
      familyId: this.db.family.id,
      subscriptionId: this.db.subscription.id,
      eventType: 'demo_status_switch',
      previousStatus: prevStatus,
      newStatus: status,
      actorId: 'demo_simulator',
      reason: 'Туршилтын горимд захиалгын төлөв өөрчиллөө',
      metadata: { status },
      createdAt: nowIso,
    });
    this.commit();
    return toSnapshot(this.db);
  }

  public async registerDemoTrialClaim(
    ownerUserId: string,
    familyId: string,
    familyName: string,
  ): Promise<SubscriptionTrialClaim> {
    const nowIso = new Date().toISOString();
    const { riskFlag, riskReason } = detectRepeatTrialRisk(
      ownerUserId,
      this.db.trialClaims,
      familyId,
    );
    const claim: SubscriptionTrialClaim = {
      id: createId('trial'),
      familyId,
      familyName,
      ownerUserId,
      trialStartedAt: nowIso,
      trialEndsAt: addDaysIso(nowIso, TRIAL_DURATION_DAYS),
      riskFlag,
      riskReason,
    };
    this.db.trialClaims.unshift(claim);
    this.commit();
    return structuredClone(claim);
  }
}
