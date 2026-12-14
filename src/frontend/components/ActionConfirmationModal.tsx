import React, { useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw, Trash2, X } from 'lucide-react';

export interface ActionConfirmationModalProps {
  readonly title: string;
  readonly entityLabel: string;
  readonly description: string;
  readonly confirmButtonLabel: string;
  readonly cancelButtonLabel?: string;
  readonly tone?: 'danger' | 'warning';
  readonly showReasonInput?: boolean;
  readonly reasonPlaceholder?: string;
  readonly isSubmitting?: boolean;
  readonly errorMessage?: string | null;
  readonly testId?: string;
  readonly onConfirm: (reason?: string) => void | Promise<void>;
  readonly onCancel: () => void;
}

/**
 * GC-06.1: Accessible confirmation modal for delete, archive, cancel, and close actions.
 * - Names the exact record or media file being affected.
 * - Locks action buttons while in flight to prevent duplicate submissions.
 * - Surfaces dependency-block or network errors inline with a Retry path.
 */
export function ActionConfirmationModal(props: ActionConfirmationModalProps) {
  const {
    title,
    entityLabel,
    description,
    confirmButtonLabel,
    cancelButtonLabel = 'Cancel',
    tone = 'danger',
    showReasonInput = false,
    reasonPlaceholder = 'Optional reason (e.g., wrong photo uploaded, duplicate entry)',
    isSubmitting = false,
    errorMessage = null,
    testId = 'action-confirmation-modal',
    onConfirm,
    onCancel,
  } = props;

  const [reason, setReason] = useState<string>('');
  const [localBusy, setLocalBusy] = useState<boolean>(false);

  const busy = isSubmitting || localBusy;

  const handleConfirmClick = async () => {
    if (busy) return;
    setLocalBusy(true);
    try {
      await onConfirm(reason.trim() || undefined);
    } finally {
      setLocalBusy(false);
    }
  };

  const isDanger = tone === 'danger';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="action-confirm-modal-title"
      aria-describedby="action-confirm-modal-desc"
      data-testid={testId}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                isDanger
                  ? 'bg-red-50 text-red-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              {isDanger ? (
                <Trash2 className="h-5 w-5" />
              ) : (
                <AlertTriangle className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2
                id="action-confirm-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                {title}
              </h2>
              <p
                data-testid="action-confirm-entity-label"
                className="mt-0.5 text-xs font-semibold text-slate-700 break-words"
              >
                {entityLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p
          id="action-confirm-modal-desc"
          className="mt-4 text-sm leading-relaxed text-slate-600"
        >
          {description}
        </p>

        {showReasonInput && (
          <div className="mt-4">
            <label
              htmlFor="action-confirm-reason-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Reason (Optional)
            </label>
            <input
              id="action-confirm-reason-input"
              data-testid="action-confirm-reason-input"
              type="text"
              maxLength={240}
              disabled={busy}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none disabled:bg-slate-50"
            />
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            data-testid="action-confirm-error"
            className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs leading-relaxed text-red-900"
          >
            {errorMessage}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            data-testid="action-confirm-cancel-btn"
            disabled={busy}
            onClick={onCancel}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {cancelButtonLabel}
          </button>
          <button
            type="button"
            data-testid="action-confirm-submit-btn"
            disabled={busy}
            onClick={() => void handleConfirmClick()}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
              isDanger
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-amber-700 hover:bg-amber-800'
            }`}
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Processing...</span>
              </>
            ) : errorMessage ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry {confirmButtonLabel}</span>
              </>
            ) : (
              <span>{confirmButtonLabel}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
