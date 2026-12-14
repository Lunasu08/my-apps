import { describe, expect, it } from 'vitest';
import {
  calculateActiveStreakDays,
  countTodaySubmissionsForLimit,
  getIsoWeekdayFromDateKey,
  isTaskScheduledForDate,
} from '@/src/domain/tasks';
import { MockDataAdapter } from '@/src/data/MockDataAdapter';

describe('§4 Даалгаврын давтамж, өдрийн хязгаар, хаагдсан өдөр ба дахин илгээлт', () => {
  it('ISO 1–7 давтамжийн хуваарь болон оноолтын огноог зөв шалгана', () => {
    // 2026-12-04 бол Баасан (ISO 5), 2026-12-05 бол Бямба (ISO 6)
    expect(getIsoWeekdayFromDateKey('2026-12-04')).toBe(5);
    expect(getIsoWeekdayFromDateKey('2026-12-05')).toBe(6);

    const assignment = { assignedDate: '2026-12-01', endDate: null };

    expect(
      isTaskScheduledForDate(
        {
          isActive: true,
          recurrence: 'weekdays',
          selectedWeekdays: [],
          scheduledDate: null,
        },
        assignment,
        '2026-12-04',
      ),
    ).toBe(true);
    expect(
      isTaskScheduledForDate(
        {
          isActive: true,
          recurrence: 'weekdays',
          selectedWeekdays: [],
          scheduledDate: null,
        },
        assignment,
        '2026-12-05',
      ),
    ).toBe(false);

    expect(
      isTaskScheduledForDate(
        {
          isActive: true,
          recurrence: 'selected_days',
          selectedWeekdays: [1, 3, 5],
          scheduledDate: null,
        },
        assignment,
        '2026-12-04',
      ),
    ).toBe(true);
  });

  it('Өдрийн хязгаарт зөвхөн pending ба approved орно; redo болон rejected тоологдохгүй', () => {
    const count = countTodaySubmissionsForLimit(
      [
        { childId: 'c1', taskId: 't1', taskDate: '2026-12-04', status: 'redo' },
        { childId: 'c1', taskId: 't1', taskDate: '2026-12-04', status: 'rejected' },
        { childId: 'c1', taskId: 't1', taskDate: '2026-12-04', status: 'pending' },
      ],
      'c1',
      't1',
      '2026-12-04',
    );
    expect(count).toBe(1);
  });

  it('Хаагдсан өдөр илгээлт авахгүй; «Дахин хийх» илгээлт previousSubmissionId-аар холбогдоно', async () => {
    const adapter = new MockDataAdapter('test_step4_rules');
    const snap = await adapter.getSnapshot();
    const child1 = snap.children[0];
    const closedDay = snap.dayClosings.find((c) => c.childId === child1.id)!.day;
    const redoSub = snap.submissions.find(
      (s) => s.childId === child1.id && s.status === 'redo',
    )!;
    const photoTask = snap.tasks.find((t) => t.id === redoSub.taskId)!;

    // Хаагдсан өдөр шинэ илгээлт татгалзана
    await expect(
      adapter.submitTask({
        childId: child1.id,
        taskId: photoTask.id,
        taskDate: closedDay,
        photoUrls: ['data:image/jpeg;base64,abc'],
        idempotencyKey: 'closed_day_attempt',
      }),
    ).rejects.toThrow();

    // Зураг шаардах даалгаварт зураггүй бол татгалзана
    await expect(
      adapter.submitTask({
        childId: child1.id,
        taskId: photoTask.id,
        taskDate: '2099-01-01',
        photoUrls: [],
        idempotencyKey: 'no_photo_attempt',
      }),
    ).rejects.toThrow();

    // Дахин хийх илгээлтийг previousSubmissionId-тай амжилттай дахин илгээнэ
    const resub = await adapter.submitTask({
      childId: child1.id,
      taskId: photoTask.id,
      taskDate: '2099-01-01',
      photoUrls: ['data:image/jpeg;base64,abc'],
      previousSubmissionId: redoSub.id,
      idempotencyKey: 'valid_resubmit',
    });
    expect(resub.previousSubmissionId).toBe(redoSub.id);
    expect(resub.status).toBe('pending');
  });

  it('Дараалсан идэвхтэй өдрийн цувралыг зөв тооцно', () => {
    const streak = calculateActiveStreakDays(
      [
        { childId: 'c1', taskDate: '2026-12-04', status: 'approved' },
        { childId: 'c1', taskDate: '2026-12-03', status: 'approved' },
        { childId: 'c1', taskDate: '2026-12-02', status: 'pending' },
      ],
      'c1',
      '2026-12-04',
    );
    expect(streak).toBe(3);
  });
});
