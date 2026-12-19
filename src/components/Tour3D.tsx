import { useState } from 'react';
import { ModelWalkTour } from './ModelWalkTour';
import { StreetViewTour } from './StreetViewTour';

/** 3D導覽：實景照片版／室內模型版切換（一次只掛載一個，避免同時佔用兩個 WebGL） */
export function Tour3D() {
  const [mode, setMode] = useState<'photo' | 'model'>('photo');
  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-xl border border-[#28221B]/12 bg-white p-1">
        {(
          [
            ['photo', '實景照片'],
            ['model', '室內模型'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMode(id)}
            className={`min-h-9 rounded-lg px-4 text-sm font-semibold transition-colors ${
              mode === id ? 'bg-[#3D2B1F] text-white' : 'text-[#28221B] hover:bg-[#28221B]/5'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'photo' ? <StreetViewTour /> : <ModelWalkTour />}
    </div>
  );
}
