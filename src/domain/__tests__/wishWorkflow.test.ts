import { describe, expect, it } from 'vitest';
import { MockDataAdapter } from '@/src/data/MockDataAdapter';
import {
  calculateChildWishShare,
  calculateRecordBreakDaysNeeded,
  calculateWishSavingsProjection,
  MAX_ACTIVE_WISHES,
} from '@/src/domain';

describe('Гэрийн Баатар — §7 Хүслийн жагсаалт (Алхам 7)', () => {
  it('Эцэг эхийн хувь 0%, 30%, 100% болон хуримтлалын тооцоо (даалгавар, өдөр, рекорд эвдэх өдөр)', () => {
    expect(calculateChildWishShare(10000, 0).childShareMnt).toBe(10000);
    expect(calculateChildWishShare(10000, 30).childShareMnt).toBe(7000);
    expect(calculateChildWishShare(10000, 100)).toMatchObject({
      childShareMnt: 0,
      parentShareMnt: 10000,
      requiresWalletTx: false,
    });

    const proj = calculateWishSavingsProjection({
      priceMnt: 20000,
      parentSharePct: 50, // хүүхэд 10,000₮ төлнө
      availableMnt: 0,
      estimatedTaskRewardMnt: 235, // ~43 удаа
      estimatedDailyIncomeMnt: 2000, // ~5 өдөр
    });

    expect(proj.remainingMnt).toBe(10000);
    expect(proj.estimatedTasksNeeded).toBe(43);
    expect(proj.estimatedDaysNeeded).toBe(5);
    expect(
      calculateRecordBreakDaysNeeded(proj.remainingMnt, 2000, 2500, 2),
    ).toBe(2);
    expect(proj.canRequestNow).toBe(false);
  });

  it('Хүсэл нэмэх, эрэмбэлэх, «Гол зорилго», идэвхтэй хүслийн дээд тоо (10), аюулгүй холбоос', async () => {
    const adapter = new MockDataAdapter('test_wish_create_reorder');
    const childId = 'demo_child_anujin'; // Анх 1 идэвхтэй хүсэлтэй (demo_wish_pencils)

    // Хориотой javascript: холбоосыг зөвшөөрөхгүй
    await expect(
      adapter.createWish({
        childId,
        title: 'Скейтборд',
        description: 'Талбайд унах',
        linkUrl: 'javascript:alert(1)',
      }),
    ).rejects.toThrow();

    // Нийт 10 идэвхтэй хүсэл хүртэл нэмж чадна (1 аль хэдийн бий тул +9)
    const createdIds: string[] = [];
    for (let i = 2; i <= MAX_ACTIVE_WISHES; i++) {
      const w = await adapter.createWish({
        childId,
        title: `Хүсэл ${i}`,
        description: `Шалтгаан ${i}`,
        linkUrl: 'https://example.com/item',
        isMainGoal: i === MAX_ACTIVE_WISHES,
      });
      createdIds.push(w.id);
    }

    // 11 дэх идэвхтэй хүслийг хориглоно
    await expect(
      adapter.createWish({
        childId,
        title: 'Илүү хүсэл',
        description: 'Хязгаар хэтэрсэн',
      }),
    ).rejects.toThrow();

    // Гол зорилго нь ганцхан байна
    let snap = await adapter.getSnapshot();
    const mainGoals = snap.wishes.filter(
      (w) => w.childId === childId && w.isMainGoal,
    );
    expect(mainGoals).toHaveLength(1);
    expect(mainGoals[0].id).toBe(createdIds[createdIds.length - 1]);

    // Эрэмбэ өөрчлөх ба Гол зорилго шилжүүлэх
    await adapter.setMainGoalWish({
      actorId: childId,
      childId,
      wishId: 'demo_wish_pencils',
    });
    const reordered = await adapter.reorderWishes({
      actorId: childId,
      childId,
      orderedWishIds: [createdIds[0], 'demo_wish_pencils'],
    });
    expect(reordered[0].id).toBe(createdIds[0]);
    expect(reordered[0].priority).toBe(1);
    expect(reordered[1].id).toBe('demo_wish_pencils');
    expect(reordered[1].isMainGoal).toBe(true);

    // Хасахад (deleteWish) идэвхтэй тоо буурч шинэ хүсэл нэмэх боломжтой болно
    const deleted = await adapter.deleteWish({
      actorId: childId,
      wishId: createdIds[1],
    });
    expect(deleted.status).toBe('deleted');

    const addedAfterDelete = await adapter.createWish({
      childId,
      title: 'Дахин нэмсэн хүсэл',
      description: 'Зай гарсан тул нэмлээ',
    });
    expect(addedAfterDelete.status).toBe('awaiting_price');
    snap = await adapter.getSnapshot();
    expect(snap.wishes.some((w) => w.id === addedAfterDelete.id)).toBe(true);
  });

  it('§16 #21–23: Түгжээ, үнэ өөрчлөхөд хүсэлт цуцлах, 100% эцэг эхийн хувьтай үед 0₮ гүйлгээ, хүлээн авсан ба татгалзсан', async () => {
    const adapter = new MockDataAdapter('test_wish_lifecycle');
    const childId = 'demo_child_temuulen'; // Анх balance=10,000₮, reserved=1,500₮, available=8,500₮

    // 1. Боломжтой дүнгээр хүрэлцэх «Хөлбөмбөгийн бөмбөг» (childShare=6,000₮) хүсэлт гаргах
    const requestedBall = await adapter.requestWish({
      actorId: childId,
      wishId: 'demo_wish_ball',
      idempotencyKey: 'req_ball_1',
    });
    expect(requestedBall.status).toBe('requested');

    let summary = await adapter.getChildWalletSummary(childId);
    expect(summary.reserved).toBe(7500); // 1,500 cash + 6,000 wish
    expect(summary.available).toBe(2500); // 10,000 - 7,500

    // Зэрэг мөнгө авах хүсэлт давхар үүсгэхэд ашиглах боломжтой (2,500₮)-оос их дүн хориглоно
    await adapter.setDemoSaturdayMode(true);
    await expect(
      adapter.requestCash({
        childId,
        amountMnt: 3000,
        purposeCode: 'pocket_money',
        reason: 'Давхар шалгалт',
        idempotencyKey: 'cash_over_lock',
      }),
    ).rejects.toThrow();

    // 2. Хүсэлттэй үед эцэг эх үнэ өөрчилбөл хүсэлт цуцлагдаж түгжээ чөлөөлөгдөнө (§16 #21)
    const repriced = await adapter.setWishPrice({
      actorId: 'demo_user_owner',
      wishId: 'demo_wish_ball',
      priceMnt: 8000,
      parentSharePct: 50, // хүүхэд 4,000₮
      note: '50% дэмжлэгтэй болгов',
      idempotencyKey: 'reprice_ball_1',
    });
    expect(repriced.status).toBe('goal');
    expect(repriced.childShareMnt).toBe(4000);

    summary = await adapter.getChildWalletSummary(childId);
    expect(summary.reserved).toBe(1500); // Бөмбөгийн түгжээ суларлаа

    // Хүүхэд дахин хүсэлт гаргаад эцэг эх «Худалдаж авлаа» болгоно
    await adapter.requestWish({
      actorId: childId,
      wishId: 'demo_wish_ball',
      idempotencyKey: 'req_ball_2',
    });
    const purchasedBall = await adapter.purchaseWish({
      actorId: 'demo_user_owner',
      wishId: 'demo_wish_ball',
      idempotencyKey: 'buy_ball_1',
    });
    expect(purchasedBall.status).toBe('purchased');

    summary = await adapter.getChildWalletSummary(childId);
    expect(summary.balance).toBe(6000); // 10,000 - 4,000
    expect(summary.reserved).toBe(1500);
    expect(summary.available).toBe(4500);

    // Хүүхэд «Хүлээн авлаа» батлахад delivered болж «Биелсэн хүслүүд» цомогт орно
    const deliveredBall = await adapter.confirmWishReceived(
      childId,
      'demo_wish_ball',
    );
    expect(deliveredBall.status).toBe('delivered');
    expect(deliveredBall.deliveredAt).not.toBeNull();

    // 3. 100% эцэг эхийн хувьтай хүсэл худалдан авахад 0₮ гүйлгээ үүсэхгүй (§16 #22)
    const giftWish = await adapter.createWish({
      childId,
      title: 'Ном',
      description: 'Уран зохиолын ном',
    });
    await adapter.setWishPrice({
      actorId: 'demo_user_owner',
      wishId: giftWish.id,
      priceMnt: 15000,
      parentSharePct: 100,
      idempotencyKey: 'price_gift_100',
    });
    await adapter.requestWish({
      actorId: childId,
      wishId: giftWish.id,
      idempotencyKey: 'req_gift_100',
    });
    const txCountBefore = (await adapter.getSnapshot()).walletTx.length;
    const purchasedGift = await adapter.purchaseWish({
      actorId: 'demo_user_owner',
      wishId: giftWish.id,
      idempotencyKey: 'buy_gift_100',
    });
    expect(purchasedGift.status).toBe('purchased');
    const txCountAfter = (await adapter.getSnapshot()).walletTx.length;
    expect(txCountAfter).toBe(txCountBefore); // 0₮ тул гүйлгээ үүсээгүй

    // 4. Татгалзсан хүсэл ба шалтгаан заавал
    const rejWish = await adapter.createWish({
      childId,
      title: 'Видео тоглоом',
      description: 'Хүсэж байна',
    });
    await expect(
      adapter.rejectWish({
        actorId: 'demo_user_owner',
        wishId: rejWish.id,
        note: ' ',
        idempotencyKey: 'rej_empty',
      }),
    ).rejects.toThrow();

    const rejected = await adapter.rejectWish({
      actorId: 'demo_user_owner',
      wishId: rejWish.id,
      note: 'Хичээлийн жилд тохирохгүй',
      idempotencyKey: 'rej_ok',
    });
    expect(rejected.status).toBe('rejected');
    expect(rejected.isMainGoal).toBe(false);
  });
});
