import type {
  CashRequestStatus,
  EvaluationRating,
  WalletTxType,
  WishStatus,
} from '@/src/domain';

export type FamilyMemberRole = 'owner' | 'guardian' | 'viewer';

export type TaskCategory =
  | 'chore'
  | 'study'
  | 'self_care'
  | 'help'
  | 'other';

export type TaskRecurrence =
  | 'daily'
  | 'weekdays'
  | 'weekends'
  | 'selected_days'
  | 'once';

export type SubmissionStatus =
  | 'pending'
  | 'approved'
  | 'redo'
  | 'rejected'
  | 'unsent';

export type SubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'expired'
  | 'cancelled'
  | 'suspended'
  | 'pending_payment';

export interface Family {
  id: string;
  name: string;
  ownerUserId: string;
  pointValueMnt: number;
  recordMultiplier: 1 | 2;
  maxActiveWishes: number;
  photoRetentionDays: number;
  pausedDays: string[];
  cashRequestWeekday: number; // ISO 1 (Даваа) .. 7 (Ням), анхдагч 6 (Бямба)
  cashPurposes: CashPurposeOption[];
  nonCashRewardOptions: NonCashRewardOption[];
  demoSimulateSaturday?: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FamilyMember {
  id: string;
  familyId: string;
  userId: string;
  displayName: string;
  email: string;
  relationshipLabel: string;
  role: FamilyMemberRole;
  status: 'active' | 'invited';
  createdAt: string;
}

export interface ChildProfile {
  id: string;
  familyId: string;
  name: string;
  birthYear: number;
  avatarEmoji: string;
  accentColor: string;
  themeStyle: string;
  totalStars: number;
  level: number;
  bestDailyMnt: number;
  lastClosedDate: string | null;
  activeFrom: string;
  activeUntil: string | null;
  pinLockedUntil: string | null;
  pinFailCount: number;
  equippedAvatarItems: {
    outfitId?: string;
    hatId?: string;
    frameId?: string;
    backgroundId?: string;
  };
  createdAt: string;
}

export interface Task {
  id: string;
  familyId: string;
  title: string;
  description: string;
  icon: string;
  category: TaskCategory;
  recurrence: TaskRecurrence;
  selectedWeekdays: number[]; // ISO 1 (Даваа) .. 7 (Ням)
  scheduledDate: string | null;
  maxPerDay: number;
  requiresPhoto: boolean;
  points?: number; // 1–100 оноо (тогтмол мөнгөн үнэ биш)
  isActive: boolean;
  createdAt: string;
}

export interface TaskAssignment {
  id: string;
  taskId: string;
  childId: string;
  assignedDate: string;
  endDate: string | null;
}

export interface TaskSubmission {
  id: string;
  familyId: string;
  childId: string;
  taskId: string;
  taskTitleSnapshot: string;
  taskDate: string; // YYYY-MM-DD (Asia/Ulaanbaatar)
  photoUrls: string[];
  status: SubmissionStatus;
  previousSubmissionId: string | null;
  rating: EvaluationRating | null;
  awardedPoints: number;
  pointValueMntSnapshot: number | null;
  awardedMnt: number;
  bonusMnt: number;
  stars: number;
  feedback: string;
  sticker: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export type NonCashRewardStatus = 'granted' | 'requested' | 'fulfilled';

export interface NonCashReward {
  id: string;
  familyId: string;
  childId: string;
  submissionId: string | null;
  rewardTypeCode: string;
  title: string;
  description: string;
  grantedBy: string;
  grantedAt: string;
  status: NonCashRewardStatus;
  requestedAt: string | null;
  fulfilledAt: string | null;
  fulfilledBy: string | null;
  isFulfilled: boolean;
}

export interface DayClosing {
  id: string;
  familyId: string;
  childId: string;
  day: string; // YYYY-MM-DD
  baseMnt: number;
  previousBestMnt: number;
  newBestMnt: number;
  isRecord: boolean;
  multiplier: 1 | 2;
  amountMnt: number;
  closedBy: string; // userId or 'cron'
  closedAt: string;
}

export interface CashRequest {
  id: string;
  familyId: string;
  childId: string;
  amountMnt: number;
  purposeCode: string;
  reason: string;
  status: CashRequestStatus;
  method: 'cash_in_hand' | 'instant_handover';
  payoutChannel?: 'cash' | 'bank' | null;
  requestedAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  paidBy: string | null;
  paidAt: string | null;
  confirmedAt: string | null;
  autoConfirmed: boolean;
  resolutionType: 'confirmed_paid' | 'refund_adjustment' | null;
  note: string;
}

export interface Wish {
  id: string;
  familyId: string;
  childId: string;
  title: string;
  imageUrl: string | null;
  description: string;
  linkUrl: string | null;
  priority: number;
  isMainGoal: boolean;
  priceMnt: number | null;
  parentSharePct: number;
  childShareMnt: number | null;
  status: WishStatus;
  note: string;
  requestedAt: string | null;
  purchasedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

export interface WalletTransaction {
  id: string;
  familyId: string;
  childId: string;
  type: WalletTxType;
  amountMnt: number;
  dayClosingId: string | null;
  wishId: string | null;
  cashRequestId: string | null;
  note: string;
  idempotencyKey: string;
  createdBy: string;
  createdAt: string;
}

export interface StarTransaction {
  id: string;
  familyId: string;
  childId: string;
  deltaStars: number;
  submissionId: string | null;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface PointRateHistoryEntry {
  id: string;
  familyId: string;
  previousRateMnt: number;
  newRateMnt: number;
  changedBy: string;
  changedAt: string;
  effectiveFromDate: string;
  note: string;
}

export interface BadgeDefinition {
  id: string;
  code: string;
  title: string;
  description: string;
  icon: string;
}

export interface ChildBadge {
  id: string;
  childId: string;
  badgeCode: string;
  awardedAt: string;
}

export interface AvatarItem {
  id: string;
  slot: 'outfit' | 'hat' | 'frame' | 'background';
  title: string;
  preview: string;
  unlockLevel: number;
  requiredBadgeCode?: string;
}

export interface ChildAvatarItem {
  id: string;
  childId: string;
  avatarItemId: string;
  unlockedAt: string;
}

export interface NotificationItem {
  id: string;
  familyId: string;
  recipientRole: 'parent' | 'child';
  recipientChildId: string | null;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  familyId: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  priceMnt: number | null; // Админ тохируулна
  currency: 'MNT';
  billingInterval: 'month';
  maxChildren: number;
  maxGuardians: number;
  features: string[];
  isActive: boolean;
}

export interface FamilySubscription {
  id: string;
  familyId: string;
  planId: string;
  status: SubscriptionStatus;
  trialStartedAt: string;
  trialEndsAt: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
  provider: string;
}

export type SubscriptionInvoiceStatus =
  | 'pending'
  | 'paid'
  | 'failed'
  | 'expired'
  | 'refunded'
  | 'partially_refunded';

export interface SubscriptionInvoice {
  id: string;
  familyId: string;
  subscriptionId: string;
  planId: string;
  planName: string;
  amountMnt: number;
  status: SubscriptionInvoiceStatus;
  provider: string;
  providerInvoiceRef: string;
  providerPaymentRef: string | null;
  checkoutUrl: string | null;
  qrPayload: string | null;
  issuedAt: string;
  expiresAt: string;
  paidAt: string | null;
  refundedAt: string | null;
}

export interface SubscriptionPayment {
  id: string;
  invoiceId: string;
  familyId: string;
  provider: string;
  providerPaymentRef: string;
  amountMnt: number;
  status: 'verified' | 'refunded' | 'failed';
  verifiedAt: string;
  rawEventId: string | null;
}

export interface SubscriptionEvent {
  id: string;
  familyId: string;
  subscriptionId: string;
  eventType: string;
  previousStatus: SubscriptionStatus | null;
  newStatus: SubscriptionStatus;
  actorId: string | null;
  reason: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface PaymentWebhookEvent {
  id: string;
  provider: string;
  providerEventId: string;
  signatureValid: boolean;
  payloadHash: string;
  processingStatus: 'received' | 'processed' | 'ignored' | 'failed';
  errorCode: string | null;
  receivedAt: string;
  processedAt: string | null;
}

export interface SubscriptionTrialClaim {
  id: string;
  familyId: string;
  familyName: string;
  ownerUserId: string;
  trialStartedAt: string;
  trialEndsAt: string;
  riskFlag: boolean;
  riskReason: string | null;
}

export interface SubscriptionEntitlement {
  effectiveStatus: SubscriptionStatus;
  isReadOnly: boolean;
  isPastDueGrace: boolean;
  canWriteTasks: boolean;
  canReviewAndClose: boolean;
  canCreateWishesAndCashRequests: boolean;
  canManageMembers: boolean;
  canConfirmExistingPayouts: boolean;
  daysRemaining: number;
  graceDaysRemaining: number;
  statusLabel: string;
  readOnlyReason: string | null;
}

export type AdminSubscriptionAction =
  | 'grant_days'
  | 'extend_month'
  | 'activate'
  | 'suspend'
  | 'cancel';

export interface TaskLibraryTemplate {
  code: string;
  title: string;
  description: string;
  icon: string;
  category: TaskCategory;
  suggestedRecurrence: TaskRecurrence;
  requiresPhoto: boolean;
  minAge: number;
}

export interface CashPurposeOption {
  code: string;
  label: string;
  icon: string;
}

export interface NonCashRewardOption {
  code: string;
  label: string;
  description: string;
  icon: string;
}

export interface LevelDefinition {
  level: number;
  title: string;
  minStars: number;
}

export interface DemoDatabaseState {
  isDemo: boolean;
  generatedAt: string;
  family: Family;
  members: FamilyMember[];
  children: ChildProfile[];
  /** Серверийн талын PIN hash дуурайлга; клиент төрөлд ил текстээр буцаахгүй */
  pinHashesByChildId: Record<string, string>;
  parentPinHashesByUserId: Record<string, string>;
  parentPinLockState: Record<string, { failCount: number; lockedUntil: string | null }>;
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
  idempotencyStore: Record<string, { requestHash: string; result: unknown }>;
}
