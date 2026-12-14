import type { EvaluationRating, WalletSummary } from '@/src/domain';
import type {
  AdminSubscriptionAction,
  AuditLogEntry,
  AvatarItem,
  BadgeDefinition,
  CashPurposeOption,
  CashRequest,
  ChildAvatarItem,
  ChildBadge,
  ChildProfile,
  DayClosing,
  Family,
  FamilyMember,
  FamilySubscription,
  LevelDefinition,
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
  TaskCategory,
  TaskLibraryTemplate,
  TaskRecurrence,
  TaskSubmission,
  WalletTransaction,
  Wish,
} from '@/src/types/domain';

export interface DataCatalog {
  taskLibrary: readonly TaskLibraryTemplate[];
  cashPurposes: readonly CashPurposeOption[];
  nonCashRewards: readonly NonCashRewardOption[];
  badges: readonly BadgeDefinition[];
  levels: readonly LevelDefinition[];
  avatarItems: readonly AvatarItem[];
  subscriptionPlans: readonly SubscriptionPlan[];
}

/**
 * Клиент талд аюулгүй буцаах төлөв (PIN hash болон нууц өгөгдөл орохгүй).
 */
export interface DataSnapshot {
  isDemo: boolean;
  generatedAt: string;
  family: Family;
  members: FamilyMember[];
  children: ChildProfile[];
  tasks: Task[];
  taskAssignments: TaskAssignment[];
  submissions: TaskSubmission[];
  nonCashRewards: NonCashReward[];
  dayClosings: DayClosing[];
  cashRequests: CashRequest[];
  wishes: Wish[];
  walletTx: WalletTransaction[];
  starTransactions: StarTransaction[];
  pointRateHistory: PointRateHistoryEntry[];
  childBadges: ChildBadge[];
  childAvatarItems: ChildAvatarItem[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
  subscription: FamilySubscription;
  subscriptionPlans: SubscriptionPlan[];
  subscriptionInvoices: SubscriptionInvoice[];
  subscriptionPayments: SubscriptionPayment[];
  subscriptionEvents: SubscriptionEvent[];
  webhookEvents: PaymentWebhookEvent[];
  trialClaims: SubscriptionTrialClaim[];
}

export interface SetPointRateInput {
  actorId: string;
  newRateMnt: number;
  note: string;
  idempotencyKey: string;
}

export interface CreateTaskInput {
  actorId: string;
  title: string;
  description: string;
  icon: string;
  category: TaskCategory;
  recurrence: TaskRecurrence;
  selectedWeekdays?: number[];
  scheduledDate?: string | null;
  maxPerDay?: number;
  requiresPhoto: boolean;
  points?: number;
  assignedChildIds: string[];
}

export interface UpdateTaskInput {
  actorId: string;
  taskId: string;
  title: string;
  description: string;
  icon: string;
  category: TaskCategory;
  recurrence: TaskRecurrence;
  selectedWeekdays?: number[];
  scheduledDate?: string | null;
  maxPerDay?: number;
  requiresPhoto: boolean;
  points?: number;
  isActive: boolean;
  assignedChildIds: string[];
}

export interface SubmitTaskInput {
  childId: string;
  taskId: string;
  taskDate: string;
  photoUrls: string[];
  previousSubmissionId?: string | null;
  idempotencyKey: string;
}

export interface ReviewSubmissionInput {
  actorId: string;
  submissionId: string;
  rating: EvaluationRating;
  bonusMnt?: number;
  feedback?: string;
  sticker?: string | null;
  nonCashReward?: {
    rewardTypeCode: string;
    title: string;
    description: string;
  } | null;
  idempotencyKey: string;
}

export interface CorrectReviewInput {
  actorId: string;
  submissionId: string;
  rating: EvaluationRating;
  bonusMnt?: number;
  feedback?: string;
  sticker?: string | null;
  reason: string;
  idempotencyKey: string;
}

export interface CloseDayInput {
  actorId: string;
  childId: string;
  day: string;
  allowToday?: boolean;
  idempotencyKey: string;
}

export interface TogglePausedDayInput {
  actorId: string;
  day: string;
  isPaused: boolean;
  reason: string;
  idempotencyKey: string;
}

export interface RequestCashInput {
  childId: string;
  amountMnt: number;
  purposeCode: string;
  reason: string;
  idempotencyKey: string;
}

export interface ApproveOrDeclineCashInput {
  actorId: string;
  cashRequestId: string;
  note?: string;
  idempotencyKey: string;
}

export interface MarkCashPaidInput {
  actorId: string;
  cashRequestId: string;
  payoutChannel?: 'cash' | 'bank';
  idempotencyKey: string;
}

export interface PayCashNowInput {
  actorId: string;
  childId: string;
  amountMnt: number;
  purposeCode: string;
  reason: string;
  payoutChannel?: 'cash' | 'bank';
  idempotencyKey: string;
}

export interface CancelCashRequestInput {
  actorId: string;
  cashRequestId: string;
  note?: string;
  idempotencyKey: string;
}

export interface ResolveCashDisputeInput {
  actorId: string;
  cashRequestId: string;
  resolutionType: 'confirmed_paid' | 'refund_adjustment';
  note: string;
  idempotencyKey: string;
}

export interface AdjustWalletInput {
  actorId: string;
  childId: string;
  amountMnt: number;
  note: string;
  idempotencyKey: string;
}

export interface CreateWishInput {
  childId: string;
  title: string;
  description: string;
  imageUrl?: string | null;
  linkUrl?: string | null;
  isMainGoal?: boolean;
}

export interface SetWishPriceInput {
  actorId: string;
  wishId: string;
  priceMnt: number;
  parentSharePct: number;
  note?: string;
  idempotencyKey: string;
}

export interface WishActionInput {
  actorId: string;
  wishId: string;
  idempotencyKey: string;
}

export interface RejectWishInput {
  actorId: string;
  wishId: string;
  note: string;
  idempotencyKey: string;
}

export interface SetMainGoalInput {
  actorId: string;
  childId: string;
  wishId: string;
}

export interface ReorderWishesInput {
  actorId: string;
  childId: string;
  orderedWishIds: string[];
}

export interface DeleteWishInput {
  actorId: string;
  wishId: string;
  note?: string;
}

export interface EquipAvatarItemInput {
  childId: string;
  slot: 'outfit' | 'hat' | 'frame' | 'background';
  avatarItemId: string | null;
}

export interface RequestNonCashRewardInput {
  childId: string;
  rewardId: string;
  idempotencyKey: string;
}

export interface FulfillNonCashRewardInput {
  actorId: string;
  rewardId: string;
  idempotencyKey: string;
}

export interface UpdateFamilySettingsInput {
  actorId: string;
  recordMultiplier: 1 | 2;
  cashRequestWeekday: number;
  maxActiveWishes: number;
  photoRetentionDays: number;
  cashPurposes: CashPurposeOption[];
  nonCashRewardOptions: NonCashRewardOption[];
  idempotencyKey: string;
}

export interface AddFamilyMemberInput {
  actorId: string;
  displayName: string;
  email: string;
  relationshipLabel: string;
  role: 'guardian' | 'viewer';
  pin: string;
  idempotencyKey: string;
}

export interface UpdateFamilyMemberRoleInput {
  actorId: string;
  memberId: string;
  role: 'guardian' | 'viewer';
  idempotencyKey: string;
}

export interface RemoveFamilyMemberInput {
  actorId: string;
  memberId: string;
  idempotencyKey: string;
}

export interface MarkAllNotificationsReadInput {
  recipientRole: 'parent' | 'child';
  childId?: string;
}

export interface PinVerificationResult {
  success: boolean;
  lockedUntil: string | null;
  remainingAttempts: number;
  reason?: string;
}

/**
 * §12. Өгөгдлийн давхаргын нэгдсэн интерфэйс.
 * MockDataAdapter болон дараагийн SupabaseDataAdapter хоёулаа энэ интерфэйсийг хэрэгжүүлнэ.
 */
export interface CreateSubscriptionInvoiceInput {
  actorId: string;
  planId: string;
  idempotencyKey: string;
}

export interface SandboxQPayWebhookInput {
  providerEventId: string;
  providerInvoiceRef: string;
  providerPaymentRef: string;
  amountMnt: number;
  signature: string;
  rawPayload?: string;
}

export interface SandboxQPayWebhookResult {
  status: 'processed' | 'duplicate' | 'rejected' | 'already_paid';
  errorCode?: string;
  eventId: string;
  invoiceId?: string;
}

export interface CancelSubscriptionInput {
  actorId: string;
  reason?: string;
}

export interface AdminUpdatePlanInput {
  actorId: string;
  isAppAdmin: boolean;
  planId: string;
  name: string;
  priceMnt: number | null;
  maxChildren: number;
  maxGuardians: number;
  isActive: boolean;
}

export interface AdminManageSubscriptionInput {
  actorId: string;
  isAppAdmin: boolean;
  familyId?: string;
  action: AdminSubscriptionAction;
  days?: number;
  reason: string;
}

export interface IDataAdapter {
  readonly mode: 'demo' | 'supabase';
  getCatalog(): DataCatalog;
  getSnapshot(): Promise<DataSnapshot>;
  subscribe(listener: () => void): () => void;
  resetDemoData(): Promise<DataSnapshot>;

  getChildWalletSummary(childId: string): Promise<WalletSummary>;
  verifyChildPin(childId: string, pin: string): Promise<PinVerificationResult>;
  verifyParentPin(userId: string, pin: string): Promise<PinVerificationResult>;
  setChildPin(actorId: string, childId: string, newPin: string): Promise<void>;

  setFamilyPointRate(input: SetPointRateInput): Promise<PointRateHistoryEntry>;
  updateFamilySettings(input: UpdateFamilySettingsInput): Promise<Family>;
  addFamilyMember(input: AddFamilyMemberInput): Promise<FamilyMember>;
  updateFamilyMemberRole(
    input: UpdateFamilyMemberRoleInput,
  ): Promise<FamilyMember>;
  removeFamilyMember(input: RemoveFamilyMemberInput): Promise<void>;

  createTask(input: CreateTaskInput): Promise<Task>;
  updateTask(input: UpdateTaskInput): Promise<Task>;
  deactivateTask(actorId: string, taskId: string): Promise<void>;
  submitTask(input: SubmitTaskInput): Promise<TaskSubmission>;
  reviewSubmission(input: ReviewSubmissionInput): Promise<TaskSubmission>;
  correctReview(input: CorrectReviewInput): Promise<TaskSubmission>;
  closeDay(input: CloseDayInput): Promise<DayClosing>;
  togglePausedDay(input: TogglePausedDayInput): Promise<string[]>;

  requestCash(input: RequestCashInput): Promise<CashRequest>;
  approveCashRequest(input: ApproveOrDeclineCashInput): Promise<CashRequest>;
  declineCashRequest(input: ApproveOrDeclineCashInput): Promise<CashRequest>;
  cancelCashRequest(input: CancelCashRequestInput): Promise<CashRequest>;
  markCashPaid(input: MarkCashPaidInput): Promise<CashRequest>;
  payCashNow(input: PayCashNowInput): Promise<CashRequest>;
  confirmCashReceived(childId: string, cashRequestId: string): Promise<CashRequest>;
  disputeCash(childId: string, cashRequestId: string, note: string): Promise<CashRequest>;
  resolveCashDispute(input: ResolveCashDisputeInput): Promise<CashRequest>;
  adjustWallet(input: AdjustWalletInput): Promise<WalletTransaction>;
  setDemoSaturdayMode(enabled: boolean): Promise<DataSnapshot>;

  createWish(input: CreateWishInput): Promise<Wish>;
  setWishPrice(input: SetWishPriceInput): Promise<Wish>;
  requestWish(input: WishActionInput): Promise<Wish>;
  cancelWishRequest(input: WishActionInput): Promise<Wish>;
  rejectWish(input: RejectWishInput): Promise<Wish>;
  purchaseWish(input: WishActionInput): Promise<Wish>;
  confirmWishReceived(childId: string, wishId: string): Promise<Wish>;
  setMainGoalWish(input: SetMainGoalInput): Promise<Wish>;
  reorderWishes(input: ReorderWishesInput): Promise<Wish[]>;
  deleteWish(input: DeleteWishInput): Promise<Wish>;

  equipAvatarItem(input: EquipAvatarItemInput): Promise<ChildProfile>;
  requestNonCashReward(input: RequestNonCashRewardInput): Promise<NonCashReward>;
  fulfillNonCashReward(input: FulfillNonCashRewardInput): Promise<NonCashReward>;

  markNotificationRead(notificationId: string): Promise<void>;
  markAllNotificationsRead(input: MarkAllNotificationsReadInput): Promise<void>;

  createSubscriptionInvoice(
    input: CreateSubscriptionInvoiceInput,
  ): Promise<SubscriptionInvoice>;
  processSandboxQPayWebhook(
    input: SandboxQPayWebhookInput,
  ): Promise<SandboxQPayWebhookResult>;
  cancelSubscriptionAtPeriodEnd(
    input: CancelSubscriptionInput,
  ): Promise<FamilySubscription>;
  adminUpdateSubscriptionPlan(
    input: AdminUpdatePlanInput,
  ): Promise<SubscriptionPlan>;
  adminManageFamilySubscription(
    input: AdminManageSubscriptionInput,
  ): Promise<FamilySubscription>;
  setDemoSubscriptionStatus(status: SubscriptionStatus): Promise<DataSnapshot>;
  registerDemoTrialClaim(
    ownerUserId: string,
    familyId: string,
    familyName: string,
  ): Promise<SubscriptionTrialClaim>;
}
