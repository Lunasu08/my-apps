import { describe, expect, it } from 'vitest';
import { MockDataAdapter } from '@/src/data/MockDataAdapter';
import {
  buildDailyEarningsSeries,
  calculateLevelFromStars,
  evaluateEligibleBadgeCodes,
  getDateKeyUB,
  getLevelThreshold,
  getRecordHistory,
  isAvatarItemUnlocked,
} from '@/src/domain';
import { isSoundMuted, setSoundMuted } from '@/src/utils/sound';
import type { DayClosing } from '@/src/types/domain';

describe('§8 ба §4.4: Од, түвшин, аватар, тэмдэг, эрхийн урамшуулал ба график (Алхам 8)', () => {
  it('Сан 15-аас олон тэмдэг, 50 түвшин, 4 төрлийн аватарын чимэглэл агуулна', () => {
    const adapter = new MockDataAdapter('test_ach_catalog');
    const catalog = adapter.getCatalog();

    expect(catalog.badges.length).toBeGreaterThan(15);
    expect(catalog.levels).toHaveLength(50);
    expect(catalog.levels[0].minStars).toBe(0);
    expect(catalog.levels[49].minStars).toBe(getLevelThreshold(50));

    const slots = new Set(catalog.avatarItems.map((i) => i.slot));
    expect(slots.has('outfit')).toBe(true);
    expect(slots.has('hat')).toBe(true);
    expect(slots.has('frame')).toBe(true);
    expect(slots.has('background')).toBe(true);
  });

  it('Тэмдгийн болзол ба аватарын чимэглэл нээгдэх нөхцөл зөв ажиллана', () => {
    const eligible = evaluateEligibleBadgeCodes({
      submissions: [
        { status: 'approved', rating: 'excellent' },
        { status: 'approved', rating: 'excellent' },
        { status: 'approved', rating: 'excellent' },
        { status: 'approved', rating: 'excellent' },
        { status: 'approved', rating: 'excellent' },
      ],
      dayClosings: [{ isRecord: true, baseMnt: 3000 }],
      wishes: [{ status: 'delivered' }],
      streakDays: 7,
      totalStars: 52,
    });

    expect(eligible).toContain('first_task');
    expect(eligible).toContain('five_tasks');
    expect(eligible).toContain('five_excellent');
    expect(eligible).toContain('seven_days_active');
    expect(eligible).toContain('first_record');
    expect(eligible).toContain('fifty_stars');
    expect(eligible).toContain('first_wish');

    const emptyBadges = new Set<string>();
    const earnedBadges = new Set<string>(['fifty_stars']);
    const starlightBg = {
      unlockLevel: 5,
      requiredBadgeCode: 'fifty_stars',
    };

    expect(isAvatarItemUnlocked(starlightBg, 4, earnedBadges)).toBe(false);
    expect(isAvatarItemUnlocked(starlightBg, 5, emptyBadges)).toBe(false);
    expect(isAvatarItemUnlocked(starlightBg, 5, earnedBadges)).toBe(true);
  });

  it('Аватар гоёх: зөвхөн нээгдсэн гоёл зүүх ба тайлах боломжтой', async () => {
    const adapter = new MockDataAdapter('test_ach_avatar');
    const snapshot = await adapter.getSnapshot();
    const child = snapshot.children[0];

    const lockedItem = adapter
      .getCatalog()
      .avatarItems.find(
        (item) =>
          item.unlockLevel > child.level ||
          item.requiredBadgeCode === 'fifty_stars',
      );
    expect(lockedItem).toBeDefined();
    if (lockedItem) {
      await expect(
        adapter.equipAvatarItem({
          childId: child.id,
          slot: lockedItem.slot,
          avatarItemId: lockedItem.id,
        }),
      ).rejects.toThrow();
    }

    const updated = await adapter.equipAvatarItem({
      childId: child.id,
      slot: 'frame',
      avatarItemId: 'avatar_frame_teal',
    });
    expect(updated.equippedAvatarItems.frameId).toBe('avatar_frame_teal');

    const cleared = await adapter.equipAvatarItem({
      childId: child.id,
      slot: 'frame',
      avatarItemId: null,
    });
    expect(cleared.equippedAvatarItems.frameId).toBeUndefined();
  });

  it('Даалгавар батлагдахад автоматаар тэмдэг давхардуулахгүй олгогдоно', async () => {
    const adapter = new MockDataAdapter('test_ach_badges_award');
    const before = await adapter.getSnapshot();
    const child = before.children[0];
    const owner = before.members.find((m) => m.role === 'owner')!;
    const todayKey = getDateKeyUB(new Date());
    const activeTask = await adapter.createTask({
      actorId: owner.userId,
      title: 'Тестийн өдөр тутмын даалгавар',
      description: 'Тэмдэг шалгах зорилготой',
      icon: 'star',
      category: 'chore',
      recurrence: 'daily',
      maxPerDay: 2,
      requiresPhoto: false,
      points: 3,
      assignedChildIds: [child.id],
    });

    const sub = await adapter.submitTask({
      childId: child.id,
      taskId: activeTask.id,
      taskDate: todayKey,
      photoUrls: [],
      idempotencyKey: 'ach_sub_1',
    });

    await adapter.reviewSubmission({
      actorId: owner.userId,
      submissionId: sub.id,
      rating: 'excellent',
      feedback: 'Баяр хүргэе, маш цэвэрхэн хийлээ!',
      nonCashReward: {
        rewardTypeCode: 'cinema',
        title: 'Кино үзэх',
        description: 'Амралтын өдрөөр хамт кино үзэх эрх',
      },
      idempotencyKey: 'ach_rev_1',
    });

    const after = await adapter.getSnapshot();
    const childBadges = after.childBadges.filter((b) => b.childId === child.id);
    const badgeCodes = childBadges.map((b) => b.badgeCode);

    expect(new Set(badgeCodes).size).toBe(badgeCodes.length);
    const updatedChild = after.children.find((c) => c.id === child.id)!;
    expect(updatedChild.level).toBe(
      calculateLevelFromStars(updatedChild.totalStars),
    );
  });

  it('Эрхийн урамшуулал: Олгосон → Ашиглах хүсэлт → Ашигласан ба эрхийн хязгаарлалт', async () => {
    const adapter = new MockDataAdapter('test_ach_non_cash_lifecycle');
    const before = await adapter.getSnapshot();
    const child = before.children[0];
    const owner = before.members.find((m) => m.role === 'owner')!;
    const granted = before.nonCashRewards.find(
      (r) => r.childId === child.id && r.status === 'granted',
    );
    expect(granted).toBeDefined();
    if (!granted) return;

    // 1. Хүүхэд ашиглах хүсэлт илгээнэ
    const requested = await adapter.requestNonCashReward({
      childId: child.id,
      rewardId: granted.id,
      idempotencyKey: 'req_ncr_1',
    });
    expect(requested.status).toBe('requested');
    expect(requested.requestedAt).toBeTruthy();

    // Дахин хүсэлт гаргахад granted биш тул хориглоно
    await expect(
      adapter.requestNonCashReward({
        childId: child.id,
        rewardId: granted.id,
        idempotencyKey: 'req_ncr_2',
      }),
    ).rejects.toThrow();

    // 2. Хүүхэд эсвэл бичих эрхгүй хэрэглэгч «Ашигласан» тэмдэглэх боломжгүй
    await expect(
      adapter.fulfillNonCashReward({
        actorId: child.id,
        rewardId: granted.id,
        idempotencyKey: 'fulfill_unauthorized',
      }),
    ).rejects.toThrow();

    // 3. Эзэн/туслагч «Ашигласан» гэж тэмдэглэнэ
    const fulfilled = await adapter.fulfillNonCashReward({
      actorId: owner.userId,
      rewardId: granted.id,
      idempotencyKey: 'fulfill_owner_1',
    });
    expect(fulfilled.status).toBe('fulfilled');
    expect(fulfilled.isFulfilled).toBe(true);
    expect(fulfilled.fulfilledBy).toBe(owner.userId);
  });

  it('7 болон 30 хоногийн орлогын график ба рекордын түүх зөв үүснэ', () => {
    const closings: DayClosing[] = [
      {
        id: 'dc_1',
        familyId: 'fam_1',
        childId: 'child_1',
        day: '2026-12-02',
        baseMnt: 1500,
        previousBestMnt: 1000,
        newBestMnt: 1500,
        multiplier: 1,
        amountMnt: 1500,
        isRecord: true,
        closedBy: 'owner',
        closedAt: '2026-12-02T21:00:00Z',
      },
      {
        id: 'dc_2',
        familyId: 'fam_1',
        childId: 'child_1',
        day: '2026-12-04',
        baseMnt: 2500,
        previousBestMnt: 1500,
        newBestMnt: 2500,
        multiplier: 2,
        amountMnt: 5000,
        isRecord: true,
        closedBy: 'owner',
        closedAt: '2026-12-04T21:00:00Z',
      },
    ];

    const series7 = buildDailyEarningsSeries(closings, '2026-12-04', 7);
    const series30 = buildDailyEarningsSeries(closings, '2026-12-04', 30);

    expect(series7).toHaveLength(7);
    expect(series30).toHaveLength(30);
    expect(series7[6].day).toBe('2026-12-04');
    expect(series7[6].amountMnt).toBe(5000);
    expect(series7[6].isRecord).toBe(true);
    expect(series7[0].amountMnt).toBe(0);
    expect(series7[0].hasClosing).toBe(false);

    const records = getRecordHistory(closings);
    expect(records).toHaveLength(2);
    expect(records[0].day).toBe('2026-12-04');
    expect(records[1].day).toBe('2026-12-02');
  });

  it('Дуу унтраах тохиргоо төлөвийг зөв хадгалж солино', () => {
    setSoundMuted(true);
    expect(isSoundMuted()).toBe(true);
    setSoundMuted(false);
    expect(isSoundMuted()).toBe(false);
  });
});
