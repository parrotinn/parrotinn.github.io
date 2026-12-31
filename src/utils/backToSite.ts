// 每一頁上方：Logo 回到新首頁上次看的位置（位置由首頁自己記在 localStorage）；選單裡的「回到首頁」回最上面
// 正式網站的首頁是 /；npm run dev 的 / 是內頁，首頁要開 /home/index.html；區域網預覽由 SITE_HOME 指定
declare const __HOME__: string;
export const HOME = (typeof __HOME__ === 'string' && __HOME__) || (import.meta.env.DEV ? '/home/index.html' : '/');

export function backToSite(top = false) {
  try {
    localStorage.setItem('home-back', top ? 'top' : String(Date.now()));
  } catch {
    /* 無痕模式等不能存的情況：回到新首頁最上面 */
  }
  window.location.assign(HOME); // 直接回首頁，不做左右滑動
}
