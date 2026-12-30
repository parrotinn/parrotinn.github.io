// 每一頁左上的 ←：回到新首頁，停在上次看的位置（位置由新首頁自己記在 localStorage）
const HOME = '/';

export function backToSite() {
  try {
    localStorage.setItem('home-back', String(Date.now()));
  } catch {
    /* 無痕模式等不能存的情況：回到新首頁最上面 */
  }
  const go = () => window.location.assign(HOME);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm || 'onpagereveal' in (window as object)) return go();
  // 不支援換頁動畫的瀏覽器：先把這頁往右推出去再換頁
  const root = document.getElementById('root')!;
  root.style.transition = 'transform .5s cubic-bezier(.65,0,.35,1)';
  root.style.transform = 'translateX(100vw)';
  window.setTimeout(go, 520);
  window.addEventListener('pageshow', () => (root.style.transform = ''), { once: true });
}
