import { Apple, Clock, Moon, Music, Sparkles, Sun } from 'lucide-react';
import type { DailyScheduleSlot, MediaAsset } from '../types/inn';
import { SwipeCards } from './SwipeCards';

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

interface DailyScheduleProps {
  slots: DailyScheduleSlot[];
  media: MediaAsset[];
}

/** 月亮加音符（舒眠音樂）；線條粗細和 lucide 圖示相同 */
const MoonMusic = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
    <path d="M20.5 14.5A8.5 8.5 0 1 1 10 4a6.8 6.8 0 0 0 10.5 10.5z" />
    <circle cx="15.5" cy="9" r="1.5" />
    <path d="M17 9V2.5l4 1.200" />
  </svg>
);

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
    case 'clean':
      return <Sparkles className={className} />;
    case 'fruit':
      return <Apple className={className} />;
    case 'music':
      return <Music className={className} />;
    case 'lullaby':
      return <MoonMusic className={className} />;
    case 'sleep':
      return <Moon className={className} />;
    default:
      return <Clock className={className} />;
  }
}

// media 保留在 props 以相容既有呼叫
export function DailySchedule({ slots }: DailyScheduleProps) {
  return (
    <SwipeCards
      prevLabel="上一個時段"
      nextLabel="下一個時段"
      items={slots.map((slot) => ({
        id: slot.id,
        label: slot.time,
        title: slot.title,
        description: slot.description,
        tint: SLOT_TINT[slot.id],
        icon: (active) => (
          <ScheduleIcon iconKey={slot.illustrationKey} className={`fx-ico-${slot.illustrationKey} ${active ? 'h-6 w-6' : 'h-4 w-4'}`} />
        ),
      }))}
    />
  );
}
