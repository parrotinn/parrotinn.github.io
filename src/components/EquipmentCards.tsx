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

/** 園區導覽下方的設備介紹：每段（我們的服務、硬裝、軟裝）一組左右滑動卡片 */
export function EquipmentCards({
  sections,
  renderText,
}: {
  sections: EquipmentSection[];
  renderText: (text: string) => ReactNode;
}) {
  return (
    <div className="mb-6 space-y-4">
      {sections.map((sec) => (
        <section
          key={sec.heading}
          className="space-y-4 rounded-2xl border border-[#28221B]/10 bg-[#FAF6EE]/70 p-5 sm:p-6"
        >
          <h3 className="text-base font-bold text-[#28221B]">{sec.heading}</h3>
          <SwipeCards
            items={sec.items.map((it) => {
              const Icon = ICONS[it.icon];
              return {
                id: it.id,
                label: it.label,
                description: renderText(it.text),
                tint: it.tint,
                icon: (active: boolean) => <Icon className={active ? 'h-6 w-6' : 'h-4 w-4'} />,
              };
            })}
          />
        </section>
      ))}
    </div>
  );
}
