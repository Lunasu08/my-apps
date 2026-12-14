import { describe, expect, it, vi } from 'vitest';
import { MockDataAdapter } from '@/src/data/MockDataAdapter';
import {
  getDateKeyUB,
  getDisputeHoursRemaining,
  hasWeeklyCashRequestUsed,
  isCashRequestAllowedOnWeekday,
  isWithinDisputeWindow,
} from '@/src/domain';

describe('Гэрийн Баатар — §6 Хэтэвч ба мөнгө авах хүсэлт (Алхам 6)', () => {
  it('Тогтоосон гараг (Бямба) болон Туршилтын горимын Бямба товч шалгах', async () => {
    // 2026-12-04 бол Баасан гараг (ISO 5), 2026-12-05 бол Бямба (ISO 6)
    expect(isCashRequestAllowedOnWeekday('2026-12-04', 6, false)).toBe(false);
    expect(isCashRequestAllowedOnWeekday('2026-12-04', 6, true)).toBe(true);
    expect(isCashRequestAllowedOnWeekday('2026-12-05', 6, false)).toBe(true);

    // Системийн цагийг Баасан гарагт (2026-12-04) тохируулъя
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-04T06:00:00Z'));
      const adapter = new MockDataAdapter('test_wallet_weekday');

      // Бямба горим идэвхгүй тул Анужингийн нээлттэй хүсэлтийг цуцалсан ч Баасан гарагт хүсэлт өгч чадахгүй
      await adapter.cancelCashRequest({
        actorId: 'demo_child_anujin',
        cashRequestId: 'demo_cash_req_pending',
        idempotencyKey: 'cancel_anujin_1',
      });

      await expect(
        adapter.requestCash({
          childId: 'demo_child_anujin',
          amountMnt: 1000,
          purposeCode: 'pocket_money',
          reason: 'Амралтын мөнгө',
          idempotencyKey: 'req_friday_fail',
        }),
      ).rejects.toThrow();

      // Туршилтын горимд Бямба гэж үзэх товчийг асаахад хүсэлт амжилттай болно
      const snapAfterSat = await adapter.setDemoSaturdayMode(true);
      expect(snapAfterSat.family.demoSimulateSaturday).toBe(true);

      const created = await adapter.requestCash({
        childId: 'demo_child_anujin',
        amountMnt: 1000,
        purposeCode: 'pocket_money',
        reason: 'Бямба горимын туршилт',
        idempotencyKey: 'req_sat_ok',
      });
      expect(created.status).toBe('pending');
      expect(created.amountMnt).toBe(1000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('7 хоногт 1 удаагийн хязгаар (цуцалсан/татгалзсан тоологдохгүй) ба зориулалт заавал', async () => {
    expect(
      hasWeeklyCashRequestUsed(
        [{ status: 'cancelled', requestedDateKeyUB: '2026-12-05' }],
        '2026-12-05',
      ),
    ).toBe(false);
    expect(
      hasWeeklyCashRequestUsed(
        [{ status: 'declined', requestedDateKeyUB: '2026-12-04' }],
        '2026-12-05',
      ),
    ).toBe(false);
    expect(
      hasWeeklyCashRequestUsed(
        [{ status: 'pending', requestedDateKeyUB: '2026-12-01' }],
        '2026-12-05',
      ),
    ).toBe(true);
    expect(
      hasWeeklyCashRequestUsed(
        [{ status: 'received', requestedDateKeyUB: '2026-11-28' }],
        '2026-12-05',
      ),
    ).toBe(false);

    const adapter = new MockDataAdapter('test_wallet_weekly_purpose');
    await adapter.setDemoSaturdayMode(true);
    await adapter.cancelCashRequest({
      actorId: 'demo_child_anujin',
      cashRequestId: 'demo_cash_req_pending',
      idempotencyKey: 'cancel_for_weekly',
    });

    // Зориулалт хоосон бол алдаа өгнө
    await expect(
      adapter.requestCash({
        childId: 'demo_child_anujin',
        amountMnt: 1000,
        purposeCode: '',
        reason: 'Тайлбар',
        idempotencyKey: 'missing_purpose',
      }),
    ).rejects.toThrow();

    // Эхний хүсэлт амжилттай (demo_cash_req_paid нь 8 хоногийн өмнө тул 7 хоногийн цонхонд орохгүй)
    const firstReq = await adapter.requestCash({
      childId: 'demo_child_anujin',
      amountMnt: 1200,
      purposeCode: 'school_supplies',
      reason: 'Дэвтэр авах',
      idempotencyKey: 'weekly_first_ok',
    });
    expect(firstReq.status).toBe('pending');

    // Эцэг эх зөвшөөрөөд мөнгө өгсний дараа тэр долоо хоногт 2 дахь хүсэлт гаргаж болохгүй
    await adapter.approveCashRequest({
      actorId: 'demo_user_owner',
      cashRequestId: firstReq.id,
      idempotencyKey: 'app_weekly_1',
    });
    await adapter.markCashPaid({
      actorId: 'demo_user_owner',
      cashRequestId: firstReq.id,
      payoutChannel: 'bank',
      idempotencyKey: 'paid_weekly_1',
    });

    await expect(
      adapter.requestCash({
        childId: 'demo_child_anujin',
        amountMnt: 500,
        purposeCode: 'pocket_money',
        reason: 'Дахин хүсэлт',
        idempotencyKey: 'weekly_second_fail',
      }),
    ).rejects.toThrow();
  });

  it('Хүсэлтийн бүх төлөв (approve → markPaid [cash/bank] → received, decline, disputed → resolved refund)', async () => {
    const adapter = new MockDataAdapter('test_wallet_lifecycle');

    // 1. Тэмүүлэн дээрх зөвшөөрөгдсөн хүсэлтийг (1,500₮) Бэлнээр өгсөн болгож батлах
    const paidReq = await adapter.markCashPaid({
      actorId: 'demo_user_grandma',
      cashRequestId: 'demo_cash_req_approved',
      payoutChannel: 'cash',
      idempotencyKey: 'pay_tem_approved',
    });
    expect(paidReq.status).toBe('paid');
    expect(paidReq.payoutChannel).toBe('cash');

    const wAfterPay = await adapter.getChildWalletSummary('demo_child_temuulen');
    expect(wAfterPay.balance).toBe(8500); // 10,000 - 1,500
    expect(wAfterPay.reserved).toBe(0);
    expect(wAfterPay.available).toBe(8500);

    const confirmedReq = await adapter.confirmCashReceived(
      'demo_child_temuulen',
      paidReq.id,
    );
    expect(confirmedReq.status).toBe('received');

    // 2. Тэмүүлэн дээрх маргаантай хүсэлтийг (demo_cash_req_disputed) буцаан олголтоор шийдэх
    const snapBeforeResolve = await adapter.getSnapshot();
    const disputedBefore = snapBeforeResolve.cashRequests.find(
      (r) => r.id === 'demo_cash_req_disputed',
    )!;
    const resolvedRefund = await adapter.resolveCashDispute({
      actorId: 'demo_user_owner',
      cashRequestId: 'demo_cash_req_disputed',
      resolutionType: 'refund_adjustment',
      note: 'Шилжүүлэг хийгдээгүй байсан тул буцаан олгосон',
      idempotencyKey: 'resolve_refund_1',
    });
    expect(resolvedRefund.status).toBe('resolved');
    expect(resolvedRefund.resolutionType).toBe('refund_adjustment');

    const wAfterRefund = await adapter.getChildWalletSummary('demo_child_temuulen');
    expect(wAfterRefund.balance).toBe(8500 + disputedBefore.amountMnt);

    // 3. Анужингийн хүлээгдэж буй хүсэлтийг шалтгаантай татгалзах
    await expect(
      adapter.declineCashRequest({
        actorId: 'demo_user_owner',
        cashRequestId: 'demo_cash_req_pending',
        note: '',
        idempotencyKey: 'dec_empty',
      }),
    ).rejects.toThrow();

    const declined = await adapter.declineCashRequest({
      actorId: 'demo_user_owner',
      cashRequestId: 'demo_cash_req_pending',
      note: 'Өнөөдөр бэлэн мөнгөгүй тул маргааш болъё',
      idempotencyKey: 'dec_ok',
    });
    expect(declined.status).toBe('declined');
  });

  it('72 цагийн маргааны цонх ба Хүүхдийн «Аваагүй» мэдэгдэл', async () => {
    const now = new Date('2026-12-09T12:00:00Z');
    const paid20HoursAgo = '2026-12-08T16:00:00Z';
    const paid80HoursAgo = '2026-12-06T04:00:00Z';

    expect(isWithinDisputeWindow(paid20HoursAgo, now)).toBe(true);
    expect(getDisputeHoursRemaining(paid20HoursAgo, now)).toBe(52);
    expect(isWithinDisputeWindow(paid80HoursAgo, now)).toBe(false);
    expect(getDisputeHoursRemaining(paid80HoursAgo, now)).toBe(0);

    const adapter = new MockDataAdapter('test_wallet_dispute_72h');
    // Анужингийн өчигдөр өгсөн хүсэлт 72 цагийн дотор байгаа тул маргаан үүсгэж болно
    const disputed = await adapter.disputeCash(
      'demo_child_anujin',
      'demo_cash_req_paid',
      'Ааваас мөнгөө аваагүй байна',
    );
    expect(disputed.status).toBe('disputed');

    // Эцэг эх «Мөнгө өгсөн нь үнэн» гэж шийдвэл нэмэлт залруулгын гүйлгээ үүсэхгүй
    const beforeSummary = await adapter.getChildWalletSummary('demo_child_anujin');
    const resolvedPaid = await adapter.resolveCashDispute({
      actorId: 'demo_user_owner',
      cashRequestId: disputed.id,
      resolutionType: 'confirmed_paid',
      note: 'Гэр бүлээрээ хамт тооцоолж баталгаажуулав',
      idempotencyKey: 'res_paid_1',
    });
    expect(resolvedPaid.status).toBe('resolved');
    const afterSummary = await adapter.getChildWalletSummary('demo_child_anujin');
    expect(afterSummary.balance).toBe(beforeSummary.balance);
  });

  it('Одоо өгөх (payCashNow), хэтэвчний залруулга (сөрөг үлдэгдэл хориглоно) ба Viewer эрх', async () => {
    const adapter = new MockDataAdapter('test_wallet_paynow_adjust');

    // Viewer ямар ч санхүүгийн бичилт хийж чадахгүй
    await expect(
      adapter.payCashNow({
        actorId: 'demo_user_viewer',
        childId: 'demo_child_anujin',
        amountMnt: 500,
        purposeCode: 'snacks_treat',
        reason: 'Тайлбар',
        payoutChannel: 'cash',
        idempotencyKey: 'viewer_paynow',
      }),
    ).rejects.toThrow();

    await expect(
      adapter.adjustWallet({
        actorId: 'demo_user_viewer',
        childId: 'demo_child_anujin',
        amountMnt: 500,
        note: 'Viewer оролдлого',
        idempotencyKey: 'viewer_adjust',
      }),
    ).rejects.toThrow();

    // Одоо өгөх (банкаар 1,500₮)
    const instantReq = await adapter.payCashNow({
      actorId: 'demo_user_owner',
      childId: 'demo_child_anujin',
      amountMnt: 1500,
      purposeCode: 'snacks_treat',
      reason: 'Амралтын зайрмаг',
      payoutChannel: 'bank',
      idempotencyKey: 'pay_now_bank_1',
    });
    expect(instantReq.status).toBe('paid');
    expect(instantReq.method).toBe('instant_handover');
    expect(instantReq.payoutChannel).toBe('bank');

    // Анужингийн үлдэгдэл 8,500 - 1,500 = 7,000₮ болно
    const wAfterInstant = await adapter.getChildWalletSummary('demo_child_anujin');
    expect(wAfterInstant.balance).toBe(7000);

    // Залруулгын шалтгаан хоосон бол хориглоно
    await expect(
      adapter.adjustWallet({
        actorId: 'demo_user_owner',
        childId: 'demo_child_anujin',
        amountMnt: 500,
        note: '   ',
        idempotencyKey: 'adj_empty_note',
      }),
    ).rejects.toThrow();

    // Сөрөг үлдэгдэл үүсгэх (-7,500₮) залруулга хориглоно
    await expect(
      adapter.adjustWallet({
        actorId: 'demo_user_owner',
        childId: 'demo_child_anujin',
        amountMnt: -7500,
        note: 'Хэт их хасах',
        idempotencyKey: 'adj_neg_fail',
      }),
    ).rejects.toThrow();

    // Хүчинтэй +500₮ залруулга
    const adjTx = await adapter.adjustWallet({
      actorId: 'demo_user_owner',
      childId: 'demo_child_anujin',
      amountMnt: 500,
      note: 'Тусламжийн нэмэлт урамшуулал',
      idempotencyKey: 'adj_ok_500',
    });
    expect(adjTx.type).toBe('adjustment');
    expect(adjTx.amountMnt).toBe(500);

    const wFinal = await adapter.getChildWalletSummary('demo_child_anujin');
    expect(wFinal.balance).toBe(7500);
    expect(getDateKeyUB(adjTx.createdAt)).toBe(getDateKeyUB(new Date()));
  });
});
