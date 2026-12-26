/** 訪客在系統設定開了「減少動態效果」時，動畫一律不播 */
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 打包時預先產生頁面（scripts/prerender.ts）；這時內容要直接顯示，不能停在動畫的起點 */
export const isPrerender = Boolean((window as unknown as { __PRERENDER__?: boolean }).__PRERENDER__);
