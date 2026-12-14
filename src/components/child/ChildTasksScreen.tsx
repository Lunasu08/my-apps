import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  RotateCcw,
  Trash2,
  Upload,
  Video,
  VideoOff,
  WifiOff,
} from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import {
  countTodaySubmissionsForLimit,
  getDateKeyUB,
  isTaskScheduledForDate,
} from '@/src/domain';
import { formatMoneyMNT } from '@/src/utils/format';
import {
  compressAndStripExifFromCanvas,
  compressImageFile,
} from '@/src/utils/camera';
import { saveOfflineDraftAsync } from '@/src/utils/offlineDrafts';
import { useData } from '@/src/context/DataContext';
import type { Task, TaskSubmission } from '@/src/types/domain';
import { Button } from '@/src/components/ui/Button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/Card';

interface ChildTasksScreenProps {
  activeChildId: string;
  selectedTaskId: string | null;
  resubmitFromSubmissionId: string | null;
  onSelectTask: (taskId: string | null) => void;
  onClearResubmit: () => void;
  onSubmittedNavigateToHistory: () => void;
}

type TaskFilter = 'all' | 'available' | 'pending' | 'done';

export function ChildTasksScreen({
  activeChildId,
  selectedTaskId,
  resubmitFromSubmissionId,
  onSelectTask,
  onClearResubmit,
  onSubmittedNavigateToHistory,
}: ChildTasksScreenProps) {
  const { adapter, snapshot } = useData();
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [photos, setPhotos] = useState<string[]>([]);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [attemptKey, setAttemptKey] = useState(
    () => `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [selectedTaskId]);

  if (!snapshot) {
    return (
      <Card tone="warm">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.common.loading}
        </p>
      </Card>
    );
  }

  const child =
    snapshot.children.find((c) => c.id === activeChildId) ??
    snapshot.children[0];
  if (!child) return null;

  const todayUB = getDateKeyUB(new Date());
  const isTodayClosed = snapshot.dayClosings.some(
    (c) => c.childId === child.id && c.day === todayUB,
  );

  const childAssignments = snapshot.taskAssignments.filter(
    (a) => a.childId === child.id,
  );
  const todayTasks: Task[] = snapshot.tasks.filter((task) => {
    const assignment = childAssignments.find((a) => a.taskId === task.id);
    return isTaskScheduledForDate(task, assignment, todayUB);
  });

  const childSubmissions = snapshot.submissions.filter(
    (s) => s.childId === child.id,
  );
  const todaySubmissions = childSubmissions.filter(
    (s) => s.taskDate === todayUB,
  );

  const resubmitSource: TaskSubmission | null = resubmitFromSubmissionId
    ? childSubmissions.find((s) => s.id === resubmitFromSubmissionId) ?? null
    : null;

  const selectedTask: Task | null = selectedTaskId
    ? snapshot.tasks.find((t) => t.id === selectedTaskId) ?? null
    : resubmitSource
      ? snapshot.tasks.find((t) => t.id === resubmitSource.taskId) ?? null
      : null;

  const startCamera = async () => {
    setCameraError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(mn.childUI.tasks.cameraPermissionDenied);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {
            // Autoplay fallback handled by user interaction
          });
        }
      });
    } catch {
      setCameraError(mn.childUI.tasks.cameraPermissionDenied);
      setCameraActive(false);
    }
  };

  const handleCapturePhoto = async () => {
    if (!videoRef.current) return;
    if (photos.length >= 3) {
      setSubmitError(mn.childUI.tasks.maxPhotosError);
      return;
    }
    try {
      const dataUrl = await compressAndStripExifFromCanvas(videoRef.current);
      setPhotos((prev) => [...prev, dataUrl].slice(0, 3));
      setSubmitError(null);
    } catch {
      setCameraError(mn.common.unknownError);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const remainingSlots = 3 - photos.length;
    if (remainingSlots <= 0) {
      setSubmitError(mn.childUI.tasks.maxPhotosError);
      e.target.value = '';
      return;
    }
    try {
      const selected = Array.from(files).slice(0, remainingSlots);
      const encoded = await Promise.all(selected.map(compressImageFile));
      setPhotos((prev) => [...prev, ...encoded].slice(0, 3));
      setSubmitError(null);
      setCameraError(null);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : mn.common.unknownError,
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleRemovePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleOpenTask = (taskId: string) => {
    stopCamera();
    setPhotos([]);
    setCameraError(null);
    setSubmitError(null);
    setSubmitSuccess(null);
    setConfirmOpen(false);
    setAttemptKey(
      `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    );
    onClearResubmit();
    onSelectTask(taskId);
  };

  const handleBackToList = () => {
    stopCamera();
    setPhotos([]);
    setCameraError(null);
    setSubmitError(null);
    setSubmitSuccess(null);
    setConfirmOpen(false);
    onClearResubmit();
    onSelectTask(null);
  };

  if (selectedTask) {
    const usedCount = countTodaySubmissionsForLimit(
      snapshot.submissions,
      child.id,
      selectedTask.id,
      todayUB,
    );
    const limitReached = usedCount >= selectedTask.maxPerDay;
    const isBlocked = isTodayClosed || limitReached;

    const handleAttemptSubmit = () => {
      setSubmitError(null);
      if (isTodayClosed) {
        setSubmitError(mn.childUI.tasks.dayClosedNotice);
        return;
      }
      if (limitReached) {
        setSubmitError(mn.childUI.tasks.limitReached);
        return;
      }
      if (selectedTask.requiresPhoto && photos.length === 0) {
        setSubmitError(mn.childUI.tasks.photoRequiredError);
        return;
      }
      setConfirmOpen(true);
    };

    const handleConfirmSend = async () => {
      setIsSubmitting(true);
      setSubmitError(null);
      try {
        if (!isOnline) {
          await saveOfflineDraftAsync({
            childId: child.id,
            taskId: selectedTask.id,
            taskTitleSnapshot: selectedTask.title,
            taskDate: todayUB,
            photoUrls: photos,
            previousSubmissionId: resubmitSource?.id ?? null,
          });
          stopCamera();
          setConfirmOpen(false);
          setSubmitSuccess(mn.childUI.tasks.savedOfflineSuccess);
          setPhotos([]);
          return;
        }

        await adapter.submitTask({
          childId: child.id,
          taskId: selectedTask.id,
          taskDate: todayUB,
          photoUrls: photos,
          previousSubmissionId: resubmitSource?.id ?? null,
          idempotencyKey: attemptKey,
        });
        stopCamera();
        setConfirmOpen(false);
        setSubmitSuccess(mn.childUI.tasks.submitSuccess);
        setPhotos([]);
        onClearResubmit();
      } catch (err) {
        setSubmitError(
          err instanceof Error ? err.message : mn.common.unknownError,
        );
        setConfirmOpen(false);
      } finally {
        setIsSubmitting(false);
      }
    };

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={handleBackToList}
          className="min-h-[44px] inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{mn.childUI.tasks.detailBack}</span>
        </button>

        <Card tone="warm">
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {mn.childUI.tasks.recurrenceLabels[selectedTask.recurrence]}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {mn.childUI.tasks.dailyCountLabel}: {usedCount}/
                {selectedTask.maxPerDay}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {selectedTask.requiresPhoto
                  ? mn.childUI.tasks.photoRequired
                  : mn.childUI.tasks.photoOptional}
              </span>
            </div>
            <CardTitle className="text-2xl">{selectedTask.title}</CardTitle>
            <CardDescription>{selectedTask.description}</CardDescription>
          </CardHeader>

          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            ⭐⭐⭐ {formatMoneyMNT(snapshot.family.pointValueMnt * 3)} · ⭐⭐{' '}
            {formatMoneyMNT(snapshot.family.pointValueMnt * 2)} · ⭐{' '}
            {formatMoneyMNT(snapshot.family.pointValueMnt)}
          </div>
        </Card>

        {resubmitSource ? (
          <Card
            tone="subtle"
            className="border-amber-300 dark:border-amber-700/60"
          >
            <div className="space-y-1 text-sm">
              <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>{mn.childUI.tasks.redoBannerTitle}</span>
              </div>
              {resubmitSource.feedback ? (
                <p className="text-slate-700 dark:text-slate-300">
                  {resubmitSource.feedback}
                </p>
              ) : null}
            </div>
          </Card>
        ) : null}

        {isTodayClosed ? (
          <Card tone="subtle">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-red-700 dark:text-red-400">
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{mn.childUI.tasks.dayClosedNotice}</span>
            </div>
          </Card>
        ) : limitReached ? (
          <Card tone="subtle">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-amber-700 dark:text-amber-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{mn.childUI.tasks.limitReached}</span>
            </div>
          </Card>
        ) : null}

        {!isOnline ? (
          <Card tone="subtle">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-amber-800 dark:text-amber-300">
              <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{mn.common.offlineNotice}</span>
            </div>
          </Card>
        ) : null}

        {submitSuccess ? (
          <Card tone="default" className="border-emerald-300 dark:border-emerald-800">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                <span>{submitSuccess}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onSubmittedNavigateToHistory}
                >
                  {mn.nav.child.submissions}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleBackToList}
                >
                  {mn.childUI.tasks.detailBack}
                </Button>
              </div>
            </div>
          </Card>
        ) : null}

        {!isBlocked && !submitSuccess ? (
          <Card tone="default" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <CardTitle>{mn.childUI.tasks.cameraSectionTitle}</CardTitle>
              <span className="font-mono tabular-nums text-xs font-semibold text-slate-600 dark:text-slate-400">
                {mn.childUI.tasks.photoCountLabel}: {photos.length}/3
              </span>
            </div>

            {cameraActive ? (
              <div className="space-y-3">
                <div className="relative overflow-hidden rounded-2xl bg-slate-950 aspect-[4/3] max-h-80 flex items-center justify-center">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <Button
                    variant="warm"
                    size="child"
                    onClick={() => void handleCapturePhoto()}
                    disabled={photos.length >= 3}
                  >
                    <Camera className="h-5 w-5" aria-hidden="true" />
                    <span>{mn.childUI.tasks.cameraCapture}</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="md"
                    onClick={stopCamera}
                  >
                    <VideoOff className="h-4 w-4" aria-hidden="true" />
                    <span>{mn.childUI.tasks.cameraStop}</span>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2.5">
                <Button
                  variant="warm"
                  size="child"
                  onClick={() => void startCamera()}
                  disabled={photos.length >= 3}
                >
                  <Video className="h-5 w-5" aria-hidden="true" />
                  <span>{mn.childUI.tasks.cameraStart}</span>
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={photos.length >= 3}
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>{mn.childUI.tasks.cameraUploadFallback}</span>
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
                  onChange={(e) => void handleFileChange(e)}
                  className="sr-only"
                  aria-label={mn.childUI.tasks.cameraUploadFallback}
                />
              </div>
            )}

            {cameraError ? (
              <div
                role="alert"
                className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
              >
                {cameraError}
              </div>
            ) : null}

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400 space-y-1">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {mn.childUI.tasks.cameraUnavailableTitle}
              </div>
              <p>{mn.childUI.tasks.cameraUnavailableHelp}</p>
            </div>

            {photos.length > 0 ? (
              <div className="grid grid-cols-3 gap-3 pt-2">
                {photos.map((src, idx) => (
                  <div
                    key={`${idx}-${src.slice(0, 24)}`}
                    className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 aspect-square bg-slate-100 dark:bg-slate-800"
                  >
                    <img
                      src={src}
                      alt={`${selectedTask.title} ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(idx)}
                      aria-label={mn.childUI.tasks.removePhotoAria}
                      className="absolute top-1.5 right-1.5 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-slate-900/80 text-white hover:bg-red-600 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            {submitError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                {submitError}
              </div>
            ) : null}

            {confirmOpen ? (
              <div className="rounded-2xl border border-amber-300 bg-amber-50/70 dark:border-amber-700 dark:bg-slate-800 p-4 space-y-3">
                <div className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {mn.childUI.tasks.submitConfirmTitle}
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <Button
                    variant="warm"
                    size="child"
                    onClick={() => void handleConfirmSend()}
                    disabled={isSubmitting}
                  >
                    {isSubmitting
                      ? mn.common.loading
                      : isOnline
                        ? mn.common.confirm
                        : mn.childUI.tasks.saveOfflineButton}
                  </Button>
                  <Button
                    variant="outline"
                    size="md"
                    onClick={() => setConfirmOpen(false)}
                    disabled={isSubmitting}
                  >
                    {mn.common.cancel}
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant="warm"
                size="child"
                fullWidth
                onClick={handleAttemptSubmit}
              >
                {isOnline
                  ? mn.childUI.tasks.submitButton
                  : mn.childUI.tasks.saveOfflineButton}
              </Button>
            )}
          </Card>
        ) : null}
      </div>
    );
  }

  const filteredTasks = todayTasks.filter((task) => {
    const latest = todaySubmissions.find((s) => s.taskId === task.id);
    if (filter === 'all') return true;
    if (filter === 'pending') return latest?.status === 'pending';
    if (filter === 'done') return latest?.status === 'approved';
    const used = countTodaySubmissionsForLimit(
      snapshot.submissions,
      child.id,
      task.id,
      todayUB,
    );
    return used < task.maxPerDay && latest?.status !== 'pending';
  });

  const filterButtons: { id: TaskFilter; label: string }[] = [
    { id: 'all', label: mn.childUI.tasks.filterAll },
    { id: 'available', label: mn.childUI.tasks.filterAvailable },
    { id: 'pending', label: mn.childUI.tasks.filterPending },
    { id: 'done', label: mn.childUI.tasks.filterDone },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
          {mn.childUI.tasks.title}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
          {mn.childUI.tasks.subtitle}
        </p>
      </div>

      {isTodayClosed ? (
        <Card tone="subtle">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-red-700 dark:text-red-400">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{mn.childUI.tasks.dayClosedNotice}</span>
          </div>
        </Card>
      ) : null}

      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto">
        {filterButtons.map((btn) => {
          const active = filter === btn.id;
          return (
            <button
              key={btn.id}
              type="button"
              onClick={() => setFilter(btn.id)}
              className={[
                'min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer',
                active
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-amber-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
              ].join(' ')}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      {filteredTasks.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{mn.common.emptyTitle}</CardTitle>
            <CardDescription>{mn.childUI.home.todayTasksEmpty}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredTasks.map((task) => {
            const usedCount = countTodaySubmissionsForLimit(
              snapshot.submissions,
              child.id,
              task.id,
              todayUB,
            );
            const latestTodaySub = todaySubmissions.find(
              (s) => s.taskId === task.id,
            );
            const statusText = latestTodaySub
              ? mn.submissionStates[latestTodaySub.status]
              : mn.submissionStates.available;

            return (
              <Card
                key={task.id}
                tone="warm"
                interactive
                onClick={() => handleOpenTask(task.id)}
                className="flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                      {task.title}
                    </h2>
                    <span className="font-mono tabular-nums text-xs font-semibold text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0">
                      {usedCount}/{task.maxPerDay}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                    {task.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-1">
                    <span>
                      {mn.childUI.tasks.recurrenceLabels[task.recurrence]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {task.requiresPhoto
                        ? mn.childUI.tasks.photoRequired
                        : mn.childUI.tasks.photoOptional}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    {latestTodaySub?.status === 'approved' ? (
                      <CheckCircle2
                        className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : latestTodaySub?.status === 'pending' ? (
                      <Clock
                        className="h-4 w-4 text-amber-600 dark:text-amber-400"
                        aria-hidden="true"
                      />
                    ) : latestTodaySub?.status === 'redo' ? (
                      <RotateCcw
                        className="h-4 w-4 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                      />
                    ) : null}
                    <span>{statusText}</span>
                  </span>
                  <span className="text-amber-700 dark:text-amber-300">
                    {usedCount >= task.maxPerDay
                      ? mn.childUI.tasks.limitReached
                      : `${mn.childUI.tasks.openAction} →`}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
