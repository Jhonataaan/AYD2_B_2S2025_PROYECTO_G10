'use client';

import { useEffect, useRef, useState } from 'react';
import { formatOutboxDate } from './outbox-date';
import { useReprocessOutboxJob } from '../hooks/use-reprocess-outbox-job';

export function OutboxReprocessAction({
  jobId,
  enabled,
}: {
  jobId: string;
  enabled: boolean;
}) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [acceptedAt, setAcceptedAt] = useState<string | null>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const acceptedStatusRef = useRef<HTMLParagraphElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const isSubmittingRef = useRef(false);
  const restoreFocusOnCloseRef = useRef(true);
  const { reprocess, isSubmitting, error, resetError } =
    useReprocessOutboxJob(jobId);

  useEffect(() => {
    isSubmittingRef.current = isSubmitting;
  }, [isSubmitting]);

  useEffect(() => {
    if (!isConfirming) return;

    const returnFocusTarget = returnFocusRef.current;
    cancelButtonRef.current?.focus();

    function handleDialogKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isSubmittingRef.current) {
        event.preventDefault();
        setIsConfirming(false);
        return;
      }

      if (event.key !== 'Tab') return;

      const buttons = dialogRef.current?.querySelectorAll<HTMLButtonElement>(
        'button:not(:disabled)',
      );
      if (!buttons?.length) return;

      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener('keydown', handleDialogKeyDown);
    return () => {
      document.removeEventListener('keydown', handleDialogKeyDown);
      if (restoreFocusOnCloseRef.current && returnFocusTarget?.isConnected) {
        returnFocusTarget.focus();
      }
    };
  }, [isConfirming]);

  function openConfirmation() {
    resetError();
    restoreFocusOnCloseRef.current = true;
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setIsConfirming(true);
  }

  async function confirmReprocess() {
    try {
      const receipt = await reprocess();
      setAcceptedAt(receipt.requestedAt);
      restoreFocusOnCloseRef.current = false;
      setIsConfirming(false);
      requestAnimationFrame(() => acceptedStatusRef.current?.focus());
    } catch {
      // The hook exposes a safe API error message and keeps the idempotency key.
    }
  }

  return (
    <>
      {enabled && (
        <button
          type="button"
          onClick={openConfirmation}
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
        >
          Reintentar
        </button>
      )}

      {acceptedAt && (
        <p
          ref={acceptedStatusRef}
          role="status"
          aria-live="polite"
          tabIndex={-1}
          className="text-xs text-emerald-700 outline-none"
        >
          Reintento encolado {formatOutboxDate(acceptedAt)}. El worker lo
          procesará de forma asíncrona.
        </p>
      )}

      {isConfirming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <section
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="outbox-reprocess-title"
            aria-describedby="outbox-reprocess-description"
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                Acción administrativa
              </p>
              <h2
                id="outbox-reprocess-title"
                className="mt-1 text-lg font-black text-slate-900"
              >
                ¿Reintentar este trabajo?
              </h2>
            </div>
            <p
              id="outbox-reprocess-description"
              className="text-sm leading-6 text-slate-600"
            >
              Solo se puede reintentar un trabajo DEAD_LETTER. Se encolará el
              mismo trabajo; no se ejecutará de forma inmediata. Se conserva su
              identidad de idempotencia y cada entrega puede repetirse, por lo
              que el handler debe seguir siendo idempotente.
            </p>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
              >
                {error}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <button
                ref={cancelButtonRef}
                type="button"
                onClick={() => setIsConfirming(false)}
                disabled={isSubmitting}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmReprocess()}
                disabled={isSubmitting}
                className="rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-amber-700 disabled:opacity-50"
              >
                {isSubmitting ? 'Reencolando…' : 'Confirmar reintento'}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
