import { describe, expect, it } from 'vitest';
import { MockDataAdapter } from '@/src/data/MockDataAdapter';

describe('Гэрийн Баатар — MockDataAdapter ба туршилтын өгөгдөл (Алхам 3)', () => {
  it('§13 анхдагч сан: 12 даалгавар (үнэ агуулахгүй), зориулалт, эрхийн урамшуулал, тэмдэг, түвшний нэр', () => {
    const adapter = new MockDataAdapter('test_demo_catalog');
    const catalog = adapter.getCatalog();

    expect(catalog.taskLibrary).toHaveLength(12);
    for (const task of catalog.taskLibrary) {
      expect('priceMnt' in task).toBe(false);
    }
    expect(catalog.cashPurposes.length).toBeGreaterThanOrEqual(5);
    expect(catalog.nonCashRewards.length).toBe(7);
    expect(catalog.badges.length).toBeGreaterThanOrEqual(15);
    const badgeCodes = new Set(catalog.badges.map((b) => b.code));
    expect(badgeCodes.has('first_task')).toBe(true);
    expect(badgeCodes.has('five_wishes')).toBe(true);
    expect(catalog.levels.length).toBe(50);
    expect(catalog.levels[0].minStars).toBe(0);
    expect(catalog.levels[1].minStars).toBe(10);
  });

  it('§15 туршилтын гэр бүл: 1 эзэн, 1 туслагч эмээ, 2 хүүхэд, 10 хоногийн хаалт, 5 төлөвтэй хүсэлт, 3+ хүсэл', async () => {
    const adapter = new MockDataAdapter('test_demo_family');
    const snapshot = await adapter.getSnapshot();

    expect(snapshot.isDemo).toBe(true);
    expect(snapshot.family.pointValueMnt).toBe(500);
    expect(snapshot.members).toHaveLength(2);
    expect(snapshot.members.some((m) => m.role === 'owner')).toBe(true);
    expect(
      snapshot.members.some(
        (m) => m.role === 'guardian' && m.displayName.includes('Эмээ'),
      ),
    ).toBe(true);

    expect(snapshot.children).toHaveLength(2);
    const [child1, child2] = snapshot.children;

    // 10 хоногийн хаалтын түүх хүүхэд бүрт
    const c1Closings = snapshot.dayClosings.filter((c) => c.childId === child1.id);
    const c2Closings = snapshot.dayClosings.filter((c) => c.childId === child2.id);
    expect(c1Closings).toHaveLength(10);
    expect(c2Closings).toHaveLength(10);
    expect(c1Closings.some((c) => c.amountMnt === 0)).toBe(true);
    expect(c1Closings.some((c) => c.isRecord && c.multiplier === 2)).toBe(true);

    // Хэтэвчний дүнгүүд тусдаа ба сөрөг биш
    const w1 = await adapter.getChildWalletSummary(child1.id);
    const w2 = await adapter.getChildWalletSummary(child2.id);
    expect(w1.balance).toBe(10000);
    expect(w1.reserved).toBe(1500);
    expect(w1.available).toBe(8500);
    expect(w2.balance).toBe(8500);
    expect(w2.reserved).toBe(0);
    expect(w2.available).toBe(8500);

    // Мөнгө авах хүсэлтийн бүх 5 төлөв орсон
    const statuses = new Set(snapshot.cashRequests.map((r) => r.status));
    expect(statuses.has('pending')).toBe(true);
    expect(statuses.has('approved')).toBe(true);
    expect(statuses.has('paid')).toBe(true);
    expect(statuses.has('received')).toBe(true);
    expect(statuses.has('disputed')).toBe(true);

    // 1 залруулга
    expect(snapshot.walletTx.some((tx) => tx.type === 'adjustment')).toBe(true);

    // Хүсэл: үнэ хүлээж буй, хуримтлалтай, худалдан авах боломжтой
    expect(snapshot.wishes.some((w) => w.status === 'awaiting_price')).toBe(true);
    expect(
      snapshot.wishes.some(
        (w) => w.status === 'goal' && w.isMainGoal && (w.childShareMnt ?? 0) > w1.available,
      ),
    ).toBe(true);
    expect(
      snapshot.wishes.some(
        (w) =>
          w.status === 'goal' &&
          w.childShareMnt !== null &&
          w.childShareMnt <= w1.available,
      ),
    ).toBe(true);

    // Одны нийлбэр star_transactions-тэй таарна
    const c1StarSum = snapshot.starTransactions
      .filter((s) => s.childId === child1.id)
      .reduce((sum, s) => sum + s.deltaStars, 0);
    expect(child1.totalStars).toBe(c1StarSum);
  });

  it('PIN шалгалт, idempotency болон «Өгөгдлийг дахин үүсгэх» тусгаарлалт ажиллана', async () => {
    const adapter = new MockDataAdapter('test_demo_reset');
    const before = await adapter.getSnapshot();
    const child1 = before.children[0];
    const owner = before.members[0];

    // PIN hash клиент snapshot-д ил гарахгүй
    expect('pinHashesByChildId' in before).toBe(false);

    // Зөв ПИН (2580) ба буруу ПИН шалгах
    const okPin = await adapter.verifyChildPin(child1.id, '2580');
    expect(okPin.success).toBe(true);
    const badPin = await adapter.verifyChildPin(child1.id, '9876');
    expect(badPin.success).toBe(false);

    // Idempotent үйлдэл давтагдахад давхар бичилт үүсгэхгүй
    const txBefore = before.walletTx.length;
    await adapter.adjustWallet({
      actorId: owner.userId,
      childId: child1.id,
      amountMnt: 100,
      note: 'Туршилтын залруулга',
      idempotencyKey: 'idem_adj_1',
    });
    await adapter.adjustWallet({
      actorId: owner.userId,
      childId: child1.id,
      amountMnt: 100,
      note: 'Туршилтын залруулга',
      idempotencyKey: 'idem_adj_1',
    });
    const afterAdj = await adapter.getSnapshot();
    expect(afterAdj.walletTx.length).toBe(txBefore + 1);

    // Өгөгдлийг дахин үүсгэхэд анхны төлөвт орно
    const reset = await adapter.resetDemoData();
    expect(reset.walletTx.length).toBe(txBefore);
  });
});
