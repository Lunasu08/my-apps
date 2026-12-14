import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { mn } from '@/src/i18n/mn';
import { MockDataAdapter } from '@/src/data/MockDataAdapter';
import {
  buildParentReportSummary,
  getDateKeyUB,
  getReportDateRange,
} from '@/src/domain';
import { filterNotificationsForRecipient } from '@/src/components/ui/NotificationsDrawer';

function flattenStringLeaves(
  obj: unknown,
  prefix = '',
  skipPaths = new Set<string>(['time.timezone']),
): Array<{ path: string; value: string }> {
  if (skipPaths.has(prefix)) return [];
  if (typeof obj === 'string') {
    return [{ path: prefix, value: obj }];
  }
  if (Array.isArray(obj)) {
    return obj.flatMap((item, idx) =>
      flattenStringLeaves(item, `${prefix}[${idx}]`, skipPaths),
    );
  }
  if (obj && typeof obj === 'object') {
    return Object.entries(obj).flatMap(([k, v]) =>
      flattenStringLeaves(v, prefix ? `${prefix}.${k}` : k, skipPaths),
    );
  }
  return [];
}

function walkFiles(dir: string, ext: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, ext));
    } else if (entry.name.endsWith(ext)) {
      results.push(full);
    }
  }
  return results;
}

describe('§3 ба §10: Тайлан, мэдэгдэл, тохиргоо ба хэлний шалгалт (Алхам 9)', () => {
  it('Тайлан өдөр, 7 хоног, сараар болон зориулалтаар тооцож, хүүхдүүдийг эрэмбэлэхгүй', async () => {
    const adapter = new MockDataAdapter('test_reports_summary');
    const snapshot = await adapter.getSnapshot();

    const dayRange = getReportDateRange('day', '2026-12-09T12:00:00Z');
    expect(dayRange.startDateKey).toBe('2026-12-09');
    expect(dayRange.endDateKey).toBe('2026-12-09');

    const weekRange = getReportDateRange('week', '2026-12-09T12:00:00Z');
    expect(weekRange.startDateKey).toBe('2026-12-03');
    expect(weekRange.endDateKey).toBe('2026-12-09');

    const monthRange = getReportDateRange('month', '2026-12-09T12:00:00Z');
    expect(monthRange.startDateKey).toBe('2026-11-10');
    expect(monthRange.endDateKey).toBe('2026-12-09');

    const summary = buildParentReportSummary({
      snapshot,
      period: 'month',
      childId: 'all',
      purposesCatalog: snapshot.family.cashPurposes,
    });

    expect(summary.byChild).toHaveLength(snapshot.children.length);
    // Хүүхдийн анхны дарааллыг хадгална (оноо/мөнгөөр эрэмбэлэхгүй)
    expect(summary.byChild.map((r) => r.childId)).toEqual(
      snapshot.children.map((c) => c.id),
    );
    expect('rank' in summary.byChild[0]).toBe(false);
    expect(summary.totals.approvedTasksCount).toBe(
      summary.byChild.reduce((sum, r) => sum + r.approvedTasksCount, 0),
    );
    expect(summary.byPurpose.length).toBeGreaterThan(0);
    for (const p of summary.byPurpose) {
      expect(p.requestCount).toBeGreaterThan(0);
      expect(p.totalRequestedMnt).toBeGreaterThan(0);
    }

    const singleChildSummary = buildParentReportSummary({
      snapshot,
      period: 'week',
      childId: snapshot.children[0].id,
      purposesCatalog: snapshot.family.cashPurposes,
    });
    expect(singleChildSummary.byChild).toHaveLength(1);
    expect(singleChildSummary.byChild[0].childId).toBe(snapshot.children[0].id);
  });

  it('1 онооны ханш өөрчлөхөд өнөөдрийн үнэлгээнд нөлөөлөхгүй бөгөөд маргаашаас хүчинтэй хадгалагдана', async () => {
    const adapter = new MockDataAdapter('test_settings_point_rate');
    const initial = await adapter.getSnapshot();
    const owner = initial.members.find((m) => m.role === 'owner')!;
    const guardian = initial.members.find((m) => m.role === 'guardian')!;
    const child = initial.children[0];
    const todayUB = getDateKeyUB(new Date());
    const assignedTaskIds = new Set(
      initial.taskAssignments
        .filter((a) => a.childId === child.id)
        .map((a) => a.taskId),
    );
    const task = initial.tasks.find((t) => {
      if (!t.isActive || !assignedTaskIds.has(t.id)) return false;
      const usedToday = initial.submissions.filter(
        (s) =>
          s.childId === child.id &&
          s.taskId === t.id &&
          s.taskDate === todayUB &&
          (s.status === 'pending' || s.status === 'approved'),
      ).length;
      return usedToday < t.maxPerDay;
    })!;
    const oldRate = initial.family.pointValueMnt;

    // Туслагч онооны ханш өөрчлөх эрхгүй
    await expect(
      adapter.setFamilyPointRate({
        actorId: guardian.userId,
        newRateMnt: 800,
        note: 'Зөвшөөрөлгүй оролдлого',
        idempotencyKey: 'rate_guardian_fail',
      }),
    ).rejects.toThrow();

    // Эзэмшигч ханшийг 700₮ болгоно
    const entry = await adapter.setFamilyPointRate({
      actorId: owner.userId,
      newRateMnt: 700,
      note: 'Хичээлийн улирлын урамшуулал',
      idempotencyKey: 'rate_owner_ok',
    });

    expect(entry.previousRateMnt).toBe(oldRate);
    expect(entry.newRateMnt).toBe(700);
    expect(entry.effectiveFromDate > todayUB).toBe(true);

    const afterRate = await adapter.getSnapshot();
    expect(afterRate.family.pointValueMnt).toBe(oldRate);

    // Өнөөдрийн илгээлт ба үнэлгээ хуучин ханшаар бодогдоно
    const sub = await adapter.submitTask({
      childId: child.id,
      taskId: task.id,
      taskDate: todayUB,
      photoUrls: task.requiresPhoto ? ['data:image/jpeg;base64,abc'] : [],
      idempotencyKey: 'sub_old_rate_today',
    });
    const reviewed = await adapter.reviewSubmission({
      actorId: owner.userId,
      submissionId: sub.id,
      rating: 'good',
      feedback: 'Сайн байна',
      idempotencyKey: 'rev_old_rate_today',
    });

    expect(reviewed.pointValueMntSnapshot).toBe(oldRate);
    expect(reviewed.awardedMnt).toBe(reviewed.awardedPoints * oldRate);
  });

  it('Эзэмшигч тохиргоо, зориулалт, эрхийн жагсаалт болон идэвхтэй хүслийн дээд тоог шинэчилж чадна', async () => {
    const adapter = new MockDataAdapter('test_settings_rules');
    const snap0 = await adapter.getSnapshot();
    const owner = snap0.members.find((m) => m.role === 'owner')!;
    const guardian = snap0.members.find((m) => m.role === 'guardian')!;
    const child = snap0.children[1];

    await expect(
      adapter.updateFamilySettings({
        actorId: guardian.userId,
        recordMultiplier: 1,
        cashRequestWeekday: 5,
        maxActiveWishes: 2,
        photoRetentionDays: 30,
        cashPurposes: snap0.family.cashPurposes,
        nonCashRewardOptions: snap0.family.nonCashRewardOptions,
        idempotencyKey: 'settings_guardian_fail',
      }),
    ).rejects.toThrow();

    const updatedFamily = await adapter.updateFamilySettings({
      actorId: owner.userId,
      recordMultiplier: 1,
      cashRequestWeekday: 5,
      maxActiveWishes: 1,
      photoRetentionDays: 45,
      cashPurposes: [
        ...snap0.family.cashPurposes,
        { code: 'art_class', label: 'Зургийн дугуйлан', icon: 'tag' },
      ],
      nonCashRewardOptions: [
        ...snap0.family.nonCashRewardOptions,
        {
          code: 'extra_story',
          label: 'Нэмэлт үлгэрийн цаг',
          description: 'Орой унтахын өмнө нэмэлт ном унших',
          icon: 'sparkles',
        },
      ],
      idempotencyKey: 'settings_owner_ok',
    });

    expect(updatedFamily.recordMultiplier).toBe(1);
    expect(updatedFamily.cashRequestWeekday).toBe(5);
    expect(updatedFamily.maxActiveWishes).toBe(1);
    expect(updatedFamily.photoRetentionDays).toBe(45);
    expect(
      updatedFamily.cashPurposes.some((p) => p.code === 'art_class'),
    ).toBe(true);
    expect(
      updatedFamily.nonCashRewardOptions.some((r) => r.code === 'extra_story'),
    ).toBe(true);

    // Идэвхтэй хүслийн дээд тоо 1 болсон тул нэмэлт хүсэлт зөвшөөрөгдөхгүй
    const activeWishesForChild = snap0.wishes.filter(
      (w) =>
        w.childId === child.id &&
        w.status !== 'delivered' &&
        w.status !== 'rejected' &&
        w.status !== 'deleted',
    );
    if (activeWishesForChild.length === 0) {
      await adapter.createWish({
        childId: child.id,
        title: 'Эхний хүсэл',
        description: 'Туршилт',
      });
    }

    await expect(
      adapter.createWish({
        childId: child.id,
        title: 'Хэтэрсэн хүсэл',
        description: 'Хязгаарт хүрсэн байх ёстой',
      }),
    ).rejects.toThrow();
  });

  it('Эзэмшигч гэр бүлийн гишүүн нэмэх, эрх өөрчлөх, хасах ба ПИН-ээр шалгах ажиллана', async () => {
    const adapter = new MockDataAdapter('test_settings_members');
    const snap0 = await adapter.getSnapshot();
    const owner = snap0.members.find((m) => m.role === 'owner')!;
    const guardian = snap0.members.find((m) => m.role === 'guardian')!;

    await expect(
      adapter.addFamilyMember({
        actorId: guardian.userId,
        displayName: 'Өвөө',
        email: 'uvuu@ger.mn',
        relationshipLabel: 'Өвөө',
        role: 'viewer',
        pin: '112233',
        idempotencyKey: 'add_member_fail',
      }),
    ).rejects.toThrow();

    const added = await adapter.addFamilyMember({
      actorId: owner.userId,
      displayName: 'Цэцэгмаа (Эгч)',
      email: 'tsetseg@ger.mn',
      relationshipLabel: 'Эгч',
      role: 'viewer',
      pin: '112233',
      idempotencyKey: 'add_member_ok',
    });

    expect(added.role).toBe('viewer');
    const pinCheck = await adapter.verifyParentPin(added.userId, '112233');
    expect(pinCheck.success).toBe(true);

    const promoted = await adapter.updateFamilyMemberRole({
      actorId: owner.userId,
      memberId: added.id,
      role: 'guardian',
      idempotencyKey: 'promote_member_ok',
    });
    expect(promoted.role).toBe('guardian');

    await adapter.removeFamilyMember({
      actorId: owner.userId,
      memberId: added.id,
      idempotencyKey: 'remove_member_ok',
    });
    const afterRemove = await adapter.getSnapshot();
    expect(afterRemove.members.some((m) => m.id === added.id)).toBe(false);

    // Эзэмшигчийг хасах боломжгүй
    await expect(
      adapter.removeFamilyMember({
        actorId: owner.userId,
        memberId: owner.id,
        idempotencyKey: 'remove_owner_fail',
      }),
    ).rejects.toThrow();
  });

  it('Мэдэгдлийн жагсаалт эцэг эх ба хүүхдээр тусгаарлагдаж уншсан төлөвт шилжинэ', async () => {
    const adapter = new MockDataAdapter('test_notifications_scope');
    const snap0 = await adapter.getSnapshot();
    const child1 = snap0.children[0];

    const parentNotifications = filterNotificationsForRecipient(
      snap0.notifications,
      'parent',
    );
    const childNotifications = filterNotificationsForRecipient(
      snap0.notifications,
      'child',
      child1.id,
    );

    expect(parentNotifications.some((n) => !n.isRead)).toBe(true);
    expect(childNotifications.some((n) => !n.isRead)).toBe(true);

    // Эцэг эхийн бүх мэдэгдлийг уншсан болгоход хүүхдийн уншаагүй мэдэгдэл хэвээр үлдэнэ
    await adapter.markAllNotificationsRead({ recipientRole: 'parent' });
    const snap1 = await adapter.getSnapshot();

    const parentUnreadAfter = filterNotificationsForRecipient(
      snap1.notifications,
      'parent',
    ).filter((n) => !n.isRead);
    const childUnreadAfterParentMark = filterNotificationsForRecipient(
      snap1.notifications,
      'child',
      child1.id,
    ).filter((n) => !n.isRead);

    expect(parentUnreadAfter).toHaveLength(0);
    expect(childUnreadAfterParentMark.length).toBeGreaterThan(0);

    // Хүүхдийн бүх мэдэгдлийг уншсан болгоно
    await adapter.markAllNotificationsRead({
      recipientRole: 'child',
      childId: child1.id,
    });
    const snap2 = await adapter.getSnapshot();
    const childUnreadAfter = filterNotificationsForRecipient(
      snap2.notifications,
      'child',
      child1.id,
    ).filter((n) => !n.isRead);
    expect(childUnreadAfter).toHaveLength(0);
  });

  it('§15.48–49: Хэрэглэгчид харагдах бичвэр (mn.ts) болон дэлгэцийн бүх JSX бичвэрт латин үсэг байхгүй', () => {
    const leaves = flattenStringLeaves(mn);
    const latinWordsInMn: string[] = [];

    for (const item of leaves) {
      const stripped = item.value.replace(/\{[a-zA-Z]+\}/g, '');
      if (/[A-Za-z]/.test(stripped)) {
        latinWordsInMn.push(`${item.path}: ${item.value}`);
      }
    }

    expect(latinWordsInMn).toEqual([]);

    // Бүх React компонент файлуудад шууд бичсэн англи UI текст байгаа эсэхийг шалгана
    const tsxFiles = [
      path.resolve(process.cwd(), 'src/App.tsx'),
      ...walkFiles(path.resolve(process.cwd(), 'src/components'), '.tsx'),
      ...walkFiles(path.resolve(process.cwd(), 'src/layouts'), '.tsx'),
    ];

    const suspiciousLines: string[] = [];
    const jsxTextRegex = />\s*([A-Za-z][A-Za-z0-9\s,&'-]{2,})\s*</g;
    for (const filePath of tsxFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      for (const match of content.matchAll(jsxTextRegex)) {
        suspiciousLines.push(`${path.basename(filePath)}: "${match[1]}"`);
      }
    }

    expect(suspiciousLines).toEqual([]);
  });
});
