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

export function DailySchedule({ slots, media }: DailyScheduleProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const programmaticScrollRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);
  const mediaMap = new Map(media.map((m) => [m.id, m]));

  const scrollToSlot = (idx: number) => {
    const clamped = Math.max(0, Math.min(slots.length - 1, idx));
    setActiveIndex(clamped);
    const container = scrollerRef.current;
    const card = cardRefs.current[clamped];
    if (!container || !card) return;

    programmaticScrollRef.current = true;
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);

    const targetLeft = card.offsetLeft - container.clientWidth / 2 + card.offsetWidth / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });

    scrollTimerRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 450);
  };

  const handleScroll = () => {
    if (programmaticScrollRef.current) return;
    const container = scrollerRef.current;
    if (!container) return;
    const center = container.scrollLeft + container.clientWidth / 2;
    let closestIdx = activeIndex;
    let bestDist = Infinity;
    cardRefs.current.forEach((el, idx) => {
      if (!el) return;
      const elCenter = el.offsetLeft + el.offsetWidth / 2;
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

  const activeSlot = slots[activeIndex] ?? slots[0];
  if (!activeSlot) return null;

  const activeMedia = activeSlot.mediaId ? mediaMap.get(activeSlot.mediaId) : undefined;

  return (
    <div className="space-y-6">
      {/* Quick Time Selector Dots / Labels */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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
                    ? 'scale-105 bg-[#B84A2A] text-white shadow-sm'
                    : 'bg-[#EFE7D8] text-[#5B5043] hover:bg-[#E4D9C5]'
                }`}
              >
                {slot.time}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => scrollToSlot(activeIndex - 1)}
            disabled={activeIndex === 0}
            aria-label="上一個時段"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#28221B]/15 bg-white text-[#28221B] disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollToSlot(activeIndex + 1)}
            disabled={activeIndex === slots.length - 1}
            aria-label="下一個時段"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#28221B]/15 bg-white text-[#28221B] disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Horizontal Swipeable Timeline Strip with Invisible Edge Spacers for True Centering */}
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex snap-x snap-mandatory items-center gap-4 overflow-x-auto py-6"
        style={{ scrollbarWidth: 'thin' }}
      >
        {/* Invisible leading spacer card so 09:00 can center cleanly */}
        <div
          aria-hidden="true"
          className="pointer-events-none w-[calc(50%-160px)] shrink-0 sm:w-[calc(50%-176px)]"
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
                  ? 'w-72 scale-105 border-[#B84A2A] bg-white shadow-lg sm:w-80'
                  : 'w-56 scale-90 border-[#28221B]/12 bg-[#F9F4EA] opacity-70 hover:opacity-95'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-bold tracking-tight transition-all duration-300 ${
                    isActive ? 'text-2xl text-[#B84A2A]' : 'text-lg text-[#6A5F50]'
                  }`}
                >
                  {slot.time}
                </span>
                <div
                  className={`flex items-center justify-center rounded-xl transition-all duration-300 ${
                    isActive
                      ? 'h-12 w-12 bg-[#FBF1EC] text-[#B84A2A]'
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
          className="pointer-events-none w-[calc(50%-160px)] shrink-0 sm:w-[calc(50%-176px)]"
        />
      </div>

      {/* Expanded Focal Detail Card */}
      <div
        className={`rounded-2xl border border-[#28221B]/12 bg-white p-5 sm:p-6 ${
          activeMedia?.url ? 'grid items-center gap-5 sm:grid-cols-12' : 'flex items-start gap-4'
        }`}
      >
        {activeMedia?.url ? (
          <div className="overflow-hidden rounded-xl border border-[#28221B]/10 sm:col-span-5">
            <img
              src={activeMedia.url}
              alt={activeMedia.alt}
              className="block h-auto w-full"
              referrerPolicy="no-referrer"
            />
          </div>
        ) : (
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#EFE5D5] text-[#B84A2A]">
            <ScheduleIcon iconKey={activeSlot.illustrationKey} className="h-6 w-6" />
          </div>
        )}

        <div className={`flex flex-col justify-center ${activeMedia?.url ? 'sm:col-span-7' : 'flex-1'}`}>
          <div className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-[#FBF1EC] px-2.5 py-1 text-xs font-semibold text-[#B84A2A]">
            <Clock className="h-3.5 w-3.5" />
            <span>每日 {activeSlot.time}</span>
          </div>
          <h3 className="mt-2.5 text-xl font-bold text-[#28221B]">{activeSlot.title}</h3>
          <p className="mt-2 text-sm leading-relaxed text-[#4F463B]">
            {activeSlot.description}
          </p>
          {activeSlot.detailNote && (
            <p className="mt-3 rounded-xl bg-[#F6F1E6] px-3.5 py-2.5 text-xs text-[#5E5346]">
              補充說明：{activeSlot.detailNote}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
