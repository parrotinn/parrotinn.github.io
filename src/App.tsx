import { memo, useEffect, useRef, useState } from 'react';
import { ContentPage } from './components/ContentPage';
import {
  INITIAL_DATA_STORE,
  NAV_CATEGORIES,
} from './data/initialData';
import type {
  FaqCategoryId,
  NavCategoryId,
} from './types/inn';
import { stepRoute } from './utils/stepRoute';
import { menuGroupOf, pathToRoute, routeTitle, routeToPath, type PageRoute } from './utils/routes';
import { trackPageView } from './analytics';
import { backToSite, HOME } from './utils/backToSite';
import { heroHtml, siteHtml } from './site/siteHtml';
import { initHero, initSite } from './site/site.js';

// 沒有指定內頁（例如只打 /model/）時，打開住宿服務；3D 模型移到「3D導覽 → 模型導覽」，切到那個分頁才載入
const START: PageRoute = { categoryId: 'boarding', subItemId: 'boarding-service' };
const currentRoute = () => pathToRoute(window.location.pathname) ?? START;

const BASE = import.meta.env.BASE_URL;
const SITE_HTML = {
  __html: siteHtml({
    base: BASE, home: HOME, isHome: false, img: BASE + 'home/', logo: BASE + 'assets/parrot-inn/logo_parrot_inn.png',
    messenger: INITIAL_DATA_STORE.brand.messengerUrl,
  }),
};
const HERO_HTML = { __html: heroHtml(BASE + 'home/') };
const Hero = memo(function Hero() {
  useEffect(() => initHero(), []);
  return <div dangerouslySetInnerHTML={HERO_HTML} />;
});

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function App() {
  const dataStore = INITIAL_DATA_STORE;
  // 打開網站時看網址：直接打開某個內頁的網址（例如 /boarding/boarding-calculator/）就進那一頁
  const [activeRoute, setActiveRoute] = useState<PageRoute>(currentRoute);
  // 網址帶 #：例如新首頁的 🎁 直接停在那張優惠卡片
  const [hash, setHash] = useState(() => ({ id: window.location.hash.slice(1), n: 0 }));
  useEffect(() => {
    if (!hash.id) return;
    const timer = window.setTimeout(() => document.getElementById(hash.id)?.scrollIntoView({ block: 'start' }), 300);
    return () => window.clearTimeout(timer);
  }, [hash]);

  // 頁面 → 網址：切換內頁時更新網址列（可以上一頁／下一頁）、分頁標題，並記一次頁面瀏覽
  const firstRef = useRef(true);
  useEffect(() => {
    const path = routeToPath(activeRoute);
    const title = routeTitle(activeRoute);
    if (window.location.pathname !== path) {
      if (firstRef.current) window.history.replaceState(null, '', path);
      else window.history.pushState(null, '', path);
    }
    firstRef.current = false;
    document.title = title;
    trackPageView(path, title);
  }, [activeRoute.categoryId, activeRoute.subItemId, activeRoute.faqCategoryId]);

  // 網址 → 頁面：按瀏覽器的上一頁／下一頁
  useEffect(() => {
    const onPopState = () => {
      setHash((h) => ({ id: window.location.hash.slice(1), n: h.n + 1 }));
      setActiveRoute(currentRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // 選單和搜尋裡的連結：直接換頁，不重新載入；帶 # 的停在那一段
  const siteRef = useRef<ReturnType<typeof initSite> | null>(null);
  const goHref = (href: string) => {
    const u = new URL(href, window.location.href);
    const route = pathToRoute(u.pathname);
    if (!route) return window.location.assign(href);
    window.history.pushState(null, '', u.pathname + u.hash);
    setHash((h) => ({ id: u.hash.slice(1), n: h.n + 1 }));
    setActiveRoute(route);
    if (!u.hash) window.scrollTo({ top: 0, behavior: 'instant' });
  };
  useEffect(() => {
    siteRef.current = initSite({ base: import.meta.env.BASE_URL, home: HOME, go: goHref, back: backToSite });
    return () => siteRef.current?.stop();
  }, []);
  useEffect(() => {
    siteRef.current?.active(menuGroupOf(activeRoute).id, routeToPath(activeRoute).slice(import.meta.env.BASE_URL.length));
    // 3D 線上參觀：導覽按鈕在右下角，私訊按鈕改放在導覽下面
    document.documentElement.classList.toggle('no-fab', activeRoute.subItemId === 'env-3d-tour');
  }, [activeRoute]);
  const withHero = activeRoute.subItemId === 'boarding-service';

  const handleSelectPage = (
    categoryId: NavCategoryId,
    subItemId: string,
    faqCategoryId?: FaqCategoryId | null,
  ) => {
    setHash((h) => (h.id ? { id: '', n: h.n + 1 } : h));
    setActiveRoute({
      categoryId,
      subItemId,
      faqCategoryId: faqCategoryId ?? null,
    });
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  // 內頁標題旁的 ← →：同分類依序換頁，到頭了才換到隔壁分類
  const handleStepPage = (delta: 1 | -1) => {
    const next = stepRoute(activeRoute, delta);
    handleSelectPage(next.categoryId, next.subItemId);
  };

  return (
    <div data-mode="page" className="relative flex min-h-screen w-full flex-col overflow-x-clip bg-canvas">
      {/* 選單列、選單、搜尋、私訊按鈕：和首頁同一份（src/site/），改一次兩邊都會變 */}
      <div className="contents" dangerouslySetInnerHTML={SITE_HTML} />

      {/* Independent PRD V3.0 Content Page */}
        <main className="flex-1 bg-canvas">
          {/* 住宿服務：上半部和首頁一樣，同一組四個時段的大圖 */}
          {withHero && <Hero />}
          <ContentPage
            categoryId={activeRoute.categoryId}
            subItemId={activeRoute.subItemId}
            faqCategoryId={activeRoute.faqCategoryId ?? null}
            dataStore={dataStore}
            onSelectPage={handleSelectPage}
            onPrevPage={() => handleStepPage(-1)}
            onNextPage={() => handleStepPage(1)}
            hash={hash.id}
          />
        </main>
    </div>
  );
}
