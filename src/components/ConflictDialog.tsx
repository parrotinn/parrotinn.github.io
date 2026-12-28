import { useEffect, useRef } from 'react';

export interface Conflict {
  title: string;
  message: string;
  /** 會被取消的優惠 */
  items?: string[];
  /** 沒有 confirmLabel 時只有一顆「知道了」 */
  confirmLabel?: string;
  cancelLabel: string;
  onConfirm?: () => void;
}

/** 優惠衝突提醒彈窗：按 Esc、點外面或按取消都維持原本的選擇 */
export function ConflictDialog({ conflict, onClose }: { conflict: Conflict; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    dialog?.focus();
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = prev;
    };
  }, []);

  const { title, message, items, confirmLabel, cancelLabel, onConfirm } = conflict;
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      style={{ outline: 'none' }}
      aria-labelledby="conflict-title"
      aria-describedby="conflict-message"
      data-testid="conflict-dialog"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      // 全站按 Esc 會回首頁；彈窗開著時 Esc 只關彈窗
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation();
      }}
      className="m-auto w-[calc(100vw-32px)] max-w-[380px] rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/55"
    >
      <div className="p-5">
        <h2 id="conflict-title" className="text-base font-bold text-ink">{title}</h2>
        <p id="conflict-message" className="mt-2 text-sm leading-7 text-ink-body">{message}</p>
        {items && items.length > 0 && (
          <ul className="mt-2 list-disc space-y-1 rounded-xl bg-notice py-2.5 pl-8 pr-3 text-sm leading-6 text-ink-body">
            {items.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="min-h-11 flex-1 rounded-xl border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:border-brown"
          >
            {cancelLabel}
          </button>
          {confirmLabel && (
            <button
              type="button"
              onClick={() => {
                onConfirm?.();
                ref.current?.close();
              }}
              className="min-h-11 flex-1 rounded-xl bg-accent px-3 text-sm font-semibold text-white hover:bg-accent-deep"
            >
              {confirmLabel}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
