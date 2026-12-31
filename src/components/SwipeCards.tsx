import { useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { reducedMotion } from '../utils/motion';
import { SlideMark } from './MotionParts';

export interface SwipeCardItem {
  id: string;
  /** 上方快速切換按鈕與卡片左上角的大字（例如時間、短標題） */
  label: string;
  /** 卡片內的小標題（可省略） */
  title?: string;
  description: ReactNode;
  /** 依是否為目前卡片回傳圖示 */
  icon: (active: boolean) => ReactNode;
  /** 卡片淺色底的 RGB，例如 '111, 168, 98' */
  tint?: string;
}

const tintOf = (rgb: string | undefined, alpha: number) => `rgba(${rgb ?? '200, 180, 150'}, ${alpha})`;

/** 左右滑動的介紹卡片（每日行程表、環境設備介紹共用） */
export interface SwipeCardGroup {
  label: string;
  /** 這個分類第一張卡片的位置 */
  start: number;
}

export function SwipeCards({ items, groups, prevLabel = '上一張', nextLabel = '下一張' }: {
  items: SwipeCardItem[];
  /** 有給的話，上方多一排分頁標籤，下排小按鈕只顯示目前分類的卡片 */
  groups?: SwipeCardGroup[];
  prevLabel?: string;
  nextLabel?: string;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const programmaticScrollRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);

  const scrollToItem = (idx: number) => {
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    setActiveIndex(clamped);
    const container = scrollerRef.current;
    const card = cardRefs.current[clamped];
    if (!container || !card) return;

    programmaticScrollRef.current = true;
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);

    // 用卡片相對於捲動容器的實際位置計算，讓選到的卡片正好置中
    const cRect = container.getBoundingClientRect();
    const kRect = card.getBoundingClientRect();
    const targetLeft =
      container.scrollLeft + (kRect.left - cRect.left) - (cRect.width - kRect.width) / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: reducedMotion() ? 'auto' : 'smooth' });

    scrollTimerRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 700);
  };

  const handleScroll = () => {
    if (programmaticScrollRef.current) return;
    const container = scrollerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const center = cRect.left + cRect.width / 2;
    let closestIdx = activeIndex;
    let bestDist = Infinity;
    cardRefs.current.forEach((el, idx) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dist = Math.abs(r.left + r.width / 2 - center);
      if (dist < bestDist) {
        bestDist = dist;
        closestIdx = idx;
      }
    });
    if (closestIdx !== activeIndex) setActiveIndex(closestIdx);
  };

  if (items.length === 0) return null;

  // 目前卡片屬於哪個分類（最後一個 start <= activeIndex 的分類）
  const groupIdx = groups ? groups.reduce((g, grp, i) => (grp.start <= activeIndex ? i : g), 0) : -1;
  const groupStart = groups ? groups[groupIdx].start : 0;
  const groupEnd = groups ? (groups[groupIdx + 1]?.start ?? items.length) : items.length;

  return (
    <div className="space-y-6">
      {/* 分類分頁標籤：選中的下方有底線 */}
      {groups && (
        <div role="tablist" className="relative grid grid-cols-3 border-b border-line sm:flex sm:gap-6">
          <SlideMark dep={groupIdx} line />
          {groups.map((grp, i) => {
            const isActive = i === groupIdx;
            return (
              <button
                key={grp.label}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-mark={isActive}
                onClick={() => scrollToItem(grp.start)}
                className={`ui-line transition-colors ${
                  isActive
                    ? 'text-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {grp.label}
              </button>
            );
          })}
        </div>
      )}

      {/* 快速切換按鈕（有分類時只顯示目前分類的卡片） */}
      <div className="relative flex flex-wrap items-center gap-2">
        <SlideMark key={groupIdx} dep={activeIndex} />
        {items.map((item, idx) => {
          if (idx < groupStart || idx >= groupEnd) return null;
          const isActive = idx === activeIndex;
          return (
            <button
              key={item.id}
              type="button"
              data-mark={isActive}
              onClick={() => scrollToItem(idx)}
              className={`ui-pick transition-colors duration-200 ${
                isActive
                  ? 'text-white'
                  : 'bg-accent-soft text-ink-muted ring-1 ring-inset ring-line hover:bg-brown/10 hover:text-brown'
              }`}
            >
              <span className="fx-mark-text">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* 左右滑動的卡片列，前後各放一張隱形卡片，讓第一張和最後一張也能置中 */}
      <div className="relative">
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const next = Math.max(0, Math.min(items.length - 1, activeIndex + (e.key === 'ArrowRight' ? 1 : -1)));
            scrollToItem(next);
            cardRefs.current[next]?.focus({ preventScroll: true });
          }}
          className="flex snap-x snap-mandatory items-center gap-4 overflow-x-auto overflow-y-hidden py-6"
          style={{ scrollbarWidth: 'none' }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none w-[calc(50%-128px-1rem)] shrink-0 sm:w-[calc(50%-144px-1rem)]"
          />

          {items.map((item, idx) => {
            const isActive = idx === activeIndex;
            const tint = tintOf(item.tint, isActive ? 0.16 : 0.12);
            return (
              <button
                key={item.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => scrollToItem(idx)}
                className={`snap-center shrink-0 rounded-2xl border p-5 text-left transition-all duration-300 ease-out ${
                  isActive
                    ? 'w-64 scale-105 border-brown shadow-lg sm:w-72'
                    : 'w-64 scale-90 border-line opacity-75 hover:opacity-95 sm:w-72'
                }`}
                style={{
                  // 白底上疊一層淡淡的主題色
                  backgroundImage: `linear-gradient(${tint}, ${tint})`,
                  backgroundColor: '#ffffff',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-bold tracking-tight transition-all duration-300 ${
                      isActive ? 'text-2xl text-brown' : 'text-lg text-ink-muted'
                    }`}
                  >
                    {item.label}
                  </span>
                  <div
                    data-on={isActive}
                    className={`fx-ico flex shrink-0 items-center justify-center rounded-xl transition-all duration-300 ${
                      isActive
                        ? 'h-12 w-12 bg-accent-soft text-brown'
                        : 'h-9 w-9 bg-accent-soft text-ink-muted'
                    }`}
                  >
                    {item.icon(isActive)}
                  </div>
                </div>

                {item.title && (
                  <h4
                    className={`mt-3 font-semibold transition-all duration-300 ${
                      isActive ? 'text-lg text-ink' : 'text-sm text-ink-body'
                    }`}
                  >
                    {item.title}
                  </h4>
                )}
                <p
                  className={`mt-1.5 leading-relaxed transition-all duration-300 ${
                    isActive ? 'text-sm text-ink-body' : 'line-clamp-2 text-xs text-ink-muted'
                  }`}
                >
                  {item.description}
                </p>
              </button>
            );
          })}

          <div
            aria-hidden="true"
            className="pointer-events-none w-[calc(50%-128px-1rem)] shrink-0 sm:w-[calc(50%-144px-1rem)]"
          />
        </div>

        {/* 左右切換：放在目前卡片外側（置中卡片寬 w-64／w-72 再放大 1.05 倍），不擋到卡片內文；底色 75% 透明 */}
        {[
          { dir: -1, label: prevLabel, pos: 'left-[max(0px,calc(50%-134px-46px))] sm:left-[calc(50%-151px-52px)]', Icon: ChevronLeft, hidden: activeIndex === 0 },
          { dir: 1, label: nextLabel, pos: 'right-[max(0px,calc(50%-134px-46px))] sm:right-[calc(50%-151px-52px)]', Icon: ChevronRight, hidden: activeIndex === items.length - 1 },
        ].map(({ dir, label, pos, Icon, hidden }) => (
          <button
            key={label}
            type="button"
            onClick={() => scrollToItem(activeIndex + dir)}
            aria-label={label}
            tabIndex={hidden ? -1 : 0}
            className={`ui-hit absolute top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong bg-white/25 text-brown shadow-sm backdrop-blur-sm transition-opacity hover:bg-white/45 ${pos} ${
              hidden ? 'pointer-events-none opacity-0' : 'opacity-100'
            }`}
          >
            <Icon className="h-5 w-5" />
          </button>
        ))}
      </div>
      <div className="mx-auto flex max-w-xs items-center gap-3">
        <div className="fx-progress flex-1" aria-hidden="true">
          <i style={{ transform: `scaleX(${(activeIndex + 1) / items.length})` }} />
        </div>
        <span className="text-xs tabular-nums text-ink-muted">{activeIndex + 1} / {items.length}</span>
      </div>
    </div>
  );
}
