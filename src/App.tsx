import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ContentPage } from './components/ContentPage';
import { NavMenu } from './components/NavMenu';
import { isWebPromoActive } from './utils/promoBadge';
import {
  INITIAL_DATA_STORE,
  INTERACTIVE_OBJECTS,
  NAV_CATEGORIES,
} from './data/initialData';
import type {
  FaqCategoryId,
  InteractiveObjectId,
  NavCategoryId,
} from './types/inn';
import { stepRoute } from './utils/stepRoute';
import { pathToRoute, routeTitle, routeToPath, type PageRoute } from './utils/routes';
import { trackPageView } from './analytics';
import { backToSite } from './utils/backToSite';

// 沒有指定內頁（例如只打 /model/）時，打開住宿服務；3D 模型移到「3D導覽 → 模型導覽」，按全螢幕才載入
const START: PageRoute = { categoryId: 'boarding', subItemId: 'boarding-service' };
const currentRoute = () => pathToRoute(window.location.pathname) ?? START;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function App() {
  const dataStore = INITIAL_DATA_STORE;
  // 打開網站時看網址：直接打開某個內頁的網址（例如 /boarding/boarding-calculator/）就進那一頁
  const [activeRoute, setActiveRoute] = useState<PageRoute>(currentRoute);
  // 網址帶 #：例如新首頁的 🎁 直接停在那張優惠卡片
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    const timer = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 300);
    return () => window.clearTimeout(timer);
  }, []);
  // 🎁 官網預約優惠提醒：活動期間常駐顯示在選單的「資訊工具」「優惠活動介紹」
  const [showPromoBadge] = useState(isWebPromoActive);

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
    const onPopState = () => setActiveRoute(currentRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  // 內頁最上面的「導覽選單」：每點一次加一，通知 NavMenu 打開
  const [menuSignal, setMenuSignal] = useState(0);

  const handleSelectObject = (id: InteractiveObjectId) => {
    const obj = INTERACTIVE_OBJECTS.find((o) => o.id === id);
    if (!obj) return;
    const cat = NAV_CATEGORIES.find((c) => c.id === obj.defaultCategoryId);
    const preferredSub = obj.defaultSubItemId
      ? cat?.subItems.find((s) => s.id === obj.defaultSubItemId && !s.disabled)
      : undefined;
    const targetSub = preferredSub ?? cat?.subItems.find((s) => !s.disabled);
    if (cat && targetSub) {
      setActiveRoute({ categoryId: cat.id, subItemId: targetSub.id });
    }
  };

  const handleSelectPage = (
    categoryId: NavCategoryId,
    subItemId: string,
    faqCategoryId?: FaqCategoryId | null,
  ) => {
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
      {/* 左上：Logo（到住宿服務）、下方半透明 ←（回新首頁上次看的位置）；右上：選單、私訊預約，樣式同新首頁 */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-start justify-between gap-2 p-4 md:p-5">
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => handleSelectPage(START.categoryId, START.subItemId)}
            aria-label="鸚鵡客棧，到住宿服務"
            data-testid="home-logo-btn"
            className="pointer-events-auto grid h-12 w-12 touch-manipulation select-none place-items-center overflow-hidden rounded-full border border-line-strong bg-[#FEE3B9] shadow-md transition-colors hover:border-accent"
          >
            <img
              src={import.meta.env.BASE_URL + 'assets/optimized/logo_160.png'}
              width={36}
              height={36}
              decoding="async"
              alt=""
              className="h-9 w-9 object-contain"
              referrerPolicy="no-referrer"
            />
          </button>
          <button
            type="button"
            onClick={backToSite}
            aria-label="回到首頁上次看的位置"
            title="回到首頁上次看的位置"
            data-testid="back-site-btn"
            className="pointer-events-auto inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/60 bg-white/55 text-brown shadow-md backdrop-blur-md transition-colors hover:bg-white/90"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <NavMenu
            activeCategoryId={activeRoute.categoryId}
            activeSubItemId={activeRoute.subItemId}
            activeFaqCategoryId={activeRoute.faqCategoryId ?? null}
            onSelectPage={handleSelectPage}
            promoBadge={showPromoBadge}
            openSignal={menuSignal}
          />
          <a
            href={dataStore.brand.messengerUrl}
            target="_blank"
            rel="noreferrer"
            data-testid="header-booking-btn"
            className="btn-p pointer-events-auto inline-flex h-11 items-center rounded-full bg-[#A9531A] px-[18px] text-sm font-bold whitespace-nowrap text-white shadow-md transition-colors hover:bg-[#8A4213]"
          >
            私訊預約
          </a>
        </div>
      </header>

      {/* 最上面的橫幅：三樓早上的實景（同新首頁大圖），不再載入 3D 模型 */}
      <main className="h-[25vh] max-h-[380px] min-h-[160px] w-full shrink-0 bg-[#DCC19A] md:h-[38vh] md:min-h-[240px]">
        <img
          src={import.meta.env.BASE_URL + 'home/hero_day.webp'}
          alt="早上的三樓住宿區"
          width={2000}
          height={1000}
          fetchPriority="high"
          className="h-full w-full object-cover"
        />
      </main>

      {/* Independent PRD V3.0 Content Page */}
        <div className="flex-1 bg-canvas">
          <ContentPage
            categoryId={activeRoute.categoryId}
            subItemId={activeRoute.subItemId}
            faqCategoryId={activeRoute.faqCategoryId ?? null}
            dataStore={dataStore}
            onSelectPage={handleSelectPage}
            onSelectObject={(id) => {
              handleSelectObject(id);
              window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
            }}
            onPrevPage={() => handleStepPage(-1)}
            onNextPage={() => handleStepPage(1)}
            onOpenMenu={() => setMenuSignal((n) => n + 1)}
          />
        </div>
    </div>
  );
}
