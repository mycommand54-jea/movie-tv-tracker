import { useEffect } from 'react';
import { FolderPlus, RotateCcw, X } from 'lucide-react';

interface ToastProps {
  toastKey?: number;
  message: string | null;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}

export function Toast({
  toastKey = 0,
  message,
  actionLabel,
  onAction,
  onDismiss,
}: ToastProps) {
  useEffect(() => {
    if (!message) return;
    const duration = actionLabel ? 5000 : 3500;
    const timer = window.setTimeout(onDismiss, duration);
    return () => window.clearTimeout(timer);
  }, [toastKey, message, actionLabel, onDismiss]);

  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-1/2 z-[60] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-[#01B4E4]/40 bg-[#0F1D2E]/95 px-4 py-3 text-sm text-slate-100 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <FolderPlus
          className="h-4 w-4 text-[#01B4E4] shrink-0"
          aria-hidden="true"
        />
        <span className="text-xs sm:text-sm leading-snug">{message}</span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={() => {
              onAction();
              onDismiss();
            }}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#01B4E4] px-2.5 text-xs font-semibold text-[#05121D] transition-colors hover:bg-[#2BC7F2] whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>{actionLabel}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/[0.08] hover:text-white shrink-0"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
