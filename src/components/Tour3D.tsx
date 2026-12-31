import { lazy, Suspense, useEffect, useState } from 'react';
import { Footprints, Maximize, Minimize, Orbit, RotateCcw } from 'lucide-react';
import type { NavCategoryId } from '../types/inn';
import { useTourFullscreen } from '../utils/useTourFullscreen';
import { CageTour } from './CageTour';
import { StreetViewTour } from './StreetViewTour';

const SceneViewport = lazy(() => import('./SceneViewport').then((m) => ({ default: m.SceneViewport })));

type Mode = 'cage' | 'balcony' | 'photo' | 'model';

/** 模型導覽：切到這個分頁就開始載入；載好前先放一張圖。只看模型，不放物件標籤 */
function ModelTour() {
  const { rootRef, full, setFull } = useTourFullscreen();
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  // 載得很快時也讓霧化畫面和文字停一下，才看得出「霧 → 清晰」
  const [mountedAt] = useState(() => performance.now());
  useEffect(() => {
    if (!loaded) return;
    const id = window.setTimeout(() => setReady(true), Math.max(0, 1200 - (performance.now() - mountedAt)));
    return () => window.clearTimeout(id);
  }, [loaded, mountedAt]);
  const [reset, setReset] = useState(0);
  const [mode, setMode] = useState<'free' | 'walk' | 'orbit'>('free');
  const chip = (on: boolean) =>
    `inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold backdrop-blur-sm transition-colors sm:text-sm ${
      on ? 'bg-white text-ink shadow' : 'bg-black/45 text-white hover:bg-black/60'
    }`;
  return (
    <div
      ref={rootRef}
      data-no-swipe
      data-model-tour={`${ready ? 'ready' : 'loading'} ${mode}`}
      className={`select-none overflow-hidden bg-canvas ${
        full ? 'fixed inset-0 z-[200] h-dvh w-full' : 'relative h-[70vh] min-h-[420px] w-full rounded-2xl border border-line'
      }`}
    >
      <Suspense fallback={null}>
        <SceneViewport
          selectedObjectId={null}
          onSceneReady={() => setLoaded(true)}
          onWebglError={() => setLoaded(true)}
          resetViewSignal={reset}
          showcase={mode === 'orbit'}
          walk={mode === 'walk'}
        />
      </Suspense>
      {/* 載入時：底圖霧化＋文字；載好後文字淡出、霧慢慢散開，再換成真正的模型 */}
      <picture
        className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ${ready ? 'opacity-0 delay-[900ms]' : ''}`}
      >
        <source media="(max-aspect-ratio: 3/4)" srcSet={import.meta.env.BASE_URL + 'assets/optimized/loading_home_mobile.webp'} />
        <img
          src={import.meta.env.BASE_URL + 'assets/optimized/loading_home.webp'}
          alt=""
          className={`h-full w-full object-cover transition-[filter,scale] duration-[1400ms] ease-out ${
            ready ? 'scale-100 blur-[0px]' : 'scale-[1.06] blur-[14px]'
          }`}
        />
      </picture>
      <p
        role="status"
        aria-hidden={ready}
        className={`pointer-events-none absolute inset-0 grid place-items-center text-xl font-medium tracking-[0.2em] text-white transition-opacity duration-500 [text-shadow:0_1px_8px_rgba(20,22,15,0.7)] ${
          ready ? 'opacity-0' : ''
        }`}
      >
        即將抵達鸚鵡客棧
      </p>
      {ready && (
        <div className="absolute left-[max(12px,env(safe-area-inset-left))] right-[max(12px,env(safe-area-inset-right))] top-[max(12px,env(safe-area-inset-top))] z-40 flex flex-wrap gap-1.5 sm:justify-end">
          <button type="button" className={chip(mode === 'walk')} aria-pressed={mode === 'walk'} onClick={() => setMode(mode === 'walk' ? 'free' : 'walk')}>
            <Footprints className="h-4 w-4" />
            {mode === 'walk' ? '停止參觀' : '參觀視角'}
          </button>
          <button type="button" className={chip(mode === 'orbit')} aria-pressed={mode === 'orbit'} onClick={() => setMode(mode === 'orbit' ? 'free' : 'orbit')}>
            <Orbit className="h-4 w-4" />
            {mode === 'orbit' ? '停止環繞' : '環繞展示'}
          </button>
          <button type="button" className={chip(false)} onClick={() => { setMode('free'); setReset((n) => n + 1); }}>
            <RotateCcw className="h-4 w-4" />
            重置視角
          </button>
        </div>
      )}
      {ready && mode !== 'orbit' && (
        <p className="pointer-events-none absolute bottom-[max(12px,env(safe-area-inset-bottom))] left-[max(12px,env(safe-area-inset-left))] z-20 max-w-[calc(100%-80px)] rounded-lg bg-black/45 px-2.5 py-1.5 text-xs leading-4 text-white">
          {mode === 'walk' ? (
            '自動參觀中，拖曳可以看四周'
          ) : (
            <>
              <span className="hidden [@media(pointer:fine)]:inline">拖曳平移・滾輪縮放・⌘＋拖曳旋轉視角</span>
              <span className="[@media(pointer:fine)]:hidden">單指平移・雙指旋轉和縮放</span>
            </>
          )}
        </p>
      )}
      <button
        type="button"
        aria-label={full ? '離開全螢幕' : '全螢幕'}
        onClick={() => setFull(!full)}
        className="absolute bottom-[max(12px,env(safe-area-inset-bottom))] right-[max(12px,env(safe-area-inset-right))] z-40 grid h-11 w-11 place-items-center rounded-lg bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/60"
      >
        {full ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
      </button>
    </div>
  );
}

/** 3D導覽：陽台／實景／鳥籠／模型導覽切換；順序和首頁卡片、選單一致 */
export function Tour3D({
  start,
  onOpen,
  messengerUrl,
}: {
  /** 網址 # 後面的字：cage、balcony、model，其他都是實景導覽 */
  start: string;
  onOpen: (categoryId: NavCategoryId, subItemId: string) => void;
  messengerUrl: string;
}) {
  const [mode, setMode] = useState<Mode>(start === 'cage' || start === 'balcony' || start === 'model' ? start : 'photo');
  return (
    <div className="space-y-3">
      <div className="inline-flex max-w-full rounded-full border border-line bg-white p-1">
        {(
          [
            ['balcony', '陽台導覽'],
            ['photo', '實景導覽'],
            ['cage', '鳥籠導覽'],
            ['model', '模型導覽'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={`ui-hit relative min-h-9 whitespace-nowrap rounded-full px-[clamp(8px,2.6vw,16px)] text-sm font-semibold transition-colors ${
              mode === id ? 'bg-brown-warm text-white' : 'text-ink hover:bg-ink/5'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'cage' && <CageTour />}
      {mode === 'balcony' && <StreetViewTour key="balcony" from="balcony" />}
      {mode === 'photo' && <StreetViewTour key="photo" />}
      {mode === 'model' && <ModelTour />}
      <p className="flex flex-wrap gap-x-6 pt-1 text-sm font-semibold text-accent">
        {(
          [
            ['看住宿價格', 'boarding', 'boarding-service'],
            ['看放風服務', 'custom', 'free-flight'],
            ['看環境與設備', 'environment', 'park-tour'],
          ] as const
        ).map(([label, c, s]) => (
          <button key={label} type="button" onClick={() => onOpen(c, s)} className="min-h-11 underline decoration-accent/35 underline-offset-4 hover:decoration-accent">
            {label}
          </button>
        ))}
        <a href={messengerUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline decoration-accent/35 underline-offset-4 hover:decoration-accent">
          私訊預約
        </a>
      </p>
    </div>
  );
}
