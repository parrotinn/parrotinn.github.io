import { createContext, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface LightboxState {
  items: { src: string; alt: string }[];
  index: number;
}

/** 頁面裡的照片用這個把自己交給 ContentPage 上的 Lightbox */
export const LightboxContext = createContext<(img: HTMLImageElement) => void>(() => {});

/** 點照片放大：原生 <dialog>，自帶焦點鎖定；左右鍵、按鈕、手指滑動都能切換 */
export function Lightbox({ state, onClose }: { state: LightboxState; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const startX = useRef<number | null>(null);
  const [i, setI] = useState(state.index);
  const n = state.items.length;
  const go = (d: number) => setI((v) => (v + d + n) % n);
  const item = state.items[i];

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = prev;
      opener?.focus({ preventScroll: true });
    };
  }, []);

  const arrow = 'absolute top-1/2 inline-flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-surface/90 text-brown shadow-md hover:bg-surface';
  return (
    <dialog
      ref={ref}
      aria-label="照片放大檢視"
      className="fx-lightbox"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      onKeyDown={(e) => {
        // 全站按 Esc 會回首頁；看照片時 Esc 只關照片
        if (e.key === 'Escape') e.stopPropagation();
        if (n > 1 && e.key === 'ArrowLeft') go(-1);
        if (n > 1 && e.key === 'ArrowRight') go(1);
      }}
      // 兩指放大後，單指拖曳是在移動畫面，不切換照片
      onTouchStart={(e) => (startX.current = e.touches.length === 1 && (window.visualViewport?.scale ?? 1) <= 1.01 ? e.touches[0].clientX : null)}
      onTouchEnd={(e) => {
        if (startX.current === null || n < 2) return;
        const dx = e.changedTouches[0].clientX - startX.current;
        startX.current = null;
        if (Math.abs(dx) > 48) go(dx < 0 ? 1 : -1);
      }}
    >
      <figure className="pointer-events-none flex h-full flex-col items-center justify-center gap-3">
        <img key={item.src} src={item.src} alt={item.alt} className="fx-lightbox-img pointer-events-auto" />
        {/* 只顯示第幾張；照片說明留在 alt 給螢幕閱讀器 */}
        {n > 1 && <figcaption className="text-sm tabular-nums text-white" aria-live="polite">{i + 1} / {n}</figcaption>}
      </figure>
      <button type="button" onClick={() => ref.current?.close()} aria-label="關閉" className="absolute right-3 top-3 inline-flex h-12 w-12 items-center justify-center rounded-full bg-surface/90 text-brown shadow-md hover:bg-surface">
        <X className="h-5 w-5" />
      </button>
      {n > 1 && (
        <>
          <button type="button" onClick={() => go(-1)} aria-label="上一張" className={`${arrow} left-3`}><ChevronLeft className="h-6 w-6" /></button>
          <button type="button" onClick={() => go(1)} aria-label="下一張" className={`${arrow} right-3`}><ChevronRight className="h-6 w-6" /></button>
        </>
      )}
    </dialog>
  );
}
