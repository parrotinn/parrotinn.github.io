import { useEffect, useRef, useState, type ReactNode } from 'react';
import { isPrerender, reducedMotion } from '../utils/motion';

interface Step { title: string; desc: string; optional?: boolean }

/** 每一步亮起的間隔（毫秒）；第一步前也等這麼久，避開換頁淡入 */
const STEP_MS = 550;

/** 住宿流程：電腦左邊照片、右邊直向步驟，手機照片在上；捲到哪一步才亮哪一步，依序往下畫線 */
export function FlowTimeline({ steps, photo }: { steps: Step[]; photo: ReactNode }) {
  const ref = useRef<HTMLOListElement>(null);
  // 已亮起的步數；null 表示不播動畫，全部直接顯示
  const [lit, setLit] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || isPrerender || reducedMotion() || !('IntersectionObserver' in window)) return;
    const items = [...el.children];
    let seen = 0;
    let done = 0;
    let timer = 0;
    const tick = () => {
      timer = 0;
      if (done >= seen) return;
      setLit(++done);
      timer = window.setTimeout(tick, STEP_MS);
    };
    setLit(0);
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        seen = Math.max(seen, items.indexOf(e.target) + 1);
        io.unobserve(e.target);
      }
      if (!timer && done < seen) timer = window.setTimeout(tick, STEP_MS);
    }, { rootMargin: '0px 0px -12% 0px' });
    items.forEach((n) => io.observe(n));
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <div className="grid overflow-hidden rounded-2xl border border-line bg-surface md:grid-cols-[5fr_6fr]">
      {photo}
      <ol ref={ref} className="fx-flow p-5 lg:p-8">
        {steps.map((s, i) => (
          <li key={s.title} data-lit={lit === null ? undefined : i < lit}>
            <span className="fx-flow-node" aria-hidden="true">{i + 1}</span>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-ink">
                {s.title}
                {s.optional && (
                  <span className="ml-2 inline-block rounded-md bg-accent-soft px-2 text-xs font-semibold whitespace-nowrap text-brown">可不選</span>
                )}
              </h3>
              <p className="mt-0.5 text-sm leading-6 text-pretty text-ink-body">{s.desc}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
