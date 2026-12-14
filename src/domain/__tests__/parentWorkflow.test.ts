import { describe, expect, it } from 'vitest';
import { MockDataAdapter } from '@/src/data/MockDataAdapter';
import {
  addDaysToDateKey,
  calculateTaskSubmissionEvaluation,
  getDateKeyUB,
  getParentCapabilities,
} from '@/src/domain';

describe('Гэрийн Баатар — Насанд хүрсэн гишүүний хэсэг (Алхам 5)', () => {
  it('6 оронтой эцэг эхийн ПИН шалгалт, 5 удаа буруу оруулахад түгжих, snapshot-д нуух', async () => {
    const adapter = new MockDataAdapter('test_parent_pin');
    const snap = await adapter.getSnapshot();

    expect('parentPinHashesByUserId' in snap).toBe(false);
    expect('parentPinLockState' in snap).toBe(false);

    // Эзэн, туслагч, зөвхөн харах ПИН-үүд амжилттай шалгагдана
    expect((await adapter.verifyParentPin('demo_user_owner', '147258')).success).toBe(true);
    expect((await adapter.verifyParentPin('demo_user_grandma', '258369')).success).toBe(true);
    expect((await adapter.verifyParentPin('demo_user_viewer', '369147')).success).toBe(true);

    // 5 удаа буруу оруулахад түгжинэ
    for (let i = 1; i <= 4; i++) {
      const fail = await adapter.verifyParentPin('demo_user_grandma', '000000');
      expect(fail.success).toBe(false);
      expect(fail.lockedUntil).toBeNull();
      expect(fail.remainingAttempts).toBe(5 - i);
    }
    const fifth = await adapter.verifyParentPin('demo_user_grandma', '000000');
    expect(fifth.success).toBe(false);
    expect(fifth.lockedUntil).not.toBeNull();
    expect(fifth.reason).toBe('pin_locked');
  });

  it('Эрхийн матриц (§3): owner бүрэн эрхтэй, guardian ханш өөрчлөхгүй, viewer зөвхөн харна', async () => {
    const ownerCap = getParentCapabilities('owner');
    const guardianCap = getParentCapabilities('guardian');
    const viewerCap = getParentCapabilities('viewer');

    expect(ownerCap.canChangePointRate).toBe(true);
    expect(ownerCap.canReviewSubmissions).toBe(true);
    expect(guardianCap.canChangePointRate).toBe(false);
    expect(guardianCap.canReviewSubmissions).toBe(true);
    expect(viewerCap.isReadOnly).toBe(true);
    expect(viewerCap.canReviewSubmissions).toBe(false);
    expect(viewerCap.canCloseDay).toBe(false);
    expect(viewerCap.canCreateAndEditTasks).toBe(false);

    const adapter = new MockDataAdapter('test_parent_roles');
    const snap = await adapter.getSnapshot();
    const pending = snap.submissions.find((s) => s.status === 'pending')!;

    // Viewer ямар ч бичилт хийж чадахгүй
    await expect(
      adapter.reviewSubmission({
        actorId: 'demo_user_viewer',
        submissionId: pending.id,
        rating: 'excellent',
        idempotencyKey: 'viewer_rev_1',
      }),
    ).rejects.toThrow();

    await expect(
      adapter.createTask({
        actorId: 'demo_user_viewer',
        title: 'Шинэ даалгавар',
        description: 'Тайлбар',
        icon: 'sparkles',
        category: 'chore',
        recurrence: 'daily',
        requiresPhoto: false,
        points: 3,
        assignedChildIds: [snap.children[0].id],
      }),
    ).rejects.toThrow();

    await expect(
      adapter.closeDay({
        actorId: 'demo_user_viewer',
        childId: snap.children[0].id,
        day: getDateKeyUB(new Date()),
        allowToday: true,
        idempotencyKey: 'viewer_close_1',
      }),
    ).rejects.toThrow();

    // Guardian 1 онооны ханш өөрчилж чадахгүй, харин owner өөрчилж чадна
    await expect(
      adapter.setFamilyPointRate({
        actorId: 'demo_user_grandma',
        newRateMnt: 600,
        note: 'Эмээ оролдох',
        idempotencyKey: 'guardian_rate_1',
      }),
    ).rejects.toThrow();

    const rateEntry = await adapter.setFamilyPointRate({
      actorId: 'demo_user_owner',
      newRateMnt: 600,
      note: 'Эзэн өөрчлөх',
      idempotencyKey: 'owner_rate_1',
    });
    expect(rateEntry.newRateMnt).toBe(600);
  });

  it('Даалгавар үүсгэх/засах (1–100 оноо, үнэ хадгалахгүй) ба үнэлгээ/урамшуулал/эрхийн урамшуулал', async () => {
    const adapter = new MockDataAdapter('test_parent_tasks_review');
    const snap = await adapter.getSnapshot();
    const child1 = snap.children[0];
    const todayUB = getDateKeyUB(new Date());

    // 4 оноотой даалгавар үүсгэх (500₮ ханшаар: ⭐⭐ = 2,000₮, ⭐⭐⭐ = 3,000₮, ⭐ = 1,000₮)
    const created = await adapter.createTask({
      actorId: 'demo_user_grandma',
      title: 'Ширээгээ цэгцлэх',
      description: 'Бүх номоо өрж тавих',
      icon: 'home',
      category: 'chore',
      recurrence: 'selected_days',
      selectedWeekdays: [1, 3, 5],
      maxPerDay: 2,
      requiresPhoto: false,
      points: 4,
      assignedChildIds: [child1.id],
    });
    expect(created.points).toBe(4);
    expect('priceMnt' in created).toBe(false);

    // Засах: 5 оноо болгох
    const updated = await adapter.updateTask({
      actorId: 'demo_user_owner',
      taskId: created.id,
      title: 'Ширээ ба тавиур цэгцлэх',
      description: 'Нэмэлт тайлбар',
      icon: 'home',
      category: 'chore',
      recurrence: 'daily',
      maxPerDay: 1,
      requiresPhoto: false,
      points: 5,
      isActive: true,
      assignedChildIds: [child1.id],
    });
    expect(updated.points).toBe(5);
    expect(updated.recurrence).toBe('daily');

    expect(calculateTaskSubmissionEvaluation('excellent', 500, 5, 200)).toMatchObject({
      awardedPoints: 8,
      awardedMnt: 3750,
      bonusMnt: 200,
      totalMnt: 3950,
      stars: 3,
    });

    // Хүүхэд илгээнэ, эцэг эх шалгаад нэмэлт мөнгө + эрхийн урамшуулал олгоно
    const sub = await adapter.submitTask({
      childId: child1.id,
      taskId: updated.id,
      taskDate: todayUB,
      photoUrls: [],
      idempotencyKey: 'sub_custom_pts_1',
    });

    const reviewed = await adapter.reviewSubmission({
      actorId: 'demo_user_grandma',
      submissionId: sub.id,
      rating: 'good',
      bonusMnt: 500,
      feedback: 'Маш цэгцтэй болжээ!',
      sticker: '🏆',
      nonCashReward: {
        rewardTypeCode: 'screen_time',
        title: 'Нэмэлт тоглоомын цаг',
        description: '20 минут',
      },
      idempotencyKey: 'rev_custom_pts_1',
    });

    expect(reviewed.status).toBe('approved');
    expect(reviewed.awardedPoints).toBe(5);
    expect(reviewed.awardedMnt).toBe(2500);
    expect(reviewed.bonusMnt).toBe(500);
    expect(reviewed.stars).toBe(2);

    const afterSnap = await adapter.getSnapshot();
    expect(
      afterSnap.nonCashRewards.some((r) => r.submissionId === sub.id),
    ).toBe(true);
  });

  it('Үнэлгээ засах (correct_review) нь од буцааж тооцно, харин хаагдсан өдөр засахыг хориглоно', async () => {
    const adapter = new MockDataAdapter('test_correct_review');
    const snap = await adapter.getSnapshot();
    const child1 = snap.children[0];
    const todayApproved = snap.submissions.find(
      (s) => s.id === 'demo_sub_c1_approved_today',
    )!;
    const starsBefore = child1.totalStars; // 36 од (33 + 3)

    // Өнөөдрийн батлагдсан ⭐⭐⭐ (3 од) илгээлтийг ⭐ (1 од) болгож засах -> -2 од зөрүү
    const corrected = await adapter.correctReview({
      actorId: 'demo_user_owner',
      submissionId: todayApproved.id,
      rating: 'average',
      bonusMnt: 0,
      feedback: 'Зургийг дахин харахад дутуу байв',
      reason: 'Нягталсан үнэлгээ',
      idempotencyKey: 'corr_1',
    });

    expect(corrected.rating).toBe('average');
    expect(corrected.stars).toBe(1);
    expect(corrected.awardedMnt).toBe(500);

    const afterCorr = await adapter.getSnapshot();
    const childAfter = afterCorr.children.find((c) => c.id === child1.id)!;
    expect(childAfter.totalStars).toBe(starsBefore - 2);
    expect(
      afterCorr.auditLogs.some((a) => a.action === 'correct_review'),
    ).toBe(true);

    // Өнөөдрийн pending илгээлтийг шалгаад өнөөдрийг хаана, дараа нь засахыг хориглоно
    const pendingC1 = afterCorr.submissions.find(
      (s) => s.childId === child1.id && s.status === 'pending',
    )!;
    await adapter.reviewSubmission({
      actorId: 'demo_user_owner',
      submissionId: pendingC1.id,
      rating: 'good',
      idempotencyKey: 'rev_before_close',
    });

    const todayUB = getDateKeyUB(new Date());
    await adapter.closeDay({
      actorId: 'demo_user_owner',
      childId: child1.id,
      day: todayUB,
      allowToday: true,
      idempotencyKey: 'close_today_corr',
    });

    await expect(
      adapter.correctReview({
        actorId: 'demo_user_owner',
        submissionId: todayApproved.id,
        rating: 'excellent',
        reason: 'Хаасны дараа засах оролдлого',
        idempotencyKey: 'corr_after_close',
      }),
    ).rejects.toThrow();
  });

  it('Өдөр хаах дараалал: pending үед хориглоно, амралтын өдөр алгасна, рекорд ×2 тооцно', async () => {
    const adapter = new MockDataAdapter('test_day_closing_seq');
    const snap = await adapter.getSnapshot();
    const child1 = snap.children[0];
    const todayUB = getDateKeyUB(new Date());
    const tomorrowUB = addDaysToDateKey(todayUB, 1);

    // Pending байхад өдөр хаахгүй
    await expect(
      adapter.closeDay({
        actorId: 'demo_user_owner',
        childId: child1.id,
        day: todayUB,
        allowToday: true,
        idempotencyKey: 'close_pending_block',
      }),
    ).rejects.toThrow();

    // allowToday: false үед өнөөдрийг эрт хаахгүй
    const pendingC1 = snap.submissions.find(
      (s) => s.childId === child1.id && s.status === 'pending',
    )!;
    await adapter.reviewSubmission({
      actorId: 'demo_user_owner',
      submissionId: pendingC1.id,
      rating: 'excellent',
      bonusMnt: 500,
      idempotencyKey: 'rev_for_record',
    });

    await expect(
      adapter.closeDay({
        actorId: 'demo_user_owner',
        childId: child1.id,
        day: todayUB,
        allowToday: false,
        idempotencyKey: 'close_no_confirm',
      }),
    ).rejects.toThrow();

    // Өнөөдрийн нийт суурь орлого = 1,500 + (1,500 + 500) = 3,500₮ (> bestDailyMnt 2,000₮ -> ×2 = 7,000₮)
    const closing = await adapter.closeDay({
      actorId: 'demo_user_owner',
      childId: child1.id,
      day: todayUB,
      allowToday: true,
      idempotencyKey: 'close_today_record',
    });
    expect(closing.baseMnt).toBe(3500);
    expect(closing.isRecord).toBe(true);
    expect(closing.multiplier).toBe(2);
    expect(closing.amountMnt).toBe(7000);

    // Маргааш амралтын өдөр тэмдэглэх (ирээдүйн өдөр)
    const paused = await adapter.togglePausedDay({
      actorId: 'demo_user_owner',
      day: tomorrowUB,
      isPaused: true,
      reason: 'Амралтын өдөр',
      idempotencyKey: 'pause_tomorrow',
    });
    expect(paused).toContain(tomorrowUB);
  });
});
