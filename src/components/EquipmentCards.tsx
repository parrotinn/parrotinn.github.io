import {
  Bird,
  CalendarClock,
  Car,
  DoorClosed,
  Fan,
  GlassWater,
  Lightbulb,
  Palette,
  Puzzle,
  Sparkles,
  SquareParking,
  SunMedium,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { EquipmentSection } from '../types/inn';
import { SwipeCards } from './SwipeCards';

const ICONS: Record<EquipmentSection['items'][number]['icon'], LucideIcon> = {
  parking: SquareParking,
  shuttle: Car,
  schedule: CalendarClock,
  window: DoorClosed,
  palette: Palette,
  sun: SunMedium,
  smart: Lightbulb,
  fan: Fan,
  toys: Puzzle,
  bird: Bird,
  water: GlassWater,
  clean: Sparkles,
};

/** 園區導覽下方的設備介紹：三個分類（我們的服務、硬裝、軟裝）合成一組 12 張左右滑動卡片，上方用分頁標籤切換分類 */
export function EquipmentCards({
  sections,
  renderText,
}: {
  sections: EquipmentSection[];
  renderText: (text: string) => ReactNode;
}) {
  const groups = sections.reduce<{ label: string; start: number }[]>((acc, sec, i) => {
    const prev = acc[i - 1];
    acc.push({ label: sec.heading, start: prev ? prev.start + sections[i - 1].items.length : 0 });
    return acc;
  }, []);
  const items = sections.flatMap((sec) =>
    sec.items.map((it) => {
      const Icon = ICONS[it.icon];
      return {
        id: it.id,
        label: it.label,
        description: renderText(it.text),
        tint: it.tint,
        icon: (active: boolean) => <Icon className={active ? 'h-6 w-6' : 'h-4 w-4'} />,
      };
    }),
  );
  return (
    <div className="mb-6 rounded-2xl border border-[#28221B]/10 bg-[#FAF6EE]/70 p-5 sm:p-6">
      <SwipeCards items={items} groups={groups} />
    </div>
  );
}
