import { lazy, Suspense, useState } from 'react';
import { Maximize, Minimize, Orbit, RotateCcw } from 'lucide-react';
import type { InteractiveObjectId } from '../types/inn';
import { useTourFullscreen } from '../utils/useTourFullscreen';
import { CageTour } from './CageTour';
import { StreetViewTour } from './StreetViewTour';

const SceneViewport = lazy(() => import('./SceneViewport').then((m) => ({ default: m.SceneViewport })));

type Mode = 'cage' | 'photo' | 'model';

/** 模型導覽：平常只放一張圖，按全螢幕才載入模型（原本模型首頁的畫面：標籤、重置視角、環繞展示都在這裡） */
function ModelTour({ onSelectObject }: { onSelectObject: (id: InteractiveObjectId) => void }) {
  const { rootRef, full, setFull } = useTourFullscreen();
  const [ready, setReady] = useState(false);
  const [reset, setReset] = useState(0);
  const [showcase, setShowcase] = useState(false);
  const open = () => {
    setReady(false);
    setReset(0);
    setShowcase(false);
    setFull(true);
  };
  const pick = (id: InteractiveObjectId) => {
    window.history.replaceState(null, ''); // 要換頁了：不用再退回全螢幕前的那一步
    setFull(false);
    onSelectObject(id);
  };
  const tool = 'inline-flex min-h-11 items-center gap-1.5 rounded-full bg-black/45 px-4 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-black/60';
  return (
    <div
      ref={rootRef}
      data-no-swipe
      data-model-tour={full ? (ready ? 'ready' : 'loading') : 'poster'}
      className={`select-none overflow-hidden bg-canvas ${
        full ? 'fixed inset-0 z-[200] h-dvh w-full' : 'relative h-[70vh] min-h-[420px] w-full rounded-2xl border border-line'
      }`}
    >
      {full && (
        <Suspense fallback={null}>
          <SceneViewport
            selectedObjectId={null}
            onSelectObject={pick}
            onSceneReady={() => setReady(true)}
            onWebglError={() => setReady(true)}
            resetViewSignal={reset}
            showcase={showcase}
          />
        </Suspense>
      )}
      {!(full && ready) && (
        <picture>
          <source media="(max-aspect-ratio: 3/4)" srcSet={import.meta.env.BASE_URL + 'assets/optimized/loading_home_mobile.webp'} />
          <img
            src={import.meta.env.BASE_URL + 'assets/optimized/loading_home.webp'}
            alt="三樓 3D 模型：房間和陽台在草地中間"
            className="absolute inset-0 h-full w-full object-cover"
          />
        </picture>
      )}
      {!full && (
        <button type="button" onClick={open} aria-label="全螢幕看模型" className="absolute inset-0 grid place-items-center">
          <span className="inline-flex min-h-12 items-center gap-2 rounded-full border border-white/70 bg-white/80 px-6 text-base font-bold text-brown shadow-md backdrop-blur-md">
            <Maximize className="h-5 w-5" />
            全螢幕看模型
          </span>
        </button>
      )}
      {full && !ready && (
        <p role="status" className="absolute inset-0 grid place-items-center text-xl font-medium tracking-[0.2em] text-white [text-shadow:0_1px_8px_rgba(20,22,15,0.7)]">
          即將抵達鸚鵡客棧
        </p>
      )}
      {full && (
        <>
          <div className="absolute right-[max(12px,env(safe-area-inset-right))] top-[max(12px,env(safe-area-inset-top))] z-40 flex gap-2">
            <button type="button" className={tool} onClick={() => { setShowcase(false); setReset((n) => n + 1); }}>
              <RotateCcw className="h-4 w-4" />
              重置視角
            </button>
            <button type="button" className={tool} aria-pressed={showcase} onClick={() => setShowcase(!showcase)}>
              <Orbit className="h-4 w-4" />
              {showcase ? '停止環繞' : '環繞展示'}
            </button>
            <button type="button" aria-label="離開全螢幕" className={`${tool} px-3`} onClick={() => setFull(false)}>
              <Minimize className="h-5 w-5" />
            </button>
          </div>
          {!showcase && (
            <p className="pointer-events-none absolute bottom-[max(12px,env(safe-area-inset-bottom))] left-3 z-20 mr-3 rounded-xl border border-line bg-surface/90 px-3.5 py-2 text-xs font-medium text-ink-body shadow-sm">
              <span className="hidden [@media(pointer:fine)]:inline">拖曳平移・滾輪縮放・⌘＋拖曳旋轉視角・點模型上的標籤看介紹</span>
              <span className="[@media(pointer:fine)]:hidden">單指平移・雙指轉動旋轉、捏合縮放、上下滑調俯角・點模型上的標籤看介紹</span>
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** 3D導覽：鳥籠導覽／實景照片／模型導覽切換 */
export function Tour3D({ onSelectObject }: { onSelectObject: (id: InteractiveObjectId) => void }) {
  const [mode, setMode] = useState<Mode>(() => {
    // 新首頁的連結帶 #cage、#model，直接打開那一種導覽
    const h = window.location.hash.slice(1);
    return h === 'cage' || h === 'model' ? h : 'photo';
  });
  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-full border border-line bg-white p-1">
        {(
          [
            ['cage', '鳥籠導覽'],
            ['photo', '實景照片'],
            ['model', '模型導覽'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={`min-h-9 rounded-full px-4 text-sm font-semibold transition-colors ${
              mode === id ? 'bg-brown-warm text-white' : 'text-ink hover:bg-ink/5'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'cage' && <CageTour />}
      {mode === 'photo' && <StreetViewTour />}
      {mode === 'model' && <ModelTour onSelectObject={onSelectObject} />}
    </div>
  );
}
