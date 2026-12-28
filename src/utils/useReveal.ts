import { useLayoutEffect, type RefObject } from 'react';
import { isPrerender, reducedMotion } from './motion';

const CARD = '.rounded-2xl.border';

/**
 * 換頁淡入＋捲動進場。
 * - 第一屏的內容不藏，不拖慢首次顯示；只有畫面以下的卡片才淡入。
 * - 用 data-rv 屬性而不是 class，React 重畫時不會互相覆蓋；播完就移除，不留下 transform。
 * - 包在大卡片裡的小卡片預設跟著大卡片一起出現；加上 data-rv-self 就會自己單獨進場。
 * - 沒有 JS、預先產生頁面、減少動態效果時，內容一律直接顯示。
 */
export function useReveal(ref: RefObject<HTMLElement | null>, routeKey: string) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || isPrerender || reducedMotion() || !('IntersectionObserver' in window)) return;

    el.animate([{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], {
      duration: 280,
      easing: 'cubic-bezier(.22,1,.36,1)',
    });

    const targets = [...el.querySelectorAll<HTMLElement>(CARD)].filter(
      (n) => (!n.parentElement?.closest(CARD) || n.hasAttribute('data-rv-self')) && !n.closest('dialog') && n.getBoundingClientRect().top > innerHeight,
    );
    const timers: number[] = [];
    const io = new IntersectionObserver(
      (entries) => {
        let i = 0;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const n = e.target as HTMLElement;
          io.unobserve(n);
          const delay = Math.min(i++, 5) * 70;
          timers.push(window.setTimeout(() => (n.dataset.rv = 'in'), delay));
          timers.push(window.setTimeout(() => delete n.dataset.rv, delay + 600));
        }
      },
      // 門檻用 0：很高的卡片（例如住宿價格）在手機上也一定會觸發
      { threshold: 0, rootMargin: '0px 0px -48px 0px' },
    );
    targets.forEach((n) => {
      n.dataset.rv = 'pre';
      io.observe(n);
    });
    return () => {
      io.disconnect();
      timers.forEach(clearTimeout);
      targets.forEach((n) => delete n.dataset.rv);
    };
  }, [ref, routeKey]);
}
