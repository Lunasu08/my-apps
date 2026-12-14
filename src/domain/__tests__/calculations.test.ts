import { describe, expect, it } from 'vitest';
import {
  addDaysToDateKey,
  calculateChildWishShare,
  calculateDailyBaseEarnings,
  calculateDailyClosing,
  calculateLevelFromStars,
  calculatePointEvaluation,
  calculateRatingReward,
  calculateWalletSummary,
  calculateWishSavingsProjection,
  getDateKeyUB,
  getEffectivePointRateForDate,
  getLevelProgress,
  getLevelThreshold,
  schedulePointRateFromTomorrow,
  validateCashRequestAmount,
  validateWalletAdjustment,
} from '../index';

describe('Гэрийн Баатар — Тооцооллын цэвэр функцүүд (Алхам 2)', () => {
  describe('Тест 1: Үнэлгээний оноо ба хөлс (§4)', () => {
    it('⭐⭐⭐ ceil(p*3/2), ⭐⭐ p, ⭐ ceil(p/2), Дахин хийх/Татгалзсан = 0', () => {
      // Тэгш тоо p = 100
      expect(calculateRatingReward(100, 'excellent')).toEqual({
        rating: 'excellent',
        awardedMnt: 150,
        stars: 3,
        points: 3,
      });
      expect(calculateRatingReward(100, 'good')).toEqual({
        rating: 'good',
        awardedMnt: 100,
        stars: 2,
        points: 2,
      });
      expect(calculateRatingReward(100, 'average')).toEqual({
        rating: 'average',
        awardedMnt: 50,
        stars: 1,
        points: 1,
      });

      // Сондгой тоо p = 101 -> ceil шалгах
      expect(calculateRatingReward(101, 'excellent').awardedMnt).toBe(152);
      expect(calculateRatingReward(101, 'good').awardedMnt).toBe(101);
      expect(calculateRatingReward(101, 'average').awardedMnt).toBe(51);

      // Дахин хийх ба Татгалзсан
      expect(calculateRatingReward(100, 'redo')).toEqual({
        rating: 'redo',
        awardedMnt: 0,
        stars: 0,
        points: 0,
      });
      expect(calculateRatingReward(100, 'rejected')).toEqual({
        rating: 'rejected',
        awardedMnt: 0,
        stars: 0,
        points: 0,
      });
    });

    it('1 онооны ханш 500₮ ба 700₮ үеийн үнэлгээ, 0–2,000₮ мөнгөн урамшуулал', () => {
      expect(calculatePointEvaluation('excellent', 500).awardedMnt).toBe(1500);
      expect(calculatePointEvaluation('good', 500).awardedMnt).toBe(1000);
      expect(calculatePointEvaluation('average', 500).awardedMnt).toBe(500);

      expect(calculatePointEvaluation('excellent', 700, 300)).toMatchObject({
        awardedPoints: 3,
        pointValueMntSnapshot: 700,
        awardedMnt: 2100,
        bonusMnt: 300,
        totalMnt: 2400,
        stars: 3,
      });
      expect(calculatePointEvaluation('redo', 700, 500).totalMnt).toBe(0);
    });
  });

  describe('Тест 6–8: Өдрийн орлого, рекорд, ×2 үржвэр ба 0₮ хаалт (§5)', () => {
    it('Тест 6: Рекорд давсан өдөр ×2 хөлс, рекордод ×2-оос өмнөх дүн хадгална', () => {
      const closing = calculateDailyClosing({
        baseMnt: 121,
        previousBestMnt: 120,
      });
      expect(closing).toEqual({
        baseMnt: 121,
        previousBestMnt: 120,
        newBestMnt: 121,
        isRecord: true,
        isFirstRecord: false,
        multiplier: 2,
        amountMnt: 242,
        shouldCreateWalletTx: true,
      });
    });

    it('Тест 7: Рекордтой тэнцүү эсвэл бага өдөр ×1, рекорд өөрчлөгдөхгүй', () => {
      expect(
        calculateDailyClosing({ baseMnt: 135, previousBestMnt: 135 }),
      ).toEqual({
        baseMnt: 135,
        previousBestMnt: 135,
        newBestMnt: 135,
        isRecord: false,
        isFirstRecord: false,
        multiplier: 1,
        amountMnt: 135,
        shouldCreateWalletTx: true,
      });

      expect(
        calculateDailyClosing({ baseMnt: 90, previousBestMnt: 135 }),
      ).toEqual({
        baseMnt: 90,
        previousBestMnt: 135,
        newBestMnt: 135,
        isRecord: false,
        isFirstRecord: false,
        multiplier: 1,
        amountMnt: 90,
        shouldCreateWalletTx: true,
      });
    });

    it('Тест 8: Эхний эерэг өдөр ×1; 0₮ өдөр рекорд үүсгэхгүй бөгөөд гүйлгээ үүсэхгүй', () => {
      // Эхний өдөр 60₮ -> 60₮ (×1)
      expect(
        calculateDailyClosing({ baseMnt: 60, previousBestMnt: 0 }),
      ).toEqual({
        baseMnt: 60,
        previousBestMnt: 0,
        newBestMnt: 60,
        isRecord: true,
        isFirstRecord: true,
        multiplier: 1,
        amountMnt: 60,
        shouldCreateWalletTx: true,
      });

      // 0₮ өдөр -> рекорд болохгүй, wallet tx үүсэхгүй
      expect(
        calculateDailyClosing({ baseMnt: 0, previousBestMnt: 0 }),
      ).toEqual({
        baseMnt: 0,
        previousBestMnt: 0,
        newBestMnt: 0,
        isRecord: false,
        isFirstRecord: false,
        multiplier: 1,
        amountMnt: 0,
        shouldCreateWalletTx: false,
      });

      // Зөвхөн батлагдсан илгээлт болон мөнгөн урамшуулал суурь орлогод орно
      const base = calculateDailyBaseEarnings([
        { status: 'approved', awardedMnt: 1000, bonusMnt: 500 },
        { status: 'pending', awardedMnt: 1500 },
        { status: 'redo', awardedMnt: 1000 },
      ]);
      expect(base).toBe(1500);
    });
  });

  describe('Тест 13: Хэтэвчний үлдэгдэл, түгжигдсэн ба ашиглах боломжтой дүн (§6)', () => {
    it('Гүйлгээний нийлбэр, зөвшөөрсөн хүсэлт ба хүсэлт гаргасан хүслийн түгжээ зөв бодогдоно', () => {
      const summary = calculateWalletSummary(
        [
          { type: 'day_earning', amountMnt: 3000 },
          { type: 'day_earning', amountMnt: 2000 },
          { type: 'cash_out', amountMnt: -1000 },
          { type: 'wish_purchase', amountMnt: -500 },
          { type: 'adjustment', amountMnt: 200 },
        ],
        [
          { status: 'pending', amountMnt: 800 }, // Түгжихгүй
          { status: 'approved', amountMnt: 1200 }, // Түгжинэ
          { status: 'paid', amountMnt: 1000 }, // Чөлөөлөгдсөн
        ],
        [
          { status: 'goal', childShareMnt: 2500 }, // Түгжихгүй
          { status: 'requested', childShareMnt: 700 }, // Түгжинэ
        ],
      );

      expect(summary).toEqual({
        totalEarned: 5000,
        totalCashedOut: 1000,
        totalWishSpent: 500,
        balance: 3700,
        reserved: 1900,
        available: 1800,
      });

      expect(validateCashRequestAmount(1800, summary.available, false)).toEqual({
        valid: true,
      });
      expect(validateCashRequestAmount(1801, summary.available, false)).toEqual({
        valid: false,
        reason: 'exceeds_available_balance',
      });
      expect(validateCashRequestAmount(500, summary.available, true)).toEqual({
        valid: false,
        reason: 'open_request_exists',
      });

      expect(validateWalletAdjustment(3700, -3701, 'Алдаа засах')).toEqual({
        valid: false,
        reason: 'negative_balance_forbidden',
      });
      expect(validateWalletAdjustment(3700, 100, '')).toEqual({
        valid: false,
        reason: 'note_required',
      });
    });
  });

  describe('Тест 29, 31, 32: Хүслийн тооцоо (§7)', () => {
    it('Тест 29: 0%, 30%, 100% эцэг эхийн хувьтай хүүхдийн төлөх дүн зөв бодогдоно', () => {
      expect(calculateChildWishShare(1000, 0)).toEqual({
        priceMnt: 1000,
        parentSharePct: 0,
        parentShareMnt: 0,
        childShareMnt: 1000,
        requiresWalletTx: true,
      });

      expect(calculateChildWishShare(1000, 30)).toEqual({
        priceMnt: 1000,
        parentSharePct: 30,
        parentShareMnt: 300,
        childShareMnt: 700,
        requiresWalletTx: true,
      });

      // Бутархай дээр дээш бүхэлтгэх (ceil)
      expect(calculateChildWishShare(101, 30)).toEqual({
        priceMnt: 101,
        parentSharePct: 30,
        parentShareMnt: 30,
        childShareMnt: 71,
        requiresWalletTx: true,
      });

      // 100% эцэг эхийн хувь -> хүүхдийн төлөх дүн 0₮, гүйлгээ шаардахгүй
      expect(calculateChildWishShare(5000, 100)).toEqual({
        priceMnt: 5000,
        parentSharePct: 100,
        parentShareMnt: 5000,
        childShareMnt: 0,
        requiresWalletTx: false,
      });
    });

    it('Тест 31–32: Дутуу мөнгө, хуримтлалын хувь, ойролцоогоор хэдэн даалгавар/өдөр', () => {
      const projection = calculateWishSavingsProjection({
        priceMnt: 10000,
        parentSharePct: 30, // childShare = 7,000₮
        availableMnt: 2500,
        estimatedTaskRewardMnt: 1000,
        estimatedDailyIncomeMnt: 1500,
      });

      expect(projection).toEqual({
        priceMnt: 10000,
        parentSharePct: 30,
        parentShareMnt: 3000,
        childShareMnt: 7000,
        requiresWalletTx: true,
        savedMnt: 2500,
        remainingMnt: 4500,
        progressPct: 35,
        estimatedTasksNeeded: 5, // ceil(4500 / 1000)
        estimatedDaysNeeded: 3, // ceil(4500 / 1500)
        canRequestNow: false,
      });

      const completedProjection = calculateWishSavingsProjection({
        priceMnt: 10000,
        parentSharePct: 30,
        availableMnt: 9000,
        estimatedTaskRewardMnt: 1000,
        estimatedDailyIncomeMnt: 1500,
      });
      expect(completedProjection.remainingMnt).toBe(0);
      expect(completedProjection.estimatedTasksNeeded).toBe(0);
      expect(completedProjection.estimatedDaysNeeded).toBe(0);
      expect(completedProjection.canRequestNow).toBe(true);
    });
  });

  describe('Тест 50, 53, 54: Түвшний босго 5×L×(L−1) ба 1 онооны үнэ маргаашаас хүчинтэй болох дүрэм', () => {
    it('Тест 50: Түвшний босго 5×L×(L−1) ба түвшин буурахгүй дүрэм (§8)', () => {
      expect(getLevelThreshold(1)).toBe(0);
      expect(getLevelThreshold(2)).toBe(10);
      expect(getLevelThreshold(3)).toBe(30);
      expect(getLevelThreshold(4)).toBe(60);
      expect(getLevelThreshold(50)).toBe(12250);

      expect(calculateLevelFromStars(0)).toBe(1);
      expect(calculateLevelFromStars(9)).toBe(1);
      expect(calculateLevelFromStars(10)).toBe(2);
      expect(calculateLevelFromStars(29)).toBe(2);
      expect(calculateLevelFromStars(30)).toBe(3);

      // Од хасагдсан ч түвшин буурахгүй
      expect(calculateLevelFromStars(5, 3)).toBe(3);

      expect(getLevelProgress(14)).toEqual({
        level: 2,
        totalStars: 14,
        currentLevelThreshold: 10,
        nextLevelThreshold: 30,
        starsToNextLevel: 16,
      });
    });

    it('Тест 53–54: 1 онооны үнэ маргаашаас (Asia/Ulaanbaatar) хүчинтэй болох дүрэм', () => {
      // 2026-12-04 15:30 UTC -> Asia/Ulaanbaatar 2026-12-04 23:30
      const todayLateUB = '2026-12-04T15:30:00Z';
      expect(getDateKeyUB(todayLateUB)).toBe('2026-12-04');
      expect(addDaysToDateKey('2026-12-04', 1)).toBe('2026-12-05');

      const scheduled = schedulePointRateFromTomorrow(700, todayLateUB);
      expect(scheduled).toEqual({
        rateMnt: 700,
        effectiveFromDate: '2026-12-05',
      });

      const schedule = [
        { rateMnt: 500, effectiveFromDate: '2026-12-01' },
        scheduled,
      ];

      // Өнөөдөр (2026-12-04) хуучин 500₮ ханш үйлчилнэ
      expect(getEffectivePointRateForDate('2026-12-04', schedule)).toBe(500);
      // Маргааш (2026-12-05)-аас шинэ 700₮ ханш хүчинтэй
      expect(getEffectivePointRateForDate('2026-12-05', schedule)).toBe(700);
      expect(getEffectivePointRateForDate('2026-12-10', schedule)).toBe(700);

      // 2026-12-04 16:30 UTC -> Asia/Ulaanbaatar 2026-12-05 00:30 (дараагийн өдөр!)
      const afterMidnightUB = '2026-12-04T16:30:00Z';
      expect(getDateKeyUB(afterMidnightUB)).toBe('2026-12-05');
      expect(schedulePointRateFromTomorrow(800, afterMidnightUB)).toEqual({
        rateMnt: 800,
        effectiveFromDate: '2026-12-06',
      });
    });
  });
});
