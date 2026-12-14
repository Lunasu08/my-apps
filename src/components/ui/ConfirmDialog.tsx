import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { Button } from '@/src/components/ui/Button';

export interface ConfirmDialogDetailRow {
  label: string;
  value: string;
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary' | 'warm';
  details?: ConfirmDialogDetailRow[];
  /** Хэрэв мөнгө олгох хэлбэр (Бэлнээр / Банкаар) сонгох шаардлагатай бол */
  showChannelPicker?: boolean;
  defaultChannel?: 'cash' | 'bank';
  /** Нэмэлт тайлбар/шалтгаан оруулах бол */
  noteConfig?: {
    label: string;
    placeholder?: string;
    required?: boolean;
    initialValue?: string;
  };
  /** Маргаан шийдвэрлэх сонголт */
  resolutionPicker?: {
    label: string;
    confirmedLabel: string;
    refundLabel: string;
    initialValue?: 'confirmed_paid' | 'refund_adjustment';
  };
  isSubmitting?: boolean;
  onCancel: () => void;
  onConfirm: (payload: {
    note: string;
    channel: 'cash' | 'bank';
    resolutionType: 'confirmed_paid' | 'refund_adjustment';
  }) => void | Promise<void>;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = mn.common.confirm,
  cancelLabel = mn.common.cancel,
  variant = 'primary',
  details,
  showChannelPicker = false,
  defaultChannel = 'cash',
  noteConfig,
  resolutionPicker,
  isSubmitting = false,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const [note, setNote] = useState(noteConfig?.initialValue ?? '');
  const [channel, setChannel] = useState<'cash' | 'bank'>(defaultChannel);
  const [resolutionType, setResolutionType] = useState<
    'confirmed_paid' | 'refund_adjustment'
  >(resolutionPicker?.initialValue ?? 'confirmed_paid');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setNote(noteConfig?.initialValue ?? '');
      setChannel(defaultChannel);
      setResolutionType(resolutionPicker?.initialValue ?? 'confirmed_paid');
      setError(null);
    }
  }, [
    open,
    defaultChannel,
    noteConfig?.initialValue,
    resolutionPicker?.initialValue,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isSubmitting, onCancel]);

  if (!open) {
    return null;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (noteConfig?.required && note.trim().length === 0) {
      setError(mn.parentUI.requests.resolveNoteLabel);
      return;
    }
    setError(null);
    void onConfirm({
      note: note.trim(),
      channel,
      resolutionType,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={[
                'h-10 w-10 rounded-xl flex items-center justify-center shrink-0',
                variant === 'danger'
                  ? 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                  : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
              ].join(' ')}
            >
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h3
                id="confirm-dialog-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100"
              >
                {title}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label={mn.common.close}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {details && details.length > 0 ? (
            <dl className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 px-3.5 py-2.5 divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {details.map((row) => (
                <div
                  key={row.label}
                  className="py-1.5 flex items-center justify-between gap-3"
                >
                  <dt className="text-slate-600 dark:text-slate-400">
                    {row.label}
                  </dt>
                  <dd className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 text-right">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}

          {showChannelPicker ? (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {mn.parentUI.requests.channelLabel}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['cash', 'bank'] as const).map((option) => {
                  const selected = channel === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setChannel(option)}
                      className={[
                        'min-h-[44px] rounded-xl px-3 py-2 text-sm font-semibold border transition-colors cursor-pointer',
                        selected
                          ? 'bg-teal-700 text-white border-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:border-teal-500'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700',
                      ].join(' ')}
                    >
                      {option === 'cash'
                        ? mn.parentUI.requests.channelCash
                        : mn.parentUI.requests.channelBank}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {resolutionPicker ? (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {resolutionPicker.label}
              </div>
              <div className="space-y-2">
                {(
                  [
                    {
                      value: 'confirmed_paid' as const,
                      label: resolutionPicker.confirmedLabel,
                    },
                    {
                      value: 'refund_adjustment' as const,
                      label: resolutionPicker.refundLabel,
                    },
                  ] as const
                ).map((item) => {
                  const selected = resolutionType === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setResolutionType(item.value)}
                      className={[
                        'w-full min-h-[44px] rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold border transition-colors cursor-pointer',
                        selected
                          ? 'bg-teal-50 text-teal-900 border-teal-600 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-400'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700',
                      ].join(' ')}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {noteConfig ? (
            <div className="space-y-1.5">
              <label
                htmlFor="confirm-dialog-note"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {noteConfig.label}
              </label>
              <textarea
                id="confirm-dialog-note"
                rows={2}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={noteConfig.placeholder}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-teal-600"
              />
            </div>
          ) : null}

          {error ? (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">
              {error}
            </p>
          ) : null}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              disabled={isSubmitting}
            >
              {cancelLabel}
            </Button>
            <Button
              type="submit"
              variant={variant}
              disabled={isSubmitting}
            >
              {isSubmitting ? mn.common.loading : confirmLabel}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
