import { useLayoutEffect, useRef } from 'react';
import { reducedMotion } from '../utils/motion';

const MOVE = { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)' };

/**
 * 目前選到的項目：底色塊（pill）滑過去，或底線（line）先拉長再縮過去。
 * 直接放在按鈕列裡面（那一列要是 relative），選到的按鈕要有 data-mark="true"；dep 改變時移動。
 */
export function SlideMark({ dep, line = false }: { dep: unknown; line?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    // 用 parentElement，不要用外框的 ref：第一次顯示時外框的 ref 還沒接上
    const box = el?.parentElement;
    const on = box?.querySelector<HTMLElement>('[data-mark="true"]');
    if (!el || !on || !box) return;
    const place = (move: boolean) => {
      const to = { x: on.offsetLeft, y: line ? on.offsetTop + on.offsetHeight - 2 : on.offsetTop, w: on.offsetWidth, h: line ? 2 : on.offsetHeight };
      const css = (r: typeof to) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
      const from = last.current;
      last.current = to;
      Object.assign(el.style, css(to));
      if (!move || !from || reducedMotion() || (from.x === to.x && from.y === to.y)) return;
      el.getAnimations().forEach((a) => a.cancel());
      const x = Math.min(from.x, to.x);
      const mid = { ...to, x, w: Math.max(from.x + from.w, to.x + to.w) - x };
      el.animate(line ? [css(from), css(mid), css(to)] : [css(from), css(to)], line ? { ...MOVE, easing: 'ease-in-out' } : MOVE);
    };
    place(true);
    // 換行、字體載入後按鈕大小會變，跟著對齊（不播動畫）
    const ro = new ResizeObserver(() => place(false));
    ro.observe(box);
    ro.observe(on);
    return () => ro.disconnect();
  }, [dep, line]);
  return <span ref={ref} aria-hidden="true" className={line ? 'fx-mark-line' : 'fx-mark-pill'} />;
}

/** 選到時勾勾一筆畫出來，按鈕跟著慢慢變寬 */
export const DrawCheck = ({ on }: { on: boolean }) => (
  <span className="fx-check" data-on={on} aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path pathLength={1} d="M4 12.5l5.5 5.5L20 6.5" />
    </svg>
  </span>
);
