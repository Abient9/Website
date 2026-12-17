import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Trash2 } from 'lucide-react';

interface ConfirmDeleteModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Shared destructive-action confirmation.
 * Cancel is focused by default, Esc / backdrop click cancels, and nothing
 * is deleted until the user explicitly presses Delete.
 */
export function ConfirmDeleteModal({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  busy = false,
  error = null,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  const prefersReduced = useReducedMotion();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    previouslyFocusedRef.current = document.activeElement;
    const focusTimer = window.setTimeout(() => cancelRef.current?.focus(), 40);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Capture phase + stopPropagation: Esc closes ONLY this modal,
        // never a panel/drawer underneath it (e.g. the Scout chat).
        e.preventDefault();
        e.stopPropagation();
        if (!busy) onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown, true);
      const prev = previouslyFocusedRef.current;
      if (prev instanceof HTMLElement) prev.focus();
    };
  }, [open, busy, onCancel]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReduced ? 0.1 : 0.18, ease: 'easeOut' }}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) onCancel();
          }}
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-delete-title"
            aria-describedby="confirm-delete-message"
            initial={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.95, y: 14 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 10 }
            }
            transition={{ duration: prefersReduced ? 0.1 : 0.22, ease: 'easeOut' }}
            className="w-full max-w-sm rounded-2xl border border-white/12 bg-[#001619] p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#50E8F4]/35 bg-[#50E8F4]/12">
                <Trash2 className="h-5 w-5 text-[#50E8F4]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id="confirm-delete-title"
                  className="font-display text-base font-semibold text-[#C7F8FE]"
                >
                  {title}
                </h2>
                <p
                  id="confirm-delete-message"
                  className="mt-1 text-sm leading-relaxed text-[#8FB8C4]"
                >
                  {message}
                </p>
              </div>
            </div>

            {error && (
              <p role="alert" className="mt-3 rounded-lg border border-[#50E8F4]/30 bg-[#50E8F4]/10 px-3 py-2 text-xs text-[#C7F8FE]">
                {error}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                ref={cancelRef}
                type="button"
                onClick={onCancel}
                disabled={busy}
                className="rounded-full border border-[#50E8F4]/15 bg-[#00202A] px-4 py-2 text-sm font-medium text-[#C7F8FE] transition-colors hover:border-white/30 focus:outline-none focus:ring-2 focus:ring-white/40 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={busy}
                className="rounded-full bg-[#50E8F4] px-4 py-2 text-sm font-semibold text-[#001619] transition-colors hover:bg-[#50E8F4] focus:outline-none focus:ring-2 focus:ring-[#50E8F4]/60 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? 'Deleting…' : confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
