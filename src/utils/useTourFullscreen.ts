import { useEffect, useRef, useState } from 'react';

/** 導覽畫面的全螢幕（3D導覽、鳥籠導覽共用） */
export function useTourFullscreen() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [full, setFull] = useState(false);

  // 全螢幕：畫面蓋滿網頁，能用真正全螢幕的瀏覽器再把網址列藏起來；縮小鈕、返回鍵、Esc 都能退出
  useEffect(() => {
    if (!full) return;
    const root = rootRef.current!;
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = 'hidden';
    let byBack = false;
    window.history.pushState({ tourFull: true }, '');
    void root.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    const close = () => setFull(false);
    // 在官網換頁之前攔下來，只退出全螢幕、不離開這一頁
    const onPop = (e: PopStateEvent) => {
      e.stopImmediatePropagation();
      byBack = true;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      close();
    };
    const onNative = () => {
      if (!document.fullscreenElement) close();
    };
    window.addEventListener('popstate', onPop, true);
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('fullscreenchange', onNative);
    return () => {
      window.removeEventListener('popstate', onPop, true);
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('fullscreenchange', onNative);
      html.style.overflow = overflow;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      if (!byBack && window.history.state?.tourFull) {
        window.addEventListener('popstate', (e) => e.stopImmediatePropagation(), { capture: true, once: true });
        window.history.back();
      }
    };
  }, [full]);

  return { rootRef, full, setFull };
}
