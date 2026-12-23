// GA4 流量分析
// 規則：
//   1. 不送任何個資（姓名、電話、報價內容）——只送頁面網址、事件名稱。
//   2. 全部 try/catch：追蹤壞掉或被擋，網站照常運作。
//   3. 不拖慢首頁：訪客第一次互動（點、滑、捲、按鍵）才下載 gtag.js；沒互動的話載入完 8 秒後再下載。
//      下載前發生的事件先排在 dataLayer，下載完自動補送。
//   4. 本機開發（localhost、區域網路 IP）不送，避免灌進假資料。
// 啟用方式：把 GA_ID 換成 GA4「評估 ID」（G-開頭）。空字串＝整個關閉。
export const GA_ID = 'G-B4609X3D4N';

type GtagWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
const w = window as GtagWindow;

const isLocal = /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
// 打包時預先產生頁面（scripts/prerender.ts）也不送
const isPrerender = Boolean((window as unknown as { __PRERENDER__?: boolean }).__PRERENDER__);
const enabled = Boolean(GA_ID) && !isLocal && !isPrerender;

let loaded = false;

function loadVendor() {
  if (loaded) return;
  loaded = true;
  try {
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
    document.head.appendChild(s);
  } catch {
    /* 被擋就算了 */
  }
}

export function initAnalytics() {
  if (!enabled) return;
  try {
    w.dataLayer = w.dataLayer || [];
    w.gtag = function gtag() {
      // gtag 規定要推 arguments 物件本身
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer!.push(arguments);
    };
    w.gtag('js', new Date());
    // 單頁網站：頁面瀏覽由 trackPageView 自己送，關掉自動送
    w.gtag('config', GA_ID, { send_page_view: false });

    const wake = () => {
      loadVendor();
      for (const ev of WAKE_EVENTS) window.removeEventListener(ev, wake);
    };
    const WAKE_EVENTS = ['pointerdown', 'scroll', 'keydown', 'touchstart'];
    for (const ev of WAKE_EVENTS) window.addEventListener(ev, wake, { passive: true });
    window.addEventListener('load', () => setTimeout(loadVendor, 8000), { once: true });

    // 外部連結點擊：私訊預約（Messenger）、電話、FB、IG、LINE、地圖
    document.addEventListener(
      'click',
      (e) => {
        try {
          const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
          if (!a) return;
          const href = a.href;
          let name = '';
          if (href.includes('m.me/')) name = 'click_messenger';
          else if (href.startsWith('tel:')) name = 'click_phone';
          else if (href.includes('line.me') || href.includes('lin.ee')) name = 'click_line';
          else if (href.includes('facebook.com')) name = 'click_facebook';
          else if (href.includes('instagram.com')) name = 'click_instagram';
          else if (href.includes('google.com/maps')) name = 'click_map';
          if (name) trackEvent(name, { link_location: location.pathname });
        } catch {
          /* 不影響點擊 */
        }
      },
      { capture: true },
    );
  } catch {
    /* 不影響網站 */
  }
}

export function trackPageView(path: string, title: string) {
  if (!enabled) return;
  try {
    w.gtag?.('event', 'page_view', {
      page_location: location.origin + path,
      page_path: path,
      page_title: title,
    });
  } catch {
    /* 不影響網站 */
  }
}

export function trackEvent(name: string, params: Record<string, string | number> = {}) {
  if (!enabled) return;
  try {
    w.gtag?.('event', name, params);
  } catch {
    /* 不影響網站 */
  }
}
