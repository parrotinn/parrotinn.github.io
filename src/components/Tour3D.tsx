import { useState } from 'react';
import type { InteractiveObjectId } from '../types/inn';
import { CageTour } from './CageTour';
import { SceneViewport } from './SceneViewport';
import { StreetViewTour } from './StreetViewTour';

/** 3D導覽：鳥籠導覽／實景照片／室內模型切換；室內模型跟首頁是同一個模型畫面，點標籤一樣會進到介紹頁 */
export function Tour3D({ onSelectObject }: { onSelectObject: (id: InteractiveObjectId) => void }) {
  const [mode, setMode] = useState<'cage' | 'photo' | 'model'>('photo');
  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-xl border border-line bg-white p-1">
        {(
          [
            ['cage', '鳥籠導覽'],
            ['photo', '實景照片'],
            ['model', '室內模型'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={`min-h-9 rounded-lg px-4 text-sm font-semibold transition-colors ${
              mode === id ? 'bg-brown-warm text-white' : 'text-ink hover:bg-ink/5'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'cage' && <CageTour />}
      {mode === 'photo' && <StreetViewTour />}
      {mode === 'model' && (
        <div data-no-swipe className="h-[70vh] min-h-[420px] w-full overflow-hidden rounded-2xl border border-line">
          <SceneViewport selectedObjectId={null} onSelectObject={onSelectObject} />
        </div>
      )}
    </div>
  );
}
