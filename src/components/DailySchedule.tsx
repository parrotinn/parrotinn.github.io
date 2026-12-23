import { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Eye,
  Moon,
  Sparkles,
  Sun,
  Utensils,
  Wind,
} from 'lucide-react';
import type { DailyScheduleSlot, MediaAsset } from '../types/inn';

// 每個時段卡片的淺色底（高透明度），依內容配色
const SLOT_TINT: Record<string, string> = {
  'sch-0900': '111, 168, 98', // 森林環境音晨喚：森林綠
  'sch-1000': '108, 172, 210', // 整理飲食及住宿環境：清潔水藍
  'sch-1400': '242, 160, 70', // 水果下午茶：水果橘
  'sch-1600': '170, 140, 210', // 輕音樂午睡：柔和薰衣草
  'sch-2000': '96, 180, 170', // 晚間整理：薄荷青
  'sch-2100': '128, 130, 134', // 舒眠音樂助眠：淺灰（白底上只疊 12–16%，維持淺淺白白的感覺）
  'sch-2200': '150, 140, 175', // 寂靜柔光睡眠：月光灰紫
};
const tintOf = (id: string, alpha: number) =>
  `rgba(${SLOT_TINT[id] ?? '200, 180, 150'}, ${alpha})`;

interface DailyScheduleProps {
  slots: DailyScheduleSlot[];
  media: MediaAsset[];
}

function ScheduleIcon({
  iconKey,
  className,
}: {
  iconKey: DailyScheduleSlot['illustrationKey'];
  className?: string;
}) {
  switch (iconKey) {
    case 'wake':
      return <Sun className={className} />;
    case 'breakfast':
      return <Coffee className={className} />;
    case 'clean':
      return <Sparkles className={className} />;
    case 'freeflight':
      return <Wind className={className} />;
    case 'dinner':
      return <Utensils className={className} />;
    case 'check':
      return <Eye className={className} />;
    case 'sleep':
      return <Moon className={className} />;
    default:
      return <Clock className={className} />;
  }
}

// media 保留在 props 以相容既有呼叫
export function DailySchedule({ slots }: DailyScheduleProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const programmaticScrollRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);

  const scrollToSlot = (idx: number) => {
    const clamped = Math.max(0, Math.min(slots.length - 1, idx));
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
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });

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
      const elCenter = r.left + r.width / 2;
      const dist = Math.abs(elCenter - center);
      if (dist < bestDist) {
        bestDist = dist;
        closestIdx = idx;
      }
    });
    if (closestIdx !== activeIndex) {
      setActiveIndex(closestIdx);
    }
  };

  if (slots.length === 0) return null;

  return (
    <div className="space-y-6">
      {/* Quick Time Selector Dots / Labels */}
      <div className="flex flex-wrap items-center gap-2">
          {slots.map((slot, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={slot.id}
                type="button"
                onClick={() => scrollToSlot(idx)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-300 ${
                  isActive
                    ? 'scale-105 bg-[#3D2B1F] text-white shadow-sm'
                    : 'bg-[#EFE7D8] text-[#5B5043] hover:bg-[#E4D9C5]'
                }`}
              >
                {slot.time}
              </button>
            );
          })}
      </div>

      {/* Horizontal Swipeable Timeline Strip with Invisible Edge Spacers for True Centering */}
      <div className="relative">
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex snap-x snap-mandatory items-center gap-4 overflow-x-auto py-6"
        style={{ scrollbarWidth: 'thin' }}
      >
        {/* Invisible leading spacer card so 09:00 can center cleanly */}
        <div
          aria-hidden="true"
          className="pointer-events-none w-[calc(50%-128px-1rem)] shrink-0 sm:w-[calc(50%-144px-1rem)]"
        />

        {slots.map((slot, idx) => {
          const isActive = idx === activeIndex;
          return (
            <button
              key={slot.id}
              ref={(el) => {
                cardRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => scrollToSlot(idx)}
              className={`snap-center shrink-0 rounded-2xl border p-5 text-left transition-all duration-300 ease-out ${
                isActive
                  ? 'w-64 scale-105 border-[#3D2B1F] shadow-lg sm:w-72'
                  : 'w-64 scale-90 border-[#28221B]/12 opacity-75 hover:opacity-95 sm:w-72'
              }`}
              style={{
                // 白底上疊一層淡淡的主題色
                backgroundImage: `linear-gradient(${tintOf(slot.id, isActive ? 0.16 : 0.12)}, ${tintOf(slot.id, isActive ? 0.16 : 0.12)})`,
                backgroundColor: '#ffffff',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-bold tracking-tight transition-all duration-300 ${
                    isActive ? 'text-2xl text-[#3D2B1F]' : 'text-lg text-[#6A5F50]'
                  }`}
                >
                  {slot.time}
                </span>
                <div
                  className={`flex items-center justify-center rounded-xl transition-all duration-300 ${
                    isActive
                      ? 'h-12 w-12 bg-[#EFE6DA] text-[#3D2B1F]'
                      : 'h-9 w-9 bg-[#EFE7D8] text-[#7D7161]'
                  }`}
                >
                  <ScheduleIcon
                    iconKey={slot.illustrationKey}
                    className={isActive ? 'h-6 w-6' : 'h-4 w-4'}
                  />
                </div>
              </div>

              <h4
                className={`mt-3 font-semibold transition-all duration-300 ${
                  isActive ? 'text-lg text-[#28221B]' : 'text-sm text-[#544A3E]'
                }`}
              >
                {slot.title}
              </h4>
              <p
                className={`mt-1.5 leading-relaxed transition-all duration-300 ${
                  isActive ? 'text-sm text-[#574D40]' : 'line-clamp-2 text-xs text-[#7D7161]'
                }`}
              >
                {slot.description}
              </p>
            </button>
          );
        })}

        {/* Invisible trailing spacer card so 21:00 and 22:00 can center cleanly */}
        <div
          aria-hidden="true"
          className="pointer-events-none w-[calc(50%-128px-1rem)] shrink-0 sm:w-[calc(50%-144px-1rem)]"
        />
      </div>

      {/* 左右切換：放在目前卡片外側（置中卡片寬 w-64／w-72 再放大 1.05 倍），不擋到卡片內文；底色 75% 透明 */}
      {[
        { dir: -1, label: '上一個時段', pos: 'left-[max(0px,calc(50%-134px-46px))] sm:left-[calc(50%-151px-52px)]', Icon: ChevronLeft, hidden: activeIndex === 0 },
        { dir: 1, label: '下一個時段', pos: 'right-[max(0px,calc(50%-134px-46px))] sm:right-[calc(50%-151px-52px)]', Icon: ChevronRight, hidden: activeIndex === slots.length - 1 },
      ].map(({ dir, label, pos, Icon, hidden }) => (
        <button
          key={label}
          type="button"
          onClick={() => scrollToSlot(activeIndex + dir)}
          aria-label={label}
          tabIndex={hidden ? -1 : 0}
          className={`absolute top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#3D2B1F]/20 bg-white/25 text-[#3D2B1F] shadow-sm backdrop-blur-sm transition-opacity hover:bg-white/45 ${pos} ${
            hidden ? 'pointer-events-none opacity-0' : 'opacity-100'
          }`}
        >
          <Icon className="h-5 w-5" />
        </button>
      ))}
      </div>
    </div>
  );
}
