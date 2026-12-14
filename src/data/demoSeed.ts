import {
  addDaysToDateKey,
  calculateChildWishShare,
  calculateDailyClosing,
  calculateLevelFromStars,
  DEFAULT_POINT_RATE_MNT,
  getDateKeyUB,
  MAX_ACTIVE_WISHES,
} from '@/src/domain';
import {
  DEFAULT_CASH_PURPOSES,
  DEFAULT_NON_CASH_REWARDS,
  DEFAULT_SUBSCRIPTION_PLANS,
} from '@/src/data/seedCatalog';
import type {
  AuditLogEntry,
  CashRequest,
  ChildAvatarItem,
  ChildBadge,
  ChildProfile,
  DayClosing,
  DemoDatabaseState,
  Family,
  FamilyMember,
  FamilySubscription,
  NonCashReward,
  NotificationItem,
  PointRateHistoryEntry,
  StarTransaction,
  Task,
  TaskAssignment,
  TaskSubmission,
  WalletTransaction,
  Wish,
} from '@/src/types/domain';

export function hashPinDemo(pin: string): string {
  // Mock adapter дотор энгийн тогтвортой hash (production дээр сервер талд Argon2id ашиглана)
  let h = 2166136261;
  const input = `gh-demo-salt:${pin}`;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `demo_pin_hash_${(h >>> 0).toString(16)}`;
}

/**
 * §15. Тусгаарлагдсан туршилтын гэр бүл үүсгэгч:
 * - 1 эзэн (Ээж), 1 туслагч (Эмээ)
 * - 2 хүүхэд (Тэмүүлэн, Анужин) — тусдаа хэтэвч, од, рекордтой
 * - 10 хоногийн хаалтын түүх (0₮ өдөр ба ×2 рекорд эвдсэн өдөртэй)
 * - Батлагдсан, хянагдаж буй, дахин хийх илгээлтүүд
 * - Мөнгө авах хүсэлтийн бүх гол төлөвүүд + 1 залруулга
 * - 3 хүсэл (үнэ хүлээж буй, хуримтлалтай, худалдан авах боломжтой)
 */
export function createDemoDatabase(now: Date = new Date()): DemoDatabaseState {
  const nowIso = now.toISOString();
  const todayUB = getDateKeyUB(now);
  const yesterdayUB = addDaysToDateKey(todayUB, -1);
  const startDateUB = addDaysToDateKey(todayUB, -12);
  const trialEndIso = new Date(
    now.getTime() + 7 * 24 * 60 * 60 * 1000,
  ).toISOString();

  const familyId = 'demo_family_1';
  const ownerId = 'demo_user_owner';
  const guardianId = 'demo_user_grandma';
  const child1Id = 'demo_child_temuulen';
  const child2Id = 'demo_child_anujin';

  const family: Family = {
    id: familyId,
    name: 'Тэмүүлэнгийн гэр бүл',
    ownerUserId: ownerId,
    pointValueMnt: DEFAULT_POINT_RATE_MNT,
    recordMultiplier: 2,
    maxActiveWishes: MAX_ACTIVE_WISHES,
    photoRetentionDays: 30,
    pausedDays: [],
    cashRequestWeekday: 6,
    cashPurposes: DEFAULT_CASH_PURPOSES.map((p) => ({ ...p })),
    nonCashRewardOptions: DEFAULT_NON_CASH_REWARDS.map((r) => ({ ...r })),
    demoSimulateSaturday: false,
    isDemo: true,
    createdAt: `${startDateUB}T02:00:00Z`,
    updatedAt: nowIso,
  };

  const members: FamilyMember[] = [
    {
      id: 'demo_member_owner',
      familyId,
      userId: ownerId,
      displayName: 'Сарантуяа (Ээж)',
      email: 'saraa.demo@geriynbaatar.mn',
      relationshipLabel: 'Ээж · Гэр бүлийн эзэн',
      role: 'owner',
      status: 'active',
      createdAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_member_grandma',
      familyId,
      userId: guardianId,
      displayName: 'Дулмаа (Эмээ)',
      email: 'emee.demo@geriynbaatar.mn',
      relationshipLabel: 'Эмээ · Туслагч',
      role: 'guardian',
      status: 'active',
      createdAt: `${startDateUB}T03:00:00Z`,
    },
  ];

  // 10 хоногийн хаалтын түүх (өмнөх 10 өдөр: -10 .. -1)
  const child1DailyBases = [1000, 1000, 0, 1500, 1000, 1500, 500, 2000, 1500, 1000];
  const child2DailyBases = [500, 1000, 500, 0, 1000, 1500, 1000, 500, 1000, 500];

  const dayClosings: DayClosing[] = [];
  const walletTx: WalletTransaction[] = [];

  const buildClosingsForChild = (
    childId: string,
    bases: number[],
    prefix: string,
  ): { bestDailyMnt: number } => {
    let best = 0;
    bases.forEach((baseMnt, index) => {
      const dayOffset = -(bases.length - index);
      const dayKey = addDaysToDateKey(todayUB, dayOffset);
      const res = calculateDailyClosing({
        baseMnt,
        previousBestMnt: best,
        allowedMultiplier: 2,
      });
      best = res.newBestMnt;
      const closingId = `${prefix}_closing_${index + 1}`;
      dayClosings.push({
        id: closingId,
        familyId,
        childId,
        day: dayKey,
        baseMnt: res.baseMnt,
        previousBestMnt: res.previousBestMnt,
        newBestMnt: res.newBestMnt,
        isRecord: res.isRecord,
        multiplier: res.multiplier,
        amountMnt: res.amountMnt,
        closedBy: 'cron',
        closedAt: `${addDaysToDateKey(dayKey, 1)}T22:00:00Z`, // Asia/Ulaanbaatar 06:00
      });

      if (res.shouldCreateWalletTx) {
        walletTx.push({
          id: `${prefix}_tx_day_${index + 1}`,
          familyId,
          childId,
          type: 'day_earning',
          amountMnt: res.amountMnt,
          dayClosingId: closingId,
          wishId: null,
          cashRequestId: null,
          note: res.isRecord
            ? `${dayKey} өдрийн орлого (Шинэ рекорд ×${res.multiplier})`
            : `${dayKey} өдрийн орлого`,
          idempotencyKey: `seed_day_earning_${closingId}`,
          createdBy: 'cron',
          createdAt: `${addDaysToDateKey(dayKey, 1)}T22:00:00Z`,
        });
      }
    });
    return { bestDailyMnt: best };
  };

  const c1Stats = buildClosingsForChild(child1Id, child1DailyBases, 'c1');
  const c2Stats = buildClosingsForChild(child2Id, child2DailyBases, 'c2');

  // Одны гүйлгээнүүд
  const starTransactions: StarTransaction[] = [
    {
      id: 'demo_star_c1_1',
      familyId,
      childId: child1Id,
      deltaStars: 33,
      submissionId: null,
      reason: 'Өмнөх 10 хоногийн батлагдсан даалгавруудын од',
      createdBy: ownerId,
      createdAt: `${yesterdayUB}T12:00:00Z`,
    },
    {
      id: 'demo_star_c1_2',
      familyId,
      childId: child1Id,
      deltaStars: 3,
      submissionId: 'demo_sub_c1_approved_today',
      reason: 'Ор засах · Маш сайн үнэлгээ',
      createdBy: ownerId,
      createdAt: nowIso,
    },
    {
      id: 'demo_star_c2_1',
      familyId,
      childId: child2Id,
      deltaStars: 12,
      submissionId: null,
      reason: 'Өмнөх 10 хоногийн батлагдсан даалгавруудын од',
      createdBy: guardianId,
      createdAt: `${yesterdayUB}T12:00:00Z`,
    },
    {
      id: 'demo_star_c2_2',
      familyId,
      childId: child2Id,
      deltaStars: 2,
      submissionId: 'demo_sub_c2_approved_today',
      reason: 'Шүдээ угаах · Сайн үнэлгээ',
      createdBy: guardianId,
      createdAt: nowIso,
    },
  ];

  const c1Stars = starTransactions
    .filter((s) => s.childId === child1Id)
    .reduce((sum, s) => sum + s.deltaStars, 0);
  const c2Stars = starTransactions
    .filter((s) => s.childId === child2Id)
    .reduce((sum, s) => sum + s.deltaStars, 0);

  const children: ChildProfile[] = [
    {
      id: child1Id,
      familyId,
      name: 'Тэмүүлэн',
      birthYear: 2017,
      avatarEmoji: '🦁',
      accentColor: '#d97706',
      themeStyle: 'explorer',
      totalStars: c1Stars,
      level: calculateLevelFromStars(c1Stars),
      bestDailyMnt: c1Stats.bestDailyMnt,
      lastClosedDate: yesterdayUB,
      activeFrom: startDateUB,
      activeUntil: null,
      pinLockedUntil: null,
      pinFailCount: 0,
      equippedAvatarItems: {
        outfitId: 'avatar_outfit_starter',
        hatId: 'avatar_hat_star',
        frameId: 'avatar_frame_gold',
        backgroundId: 'avatar_bg_sunrise',
      },
      createdAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: child2Id,
      familyId,
      name: 'Анужин',
      birthYear: 2019,
      avatarEmoji: '🐰',
      accentColor: '#0d9488',
      themeStyle: 'meadow',
      totalStars: c2Stars,
      level: calculateLevelFromStars(c2Stars),
      bestDailyMnt: c2Stats.bestDailyMnt,
      lastClosedDate: yesterdayUB,
      activeFrom: startDateUB,
      activeUntil: null,
      pinLockedUntil: null,
      pinFailCount: 0,
      equippedAvatarItems: {
        outfitId: 'avatar_outfit_starter',
        frameId: 'avatar_frame_teal',
        backgroundId: 'avatar_bg_steppe',
      },
      createdAt: `${startDateUB}T02:00:00Z`,
    },
  ];

  // ПИН код зөвхөн hash хэлбэрээр тусдаа хадгалагдана (Тэмүүлэн: 2580, Анужин: 4682)
  const pinHashesByChildId: Record<string, string> = {
    [child1Id]: hashPinDemo('2580'),
    [child2Id]: hashPinDemo('4682'),
  };

  // Даалгаврууд (мөнгөн үнэ агуулахгүй)
  const tasks: Task[] = [
    {
      id: 'demo_task_1',
      familyId,
      title: 'Ор засах',
      description: 'Өглөө боссоны дараа ор дэрээ нямбай хураах',
      icon: 'bed',
      category: 'chore',
      recurrence: 'daily',
      selectedWeekdays: [],
      scheduledDate: null,
      maxPerDay: 1,
      requiresPhoto: true,
      isActive: true,
      createdAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_task_2',
      familyId,
      title: 'Шүдээ угаах',
      description: 'Өглөө ба орой шүдээ тогтмол угаах',
      icon: 'sparkles',
      category: 'self_care',
      recurrence: 'daily',
      selectedWeekdays: [],
      scheduledDate: null,
      maxPerDay: 2,
      requiresPhoto: false,
      isActive: true,
      createdAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_task_3',
      familyId,
      title: 'Гэрийн даалгавраа хийх',
      description: 'Хичээлийн даалгавраа дуусгаад ширээгээ цэгцлэх',
      icon: 'book_open',
      category: 'study',
      recurrence: 'weekdays',
      selectedWeekdays: [],
      scheduledDate: null,
      maxPerDay: 1,
      requiresPhoto: true,
      isActive: true,
      createdAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_task_4',
      familyId,
      title: '20 минут ном унших',
      description: 'Дуртай номоо 20 минут анхааралтай унших',
      icon: 'book',
      category: 'study',
      recurrence: 'daily',
      selectedWeekdays: [],
      scheduledDate: null,
      maxPerDay: 1,
      requiresPhoto: false,
      isActive: true,
      createdAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_task_5',
      familyId,
      title: 'Хогоо гаргах',
      description: 'Гал тогооны хогийн уутыг гаргаж хаях',
      icon: 'trash',
      category: 'chore',
      recurrence: 'selected_days',
      selectedWeekdays: [1, 3, 5],
      scheduledDate: null,
      maxPerDay: 1,
      requiresPhoto: false,
      isActive: true,
      createdAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_task_6',
      familyId,
      title: 'Аяга таваг хураах',
      description: 'Хоолны дараа аяга тавгаа угаалтуур руу хураах',
      icon: 'plates',
      category: 'help',
      recurrence: 'daily',
      selectedWeekdays: [],
      scheduledDate: null,
      maxPerDay: 1,
      requiresPhoto: true,
      isActive: true,
      createdAt: `${startDateUB}T02:00:00Z`,
    },
  ];

  const taskAssignments: TaskAssignment[] = [
    { id: 'demo_assign_1', taskId: 'demo_task_1', childId: child1Id, assignedDate: startDateUB, endDate: null },
    { id: 'demo_assign_2', taskId: 'demo_task_2', childId: child1Id, assignedDate: startDateUB, endDate: null },
    { id: 'demo_assign_3', taskId: 'demo_task_3', childId: child1Id, assignedDate: startDateUB, endDate: null },
    { id: 'demo_assign_4', taskId: 'demo_task_5', childId: child1Id, assignedDate: startDateUB, endDate: null },
    { id: 'demo_assign_5', taskId: 'demo_task_6', childId: child1Id, assignedDate: startDateUB, endDate: null },
    { id: 'demo_assign_6', taskId: 'demo_task_1', childId: child2Id, assignedDate: startDateUB, endDate: null },
    { id: 'demo_assign_7', taskId: 'demo_task_2', childId: child2Id, assignedDate: startDateUB, endDate: null },
    { id: 'demo_assign_8', taskId: 'demo_task_4', childId: child2Id, assignedDate: startDateUB, endDate: null },
  ];

  // Илгээлтүүд: батлагдсан, хянагдаж буй, дахин хийх
  const submissions: TaskSubmission[] = [
    {
      id: 'demo_sub_c1_approved_today',
      familyId,
      childId: child1Id,
      taskId: 'demo_task_1',
      taskTitleSnapshot: 'Ор засах',
      taskDate: todayUB,
      photoUrls: [],
      status: 'approved',
      previousSubmissionId: null,
      rating: 'excellent',
      awardedPoints: 3,
      pointValueMntSnapshot: 500,
      awardedMnt: 1500,
      bonusMnt: 0,
      stars: 3,
      feedback: 'Маш цэвэрхэн хураасан байна!',
      sticker: '🌟',
      reviewedBy: ownerId,
      reviewedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 'demo_sub_c1_pending_today',
      familyId,
      childId: child1Id,
      taskId: 'demo_task_3',
      taskTitleSnapshot: 'Гэрийн даалгавраа хийх',
      taskDate: todayUB,
      photoUrls: [],
      status: 'pending',
      previousSubmissionId: null,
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
      createdAt: nowIso,
    },
    {
      id: 'demo_sub_c1_redo_yesterday',
      familyId,
      childId: child1Id,
      taskId: 'demo_task_6',
      taskTitleSnapshot: 'Аяга таваг хураах',
      taskDate: yesterdayUB,
      photoUrls: [],
      status: 'redo',
      previousSubmissionId: null,
      rating: 'redo',
      awardedPoints: 0,
      pointValueMntSnapshot: 500,
      awardedMnt: 0,
      bonusMnt: 0,
      stars: 0,
      feedback: 'Халбага, сэрээгээ угаалтуурт хамт хийгээд дахин зураг аваарай.',
      sticker: null,
      reviewedBy: guardianId,
      reviewedAt: `${yesterdayUB}T13:00:00Z`,
      createdAt: `${yesterdayUB}T12:30:00Z`,
    },
    {
      id: 'demo_sub_c2_approved_today',
      familyId,
      childId: child2Id,
      taskId: 'demo_task_2',
      taskTitleSnapshot: 'Шүдээ угаах',
      taskDate: todayUB,
      photoUrls: [],
      status: 'approved',
      previousSubmissionId: null,
      rating: 'good',
      awardedPoints: 2,
      pointValueMntSnapshot: 500,
      awardedMnt: 1000,
      bonusMnt: 0,
      stars: 2,
      feedback: 'Сайн байна, охин минь!',
      sticker: '🐰',
      reviewedBy: guardianId,
      reviewedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 'demo_sub_c2_pending_today',
      familyId,
      childId: child2Id,
      taskId: 'demo_task_4',
      taskTitleSnapshot: '20 минут ном унших',
      taskDate: todayUB,
      photoUrls: [],
      status: 'pending',
      previousSubmissionId: null,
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
      createdAt: nowIso,
    },
  ];

  // Мөнгөн бус урамшуулал (олгосон, ашиглах хүсэлт, ашигласан)
  const nonCashRewards: NonCashReward[] = [
    {
      id: 'demo_ncr_1',
      familyId,
      childId: child1Id,
      submissionId: 'demo_sub_c1_approved_today',
      rewardTypeCode: 'screen_time',
      title: 'Утас/тоглоомын нэмэлт цаг',
      description: 'Орой 20 минут нэмэлт тоглох эрх',
      grantedBy: ownerId,
      grantedAt: nowIso,
      status: 'granted',
      requestedAt: null,
      fulfilledAt: null,
      fulfilledBy: null,
      isFulfilled: false,
    },
    {
      id: 'demo_ncr_2',
      familyId,
      childId: child1Id,
      submissionId: null,
      rewardTypeCode: 'cinema',
      title: 'Кино үзэх',
      description: 'Бямба гарагт гэр бүлээрээ хүүхэлдэйн кино үзэх эрх',
      grantedBy: ownerId,
      grantedAt: `${addDaysToDateKey(todayUB, -2)}T11:00:00Z`,
      status: 'requested',
      requestedAt: `${yesterdayUB}T14:00:00Z`,
      fulfilledAt: null,
      fulfilledBy: null,
      isFulfilled: false,
    },
    {
      id: 'demo_ncr_3',
      familyId,
      childId: child2Id,
      submissionId: 'demo_sub_c2_approved_today',
      rewardTypeCode: 'dining_out',
      title: 'Гадуур хооллох',
      description: 'Дуртай зайрмагтай гадуур хооллосон эрх',
      grantedBy: guardianId,
      grantedAt: `${addDaysToDateKey(todayUB, -4)}T12:00:00Z`,
      status: 'fulfilled',
      requestedAt: `${addDaysToDateKey(todayUB, -3)}T10:00:00Z`,
      fulfilledAt: `${addDaysToDateKey(todayUB, -2)}T18:00:00Z`,
      fulfilledBy: ownerId,
      isFulfilled: true,
    },
  ];

  // Мөнгө авах хүсэлтийн 5 төлөв: received, approved, disputed, paid, pending
  const cashRequests: CashRequest[] = [
    {
      id: 'demo_cash_req_received',
      familyId,
      childId: child1Id,
      amountMnt: 2000,
      purposeCode: 'pocket_money',
      reason: 'Амралтын өдрийн халаасны мөнгө',
      status: 'received',
      method: 'cash_in_hand',
      payoutChannel: 'cash',
      requestedAt: `${addDaysToDateKey(todayUB, -6)}T05:00:00Z`,
      approvedBy: ownerId,
      approvedAt: `${addDaysToDateKey(todayUB, -6)}T06:00:00Z`,
      paidBy: ownerId,
      paidAt: `${addDaysToDateKey(todayUB, -6)}T07:00:00Z`,
      confirmedAt: `${addDaysToDateKey(todayUB, -5)}T08:00:00Z`,
      autoConfirmed: false,
      resolutionType: null,
      note: 'Гарт нь бэлнээр өгсөн',
    },
    {
      id: 'demo_cash_req_disputed',
      familyId,
      childId: child1Id,
      amountMnt: 1000,
      purposeCode: 'snacks_treat',
      reason: 'Зайрмаг авах',
      status: 'disputed',
      method: 'cash_in_hand',
      payoutChannel: 'cash',
      requestedAt: `${addDaysToDateKey(todayUB, -3)}T05:00:00Z`,
      approvedBy: guardianId,
      approvedAt: `${addDaysToDateKey(todayUB, -3)}T06:00:00Z`,
      paidBy: guardianId,
      paidAt: `${addDaysToDateKey(todayUB, -2)}T07:00:00Z`,
      confirmedAt: null,
      autoConfirmed: false,
      resolutionType: null,
      note: 'Хүүхэд мөнгөө аваагүй гэж мэдэгдсэн, шалгаж байна',
    },
    {
      id: 'demo_cash_req_approved',
      familyId,
      childId: child1Id,
      amountMnt: 1500,
      purposeCode: 'school_supplies',
      reason: 'Дэвтэр, харандаа авах',
      status: 'approved',
      method: 'cash_in_hand',
      payoutChannel: null,
      requestedAt: `${yesterdayUB}T08:00:00Z`,
      approvedBy: ownerId,
      approvedAt: `${yesterdayUB}T09:00:00Z`,
      paidBy: null,
      paidAt: null,
      confirmedAt: null,
      autoConfirmed: false,
      resolutionType: null,
      note: 'Орой өгөхөөр зөвшөөрсөн (түгжигдсэн дүн)',
    },
    {
      id: 'demo_cash_req_paid',
      familyId,
      childId: child2Id,
      amountMnt: 1500,
      purposeCode: 'gift',
      reason: 'Найзын төрсөн өдрийн бэлэгт нэмэрлэх',
      status: 'paid',
      method: 'cash_in_hand',
      payoutChannel: 'bank',
      requestedAt: `${addDaysToDateKey(todayUB, -8)}T04:00:00Z`,
      approvedBy: ownerId,
      approvedAt: `${addDaysToDateKey(todayUB, -8)}T05:00:00Z`,
      paidBy: ownerId,
      paidAt: `${yesterdayUB}T10:00:00Z`,
      confirmedAt: null,
      autoConfirmed: false,
      resolutionType: null,
      note: 'Хүүхдийн баталгаажуулалт хүлээж байна',
    },
    {
      id: 'demo_cash_req_pending',
      familyId,
      childId: child2Id,
      amountMnt: 1000,
      purposeCode: 'savings_box',
      reason: 'Гахайн хуримтлалдаа хийх',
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
    },
  ];

  // Хүслүүд: 1) хуримтлалтай гол зорилго, 2) худалдан авах боломжтой, 3) үнэ хүлээж буй, + 1 хуучин худалдаж авсан
  const bikeShare = calculateChildWishShare(40000, 50); // 20,000₮
  const ballShare = calculateChildWishShare(8000, 25); // 6,000₮
  const puzzleShare = calculateChildWishShare(4000, 50); // 2,000₮

  const wishes: Wish[] = [
    {
      id: 'demo_wish_bike',
      familyId,
      childId: child1Id,
      title: 'Хүүхдийн унадаг дугуй',
      imageUrl: null,
      description: 'Зун гадаа унах 20 инчийн дугуй',
      linkUrl: null,
      priority: 1,
      isMainGoal: true,
      priceMnt: 40000,
      parentSharePct: 50,
      childShareMnt: bikeShare.childShareMnt,
      status: 'goal',
      note: 'Ээж үнийн 50%-ийг дэмжинэ',
      requestedAt: null,
      purchasedAt: null,
      deliveredAt: null,
      createdAt: `${startDateUB}T04:00:00Z`,
    },
    {
      id: 'demo_wish_ball',
      familyId,
      childId: child1Id,
      title: 'Хөлбөмбөгийн бөмбөг',
      imageUrl: null,
      description: 'Найзуудтайгаа тоглох бөмбөг (худалдан авах боломжтой)',
      linkUrl: null,
      priority: 2,
      isMainGoal: false,
      priceMnt: 8000,
      parentSharePct: 25,
      childShareMnt: ballShare.childShareMnt,
      status: 'goal',
      note: 'Ашиглах боломжтой үлдэгдэл хүрэлцээтэй байна',
      requestedAt: null,
      purchasedAt: null,
      deliveredAt: null,
      createdAt: `${addDaysToDateKey(todayUB, -4)}T04:00:00Z`,
    },
    {
      id: 'demo_wish_past_puzzle',
      familyId,
      childId: child1Id,
      title: 'Эвлүүлдэг тоглоом',
      imageUrl: null,
      description: '100 хэсэгтэй сансрын эвлүүлдэг тоглоом',
      linkUrl: null,
      priority: 3,
      isMainGoal: false,
      priceMnt: 4000,
      parentSharePct: 50,
      childShareMnt: puzzleShare.childShareMnt,
      status: 'delivered',
      note: 'Өмнө нь хуримтлалаараа авсан',
      requestedAt: `${addDaysToDateKey(todayUB, -8)}T05:00:00Z`,
      purchasedAt: `${addDaysToDateKey(todayUB, -7)}T06:00:00Z`,
      deliveredAt: `${addDaysToDateKey(todayUB, -7)}T10:00:00Z`,
      createdAt: `${startDateUB}T05:00:00Z`,
    },
    {
      id: 'demo_wish_pencils',
      familyId,
      childId: child2Id,
      title: 'Өнгийн харандааны иж бүрдэл',
      imageUrl: null,
      description: '36 өнгийн усан будгийн харандаа',
      linkUrl: null,
      priority: 1,
      isMainGoal: true,
      priceMnt: null,
      parentSharePct: 0,
      childShareMnt: null,
      status: 'awaiting_price',
      note: '',
      requestedAt: null,
      purchasedAt: null,
      deliveredAt: null,
      createdAt: `${yesterdayUB}T04:00:00Z`,
    },
  ];

  // Хэтэвчний бусад гүйлгээ (cash_out, wish_purchase, adjustment)
  walletTx.push(
    {
      id: 'demo_tx_cashout_c1_1',
      familyId,
      childId: child1Id,
      type: 'cash_out',
      amountMnt: -2000,
      dayClosingId: null,
      wishId: null,
      cashRequestId: 'demo_cash_req_received',
      note: 'Халаасны мөнгө бэлнээр олгосон',
      idempotencyKey: 'seed_cashout_received',
      createdBy: ownerId,
      createdAt: `${addDaysToDateKey(todayUB, -6)}T07:00:00Z`,
    },
    {
      id: 'demo_tx_cashout_c1_2',
      familyId,
      childId: child1Id,
      type: 'cash_out',
      amountMnt: -1000,
      dayClosingId: null,
      wishId: null,
      cashRequestId: 'demo_cash_req_disputed',
      note: 'Зайрмаг авах мөнгө (маргаантай)',
      idempotencyKey: 'seed_cashout_disputed',
      createdBy: guardianId,
      createdAt: `${addDaysToDateKey(todayUB, -2)}T07:00:00Z`,
    },
    {
      id: 'demo_tx_wish_c1_1',
      familyId,
      childId: child1Id,
      type: 'wish_purchase',
      amountMnt: -2000,
      dayClosingId: null,
      wishId: 'demo_wish_past_puzzle',
      cashRequestId: null,
      note: 'Эвлүүлдэг тоглоом худалдан авалт (50% хүүхдийн хувь)',
      idempotencyKey: 'seed_wish_puzzle',
      createdBy: ownerId,
      createdAt: `${addDaysToDateKey(todayUB, -7)}T06:00:00Z`,
    },
    {
      id: 'demo_tx_adj_c1_1',
      familyId,
      childId: child1Id,
      type: 'adjustment',
      amountMnt: 500,
      dayClosingId: null,
      wishId: null,
      cashRequestId: null,
      note: 'Өмнөх өдрийн тооцооны зөрүү залруулга',
      idempotencyKey: 'seed_adjustment_c1',
      createdBy: ownerId,
      createdAt: `${addDaysToDateKey(todayUB, -3)}T11:00:00Z`,
    },
    {
      id: 'demo_tx_cashout_c2_1',
      familyId,
      childId: child2Id,
      type: 'cash_out',
      amountMnt: -1500,
      dayClosingId: null,
      wishId: null,
      cashRequestId: 'demo_cash_req_paid',
      note: 'Бэлгийн мөнгө өгсөн (баталгаажуулалт хүлээж байна)',
      idempotencyKey: 'seed_cashout_c2_paid',
      createdBy: ownerId,
      createdAt: `${yesterdayUB}T10:00:00Z`,
    },
  );

  const pointRateHistory: PointRateHistoryEntry[] = [
    {
      id: 'demo_rate_1',
      familyId,
      previousRateMnt: 500,
      newRateMnt: 500,
      changedBy: ownerId,
      changedAt: `${startDateUB}T02:00:00Z`,
      effectiveFromDate: startDateUB,
      note: 'Гэр бүлийн анхны 1 онооны ханш',
    },
  ];

  const childBadges: ChildBadge[] = [
    {
      id: 'demo_cb_1',
      childId: child1Id,
      badgeCode: 'first_task',
      awardedAt: `${startDateUB}T10:00:00Z`,
    },
    {
      id: 'demo_cb_2',
      childId: child1Id,
      badgeCode: 'seven_days_active',
      awardedAt: `${addDaysToDateKey(todayUB, -3)}T10:00:00Z`,
    },
    {
      id: 'demo_cb_3',
      childId: child1Id,
      badgeCode: 'ten_tasks',
      awardedAt: `${yesterdayUB}T10:00:00Z`,
    },
    {
      id: 'demo_cb_4',
      childId: child1Id,
      badgeCode: 'first_record',
      awardedAt: `${addDaysToDateKey(todayUB, -7)}T22:00:00Z`,
    },
    {
      id: 'demo_cb_7',
      childId: child1Id,
      badgeCode: 'ten_stars',
      awardedAt: `${yesterdayUB}T12:00:00Z`,
    },
    {
      id: 'demo_cb_8',
      childId: child1Id,
      badgeCode: 'first_wish',
      awardedAt: `${addDaysToDateKey(todayUB, -7)}T10:00:00Z`,
    },
    {
      id: 'demo_cb_5',
      childId: child2Id,
      badgeCode: 'first_task',
      awardedAt: `${startDateUB}T11:00:00Z`,
    },
    {
      id: 'demo_cb_6',
      childId: child2Id,
      badgeCode: 'first_record',
      awardedAt: `${addDaysToDateKey(todayUB, -9)}T22:00:00Z`,
    },
    {
      id: 'demo_cb_9',
      childId: child2Id,
      badgeCode: 'ten_stars',
      awardedAt: `${yesterdayUB}T12:00:00Z`,
    },
  ];

  const childAvatarItems: ChildAvatarItem[] = [
    {
      id: 'demo_cai_1',
      childId: child1Id,
      avatarItemId: 'avatar_outfit_starter',
      unlockedAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_cai_1b',
      childId: child1Id,
      avatarItemId: 'avatar_outfit_scout',
      unlockedAt: `${addDaysToDateKey(todayUB, -5)}T10:00:00Z`,
    },
    {
      id: 'demo_cai_2',
      childId: child1Id,
      avatarItemId: 'avatar_hat_star',
      unlockedAt: `${addDaysToDateKey(todayUB, -6)}T10:00:00Z`,
    },
    {
      id: 'demo_cai_2b',
      childId: child1Id,
      avatarItemId: 'avatar_frame_teal',
      unlockedAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_cai_3',
      childId: child1Id,
      avatarItemId: 'avatar_frame_gold',
      unlockedAt: `${yesterdayUB}T10:00:00Z`,
    },
    {
      id: 'demo_cai_4a',
      childId: child1Id,
      avatarItemId: 'avatar_bg_steppe',
      unlockedAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_cai_4',
      childId: child1Id,
      avatarItemId: 'avatar_bg_sunrise',
      unlockedAt: `${startDateUB}T10:00:00Z`,
    },
    {
      id: 'demo_cai_5',
      childId: child2Id,
      avatarItemId: 'avatar_outfit_starter',
      unlockedAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_cai_5b',
      childId: child2Id,
      avatarItemId: 'avatar_outfit_scout',
      unlockedAt: `${yesterdayUB}T10:00:00Z`,
    },
    {
      id: 'demo_cai_5c',
      childId: child2Id,
      avatarItemId: 'avatar_hat_star',
      unlockedAt: `${yesterdayUB}T10:00:00Z`,
    },
    {
      id: 'demo_cai_5d',
      childId: child2Id,
      avatarItemId: 'avatar_frame_teal',
      unlockedAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_cai_6a',
      childId: child2Id,
      avatarItemId: 'avatar_bg_steppe',
      unlockedAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_cai_6',
      childId: child2Id,
      avatarItemId: 'avatar_bg_sunrise',
      unlockedAt: `${startDateUB}T11:00:00Z`,
    },
  ];

  const notifications: NotificationItem[] = [
    {
      id: 'demo_notif_1',
      familyId,
      recipientRole: 'parent',
      recipientChildId: null,
      title: 'Шинэ илгээлт ирлээ',
      body: 'Тэмүүлэн «Гэрийн даалгавраа хийх» даалгавраа шалгуулахаар илгээлээ.',
      isRead: false,
      createdAt: nowIso,
    },
    {
      id: 'demo_notif_3',
      familyId,
      recipientRole: 'parent',
      recipientChildId: null,
      title: 'Мөнгө авах шинэ хүсэлт',
      body: 'Анужин 1,500₮-ийн «Амттан / зайрмаг» зориулалттай хүсэлт илгээлээ.',
      isRead: false,
      createdAt: `${yesterdayUB}T09:30:00Z`,
    },
    {
      id: 'demo_notif_4',
      familyId,
      recipientRole: 'parent',
      recipientChildId: null,
      title: 'Хүслийн үнэ тогтоох хүсэлт',
      body: 'Тэмүүлэн «Лего угсардаг машин» хүсэл нэмсэн тул үнэ тогтооно уу.',
      isRead: true,
      createdAt: `${addDaysToDateKey(todayUB, -2)}T11:00:00Z`,
    },
    {
      id: 'demo_notif_2',
      familyId,
      recipientRole: 'child',
      recipientChildId: child1Id,
      title: 'Үнэлгээ ирлээ',
      body: '«Ор засах» даалгавар Маш сайн үнэлгээ авч 3 од нэмэгдлээ.',
      isRead: false,
      createdAt: nowIso,
    },
    {
      id: 'demo_notif_5',
      familyId,
      recipientRole: 'child',
      recipientChildId: child1Id,
      title: 'Шинэ рекорд тогтоолоо!',
      body: 'Өдрийн рекордоо эвдэж ×2 үржвэртэй 4,000₮ хөлс авлаа.',
      isRead: true,
      createdAt: `${addDaysToDateKey(todayUB, -3)}T21:00:00Z`,
    },
    {
      id: 'demo_notif_6',
      familyId,
      recipientRole: 'child',
      recipientChildId: child2Id,
      title: 'Мөнгө өглөө',
      body: 'Ээж 1,500₮ олгосныг бүртгэлээ. «Мөнгөө авлаа» товчоор баталгаажуулаарай.',
      isRead: false,
      createdAt: `${yesterdayUB}T10:05:00Z`,
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'demo_audit_1',
      familyId,
      actorId: ownerId,
      action: 'create_family',
      targetType: 'family',
      targetId: familyId,
      details: { pointValueMnt: 500, isDemo: true },
      createdAt: `${startDateUB}T02:00:00Z`,
    },
    {
      id: 'demo_audit_2',
      familyId,
      actorId: ownerId,
      action: 'adjust_wallet',
      targetType: 'child',
      targetId: child1Id,
      details: { amountMnt: 500, note: 'Өмнөх өдрийн тооцооны зөрүү залруулга' },
      createdAt: `${addDaysToDateKey(todayUB, -3)}T11:00:00Z`,
    },
  ];

  const subscription: FamilySubscription = {
    id: 'demo_sub_plan',
    familyId,
    planId: 'plan_family_monthly',
    status: 'trialing',
    trialStartedAt: nowIso,
    trialEndsAt: trialEndIso,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    cancelledAt: null,
    provider: 'qpay_sandbox',
  };

  const subscriptionPlans = DEFAULT_SUBSCRIPTION_PLANS.map((plan) => ({
    ...plan,
    features: [...plan.features],
  }));

  const subscriptionEvents = [
    {
      id: 'demo_sub_evt_1',
      familyId,
      subscriptionId: subscription.id,
      eventType: 'trial_started',
      previousStatus: null,
      newStatus: 'trialing' as const,
      actorId: ownerId,
      reason: 'Шинэ гэр бүлийн 7 хоногийн үнэгүй туршилт эхэллээ',
      metadata: { trialDays: 7 },
      createdAt: nowIso,
    },
  ];

  const trialClaims = [
    {
      id: 'demo_trial_claim_1',
      familyId,
      familyName: family.name,
      ownerUserId: ownerId,
      trialStartedAt: nowIso,
      trialEndsAt: trialEndIso,
      riskFlag: false,
      riskReason: null,
    },
  ];

  const parentPinHashesByUserId: Record<string, string> = {
    [ownerId]: hashPinDemo('147258'),
    [guardianId]: hashPinDemo('258369'),
    demo_user_viewer: hashPinDemo('369147'),
  };

  return {
    isDemo: true,
    generatedAt: nowIso,
    family,
    members,
    children,
    pinHashesByChildId,
    parentPinHashesByUserId,
    parentPinLockState: {},
    tasks,
    taskAssignments,
    submissions,
    nonCashRewards,
    dayClosings,
    cashRequests,
    wishes,
    walletTx,
    starTransactions,
    pointRateHistory,
    childBadges,
    childAvatarItems,
    notifications,
    auditLogs,
    subscription,
    subscriptionPlans,
    subscriptionInvoices: [],
    subscriptionPayments: [],
    subscriptionEvents,
    webhookEvents: [],
    trialClaims,
    idempotencyStore: {},
  };
}
