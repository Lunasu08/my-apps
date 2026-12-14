import React, { useState } from 'react';
import {
  BookOpen,
  Camera,
  CheckCircle2,
  Edit3,
  Plus,
  Power,
  X,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  calculateTaskSubmissionEvaluation,
  getDateKeyUB,
  getParentCapabilities,
} from '@/src/domain';
import { useData } from '@/src/context/DataContext';
import { formatMoneyMNT } from '@/src/utils/format';
import type {
  Task,
  TaskCategory,
  TaskLibraryTemplate,
  TaskRecurrence,
} from '@/src/types/domain';
import type { AuthenticatedParentMember } from '@/src/components/parent/ParentPinLockScreen';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';

interface ParentTasksScreenProps {
  activeMember: AuthenticatedParentMember;
}

type TasksTab = 'manage' | 'inactive' | 'library';

const WEEKDAY_OPTIONS: { iso: number; label: string }[] = [
  { iso: 1, label: mn.time.weekdaysShort.Mon },
  { iso: 2, label: mn.time.weekdaysShort.Tue },
  { iso: 3, label: mn.time.weekdaysShort.Wed },
  { iso: 4, label: mn.time.weekdaysShort.Thu },
  { iso: 5, label: mn.time.weekdaysShort.Fri },
  { iso: 6, label: mn.time.weekdaysShort.Sat },
  { iso: 7, label: mn.time.weekdaysShort.Sun },
];

const CATEGORY_OPTIONS: { value: TaskCategory; label: string }[] = [
  { value: 'chore', label: mn.taskCategories.chore },
  { value: 'study', label: mn.taskCategories.study },
  { value: 'self_care', label: mn.taskCategories.selfCare },
  { value: 'help', label: mn.taskCategories.help },
  { value: 'other', label: mn.taskCategories.other },
];

const RECURRENCE_OPTIONS: { value: TaskRecurrence; label: string }[] = [
  { value: 'daily', label: mn.childUI.tasks.recurrenceLabels.daily },
  { value: 'weekdays', label: mn.childUI.tasks.recurrenceLabels.weekdays },
  { value: 'weekends', label: mn.childUI.tasks.recurrenceLabels.weekends },
  {
    value: 'selected_days',
    label: mn.childUI.tasks.recurrenceLabels.selected_days,
  },
  { value: 'once', label: mn.childUI.tasks.recurrenceLabels.once },
];

function getCategoryLabel(category: TaskCategory): string {
  if (category === 'chore') return mn.taskCategories.chore;
  if (category === 'study') return mn.taskCategories.study;
  if (category === 'self_care') return mn.taskCategories.selfCare;
  if (category === 'help') return mn.taskCategories.help;
  return mn.taskCategories.other;
}

export function ParentTasksScreen({ activeMember }: ParentTasksScreenProps) {
  const { adapter, catalog, snapshot } = useData();
  const capabilities = getParentCapabilities(activeMember.role);

  const [tab, setTab] = useState<TasksTab>('manage');
  const [formOpen, setFormOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('sparkles');
  const [category, setCategory] = useState<TaskCategory>('chore');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('daily');
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([1, 3, 5]);
  const [scheduledDate, setScheduledDate] = useState(() =>
    getDateKeyUB(new Date()),
  );
  const [points, setPoints] = useState<number>(2);
  const [maxPerDay, setMaxPerDay] = useState<number>(1);
  const [requiresPhoto, setRequiresPhoto] = useState<boolean>(true);
  const [isActive, setIsActive] = useState<boolean>(true);
  const [assignedChildIds, setAssignedChildIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!snapshot) {
    return (
      <Card>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.common.loading}
        </p>
      </Card>
    );
  }

  const todayUB = getDateKeyUB(new Date());
  const pointValueMnt = snapshot.family.pointValueMnt;
  const clampedPoints = Number.isInteger(points)
    ? Math.max(1, Math.min(100, points))
    : 2;

  const previewExcellent = calculateTaskSubmissionEvaluation(
    'excellent',
    pointValueMnt,
    clampedPoints,
  );
  const previewGood = calculateTaskSubmissionEvaluation(
    'good',
    pointValueMnt,
    clampedPoints,
  );
  const previewAverage = calculateTaskSubmissionEvaluation(
    'average',
    pointValueMnt,
    clampedPoints,
  );

  const openCreateForm = () => {
    setEditingTaskId(null);
    setTitle('');
    setDescription('');
    setIcon('sparkles');
    setCategory('chore');
    setRecurrence('daily');
    setSelectedWeekdays([1, 3, 5]);
    setScheduledDate(todayUB);
    setPoints(2);
    setMaxPerDay(1);
    setRequiresPhoto(true);
    setIsActive(true);
    setAssignedChildIds(snapshot.children.map((c) => c.id));
    setFormOpen(true);
    setStatusMsg(null);
  };

  const openCreateFromTemplate = (tpl: TaskLibraryTemplate) => {
    setEditingTaskId(null);
    setTitle(tpl.title);
    setDescription(tpl.description);
    setIcon(tpl.icon);
    setCategory(tpl.category);
    setRecurrence(tpl.suggestedRecurrence);
    setSelectedWeekdays([1, 3, 5]);
    setScheduledDate(todayUB);
    setPoints(2);
    setMaxPerDay(1);
    setRequiresPhoto(tpl.requiresPhoto);
    setIsActive(true);
    setAssignedChildIds(snapshot.children.map((c) => c.id));
    setFormOpen(true);
    setTab('manage');
    setStatusMsg(null);
  };

  const openEditForm = (task: Task) => {
    const activeAssigned = snapshot.taskAssignments
      .filter(
        (a) => a.taskId === task.id && (!a.endDate || a.endDate >= todayUB),
      )
      .map((a) => a.childId);

    setEditingTaskId(task.id);
    setTitle(task.title);
    setDescription(task.description);
    setIcon(task.icon);
    setCategory(task.category);
    setRecurrence(task.recurrence);
    setSelectedWeekdays(
      task.selectedWeekdays.length > 0 ? task.selectedWeekdays : [1, 3, 5],
    );
    setScheduledDate(task.scheduledDate ?? todayUB);
    setPoints(task.points ?? 2);
    setMaxPerDay(task.maxPerDay);
    setRequiresPhoto(task.requiresPhoto);
    setIsActive(task.isActive);
    setAssignedChildIds(activeAssigned);
    setFormOpen(true);
    setStatusMsg(null);
  };

  const toggleChildAssignment = (childId: string) => {
    setAssignedChildIds((prev) =>
      prev.includes(childId)
        ? prev.filter((id) => id !== childId)
        : [...prev, childId],
    );
  };

  const toggleWeekday = (iso: number) => {
    setSelectedWeekdays((prev) =>
      prev.includes(iso)
        ? prev.filter((d) => d !== iso)
        : [...prev, iso].sort((a, b) => a - b),
    );
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!capabilities.canCreateAndEditTasks) return;
    setIsSaving(true);
    setStatusMsg(null);
    try {
      if (editingTaskId) {
        await adapter.updateTask({
          actorId: activeMember.userId,
          taskId: editingTaskId,
          title,
          description,
          icon,
          category,
          recurrence,
          selectedWeekdays: recurrence === 'selected_days' ? selectedWeekdays : [],
          scheduledDate: recurrence === 'once' ? scheduledDate : null,
          maxPerDay,
          requiresPhoto,
          points: clampedPoints,
          isActive,
          assignedChildIds,
        });
      } else {
        await adapter.createTask({
          actorId: activeMember.userId,
          title,
          description,
          icon,
          category,
          recurrence,
          selectedWeekdays: recurrence === 'selected_days' ? selectedWeekdays : [],
          scheduledDate: recurrence === 'once' ? scheduledDate : null,
          maxPerDay,
          requiresPhoto,
          points: clampedPoints,
          assignedChildIds,
        });
      }
      setFormOpen(false);
      setEditingTaskId(null);
      setStatusMsg({
        type: 'success',
        text: mn.parentUI.tasks.taskSavedSuccess,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : mn.common.unknownError,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (task: Task, nextActive: boolean) => {
    if (!capabilities.canCreateAndEditTasks) return;
    setStatusMsg(null);
    try {
      if (!nextActive) {
        await adapter.deactivateTask(activeMember.userId, task.id);
      } else {
        const currentAssigned = snapshot.taskAssignments
          .filter(
            (a) => a.taskId === task.id && (!a.endDate || a.endDate >= todayUB),
          )
          .map((a) => a.childId);
        await adapter.updateTask({
          actorId: activeMember.userId,
          taskId: task.id,
          title: task.title,
          description: task.description,
          icon: task.icon,
          category: task.category,
          recurrence: task.recurrence,
          selectedWeekdays: task.selectedWeekdays,
          scheduledDate: task.scheduledDate,
          maxPerDay: task.maxPerDay,
          requiresPhoto: task.requiresPhoto,
          points: task.points ?? 2,
          isActive: true,
          assignedChildIds: currentAssigned,
        });
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : mn.common.unknownError,
      });
    }
  };

  const activeTasks = snapshot.tasks.filter((t) => t.isActive);
  const inactiveTasks = snapshot.tasks.filter((t) => !t.isActive);
  const shownTasks = tab === 'inactive' ? inactiveTasks : activeTasks;

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <CardTitle>{mn.parentUI.tasks.title}</CardTitle>
            <CardDescription>{mn.parentUI.tasks.subtitle}</CardDescription>
            {!capabilities.canChangePointRate && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mn.parentUI.roles.ownerOnlyRateNote}
              </p>
            )}
          </div>
          {capabilities.canCreateAndEditTasks && (
            <Button variant="primary" size="md" onClick={openCreateForm}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{mn.parentUI.tasks.addTaskButton}</span>
            </Button>
          )}
        </div>

        <div
          role="tablist"
          aria-label={mn.parentUI.tasks.title}
          className="mt-4 flex flex-wrap items-center gap-2"
        >
          {(
            [
              {
                id: 'manage' as const,
                label: `${mn.parentUI.tasks.tabManage} (${activeTasks.length})`,
              },
              {
                id: 'inactive' as const,
                label: `${mn.parentUI.tasks.tabInactive} (${inactiveTasks.length})`,
              },
              {
                id: 'library' as const,
                label: mn.parentUI.tasks.tabLibrary,
              },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={[
                  'min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  active
                    ? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                ].join(' ')}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </Card>

      {capabilities.isReadOnly && (
        <div
          role="status"
          className="rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
        >
          {mn.parentUI.roles.viewerReadOnlyBanner}
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className={[
            'rounded-2xl border px-4 py-3 text-sm font-medium',
            statusMsg.type === 'success'
              ? 'border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200'
              : 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200',
          ].join(' ')}
        >
          {statusMsg.text}
        </div>
      )}

      {formOpen && capabilities.canCreateAndEditTasks && (
        <Card>
          <form onSubmit={(e) => void handleSaveTask(e)} className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {editingTaskId
                  ? mn.parentUI.tasks.editTaskTitle
                  : mn.parentUI.tasks.createTaskTitle}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label={mn.common.close}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="task-title-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.tasks.formTitleLabel}
                </label>
                <input
                  id="task-title-input"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={mn.parentUI.tasks.formTitlePlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="task-category-select"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.tasks.formCategoryLabel}
                </label>
                <select
                  id="task-category-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TaskCategory)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="task-desc-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {mn.parentUI.tasks.formDescLabel}
              </label>
              <textarea
                id="task-desc-input"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={mn.parentUI.tasks.formDescPlaceholder}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="task-points-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.tasks.formPointsLabel}
                </label>
                <input
                  id="task-points-input"
                  type="number"
                  min={1}
                  max={100}
                  value={points}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setPoints(
                      Number.isFinite(n)
                        ? Math.max(1, Math.min(100, Math.round(n)))
                        : 1,
                    );
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono tabular-nums text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                  {mn.parentUI.tasks.formPointsRatePreview} ⭐⭐{' '}
                  {formatMoneyMNT(previewGood.awardedMnt)} · ⭐⭐⭐{' '}
                  {formatMoneyMNT(previewExcellent.awardedMnt)} · ⭐{' '}
                  {formatMoneyMNT(previewAverage.awardedMnt)}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="task-recurrence-select"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.tasks.formRecurrenceLabel}
                </label>
                <select
                  id="task-recurrence-select"
                  value={recurrence}
                  onChange={(e) =>
                    setRecurrence(e.target.value as TaskRecurrence)
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {RECURRENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="task-max-per-day"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.tasks.formMaxPerDayLabel}
                </label>
                <input
                  id="task-max-per-day"
                  type="number"
                  min={1}
                  max={10}
                  value={maxPerDay}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setMaxPerDay(
                      Number.isFinite(n)
                        ? Math.max(1, Math.min(10, Math.round(n)))
                        : 1,
                    );
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono tabular-nums text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            {recurrence === 'selected_days' && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {mn.parentUI.tasks.formWeekdaysLabel}
                </div>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAY_OPTIONS.map((wd) => {
                    const active = selectedWeekdays.includes(wd.iso);
                    return (
                      <button
                        key={wd.iso}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleWeekday(wd.iso)}
                        className={[
                          'min-h-[40px] min-w-[44px] rounded-xl border px-3 text-xs font-bold cursor-pointer',
                          active
                            ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950/40 dark:text-teal-200'
                            : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                        ].join(' ')}
                      >
                        {wd.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {recurrence === 'once' && (
              <div className="space-y-1.5 max-w-xs">
                <label
                  htmlFor="task-once-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {mn.parentUI.tasks.formScheduledDateLabel}
                </label>
                <input
                  id="task-once-date"
                  type="date"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {mn.parentUI.tasks.formAssignChildrenLabel}
                </div>
                <div className="flex flex-wrap gap-2">
                  {snapshot.children.map((child) => {
                    const checked = assignedChildIds.includes(child.id);
                    return (
                      <button
                        key={child.id}
                        type="button"
                        aria-pressed={checked}
                        onClick={() => toggleChildAssignment(child.id)}
                        className={[
                          'min-h-[40px] rounded-xl border px-3.5 text-xs font-semibold cursor-pointer',
                          checked
                            ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-400 dark:bg-teal-950/40 dark:text-teal-100'
                            : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                        ].join(' ')}
                      >
                        {child.avatarEmoji} {child.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requiresPhoto}
                    onChange={(e) => setRequiresPhoto(e.target.checked)}
                    className="h-4 w-4 accent-teal-700"
                  />
                  <span>{mn.parentUI.tasks.formRequiresPhotoLabel}</span>
                </label>

                {editingTaskId && (
                  <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="h-4 w-4 accent-teal-700"
                    />
                    <span>{mn.parentUI.tasks.formActiveLabel}</span>
                  </label>
                )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="md"
                onClick={() => setFormOpen(false)}
              >
                {mn.common.cancel}
              </Button>
              <Button type="submit" variant="primary" size="md" disabled={isSaving}>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{mn.parentUI.tasks.saveTaskButton}</span>
              </Button>
            </div>
          </form>
        </Card>
      )}

      {tab === 'library' ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {mn.parentUI.tasks.librarySubtitle}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {catalog.taskLibrary.map((tpl) => (
              <Card key={tpl.code}>
                <div className="flex flex-col justify-between gap-4 h-full">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-base font-display font-bold text-slate-900 dark:text-slate-100">
                      <BookOpen
                        className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{tpl.title}</span>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {tpl.description}
                    </p>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {getCategoryLabel(tpl.category)} ·{' '}
                      {mn.childUI.tasks.recurrenceLabels[tpl.suggestedRecurrence]}{' '}
                      ·{' '}
                      {tpl.requiresPhoto
                        ? mn.childUI.tasks.photoRequired
                        : mn.childUI.tasks.photoOptional}{' '}
                      · {mn.parentUI.tasks.minAgePrefix} {tpl.minAge}+
                    </div>
                  </div>
                  {capabilities.canCreateAndEditTasks && (
                    <div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openCreateFromTemplate(tpl)}
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>{mn.parentUI.tasks.useTemplateButton}</span>
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {shownTasks.length === 0 ? (
            <Card>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {mn.common.emptyDescription}
              </p>
            </Card>
          ) : (
            shownTasks.map((task) => {
              const taskPts = task.points ?? 2;
              const taskGoodMnt = taskPts * pointValueMnt;
              const assignedChildren = snapshot.taskAssignments
                .filter(
                  (a) =>
                    a.taskId === task.id &&
                    (!a.endDate || a.endDate >= todayUB),
                )
                .map((a) =>
                  snapshot.children.find((c) => c.id === a.childId),
                )
                .filter((c): c is NonNullable<typeof c> => Boolean(c));

              return (
                <Card key={task.id}>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                          {task.title}
                        </h3>
                        <span className="font-mono tabular-nums text-xs font-bold text-teal-700 dark:text-teal-300">
                          {taskPts} {mn.parentUI.tasks.pointsUnit} ·{' '}
                          {formatMoneyMNT(taskGoodMnt)}
                        </span>
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        {task.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span>{getCategoryLabel(task.category)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {mn.childUI.tasks.recurrenceLabels[task.recurrence]}
                          {task.recurrence === 'selected_days' &&
                          task.selectedWeekdays.length > 0
                            ? ` (${task.selectedWeekdays
                                .map(
                                  (iso) =>
                                    WEEKDAY_OPTIONS.find((w) => w.iso === iso)
                                      ?.label ?? iso,
                                )
                                .join(', ')})`
                            : ''}
                          {task.recurrence === 'once' && task.scheduledDate
                            ? ` (${task.scheduledDate})`
                            : ''}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {task.maxPerDay} {mn.parentUI.tasks.perDaySuffix}
                        </span>
                        {task.requiresPhoto && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Camera
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              {mn.childUI.tasks.photoRequired}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        {mn.parentUI.tasks.assignedPrefix}{' '}
                        {assignedChildren.length > 0
                          ? assignedChildren
                              .map((c) => `${c.avatarEmoji} ${c.name}`)
                              .join(', ')
                          : mn.parentUI.tasks.noChildrenAssigned}
                      </div>
                    </div>

                    {capabilities.canCreateAndEditTasks && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditForm(task)}
                        >
                          <Edit3 className="h-4 w-4" aria-hidden="true" />
                          <span>{mn.parentUI.tasks.editButton}</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            void handleToggleActive(task, !task.isActive)
                          }
                        >
                          <Power className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {task.isActive
                              ? mn.parentUI.tasks.deactivateButton
                              : mn.parentUI.tasks.activateButton}
                          </span>
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
