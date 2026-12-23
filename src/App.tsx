import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Compass, MessageCircle } from 'lucide-react';
import { ContentPage } from './components/ContentPage';
import { NavMenu } from './components/NavMenu';
import { markPromoBadgeShown, shouldShowPromoBadge } from './utils/promoBadge';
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
import { getCircularObjectIndex } from './utils/pricing';
import { pathToRoute, routeTitle, routeToPath, type PageRoute } from './utils/routes';
import { trackEvent, trackPageView } from './analytics';

// 3D 場景（含 three.js）另外拆檔，晚一步載入：Logo、選單、私訊預約按鈕先出現
const SceneViewport = lazy(() =>
  import('./components/SceneViewport').then((m) => ({ default: m.SceneViewport })),
);

// 打包時預先產生頁面（scripts/prerender.ts）不載 3D，只要文字內容
const IS_PRERENDER = Boolean((window as unknown as { __PRERENDER__?: boolean }).__PRERENDER__);

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function App() {
  const dataStore = INITIAL_DATA_STORE;
  // 打開網站時看網址：直接打開某個內頁的網址（例如 /boarding/boarding-calculator/）就進那一頁
  const [activeRoute, setActiveRoute] = useState<PageRoute | null>(() =>
    pathToRoute(window.location.pathname),
  );
  // 直接從內頁網址進來時，3D 場景也要選到那個分類的物件
  const [initialObjectId] = useState<InteractiveObjectId | null>(() => {
    const r = pathToRoute(window.location.pathname);
    return r ? (NAV_CATEGORIES.find((c) => c.id === r.categoryId)?.objectId ?? null) : null;
  });
  const [selectedObjectId, setSelectedObjectId] =
    useState<InteractiveObjectId | null>(initialObjectId);
  const [sceneReady, setSceneReady] = useState(false);
  // 🎁 官網預約優惠提醒：這台裝置第一次打開官網才顯示（顯示後記下來，下次不再出現）
  const [showPromoBadge] = useState(shouldShowPromoBadge);
  useEffect(() => {
    if (sceneReady && showPromoBadge) markPromoBadgeShown();
  }, [sceneReady, showPromoBadge]);

  // 頁面 → 網址：切換內頁時更新網址列（可以上一頁／下一頁）、分頁標題，並記一次頁面瀏覽
  useEffect(() => {
    const path = routeToPath(activeRoute);
    const title = routeTitle(activeRoute);
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
    document.title = title;
    trackPageView(path, title);
  }, [activeRoute?.categoryId, activeRoute?.subItemId, activeRoute?.faqCategoryId]);

  // 網址 → 頁面：按瀏覽器的上一頁／下一頁
  useEffect(() => {
    const onPopState = () => {
      const r = pathToRoute(window.location.pathname);
      setShowcase(false);
      setActiveRoute(r);
      setSelectedObjectId(
        r ? (NAV_CATEGORIES.find((c) => c.id === r.categoryId)?.objectId ?? null) : null,
      );
      if (!r) setResetViewSignal((n) => n + 1);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [resetViewSignal, setResetViewSignal] = useState(0);
  // 展示模式：雙擊左上 Logo 進入，隱藏物件介紹按鈕、以首頁初始俯角逆時針環繞；點其他按鈕即結束
  const [showcase, setShowcase] = useState(false);
  const lastLogoTapRef = useRef(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (activeRoute || selectedObjectId || showcase)) {
        handleGoHome();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeRoute, selectedObjectId, showcase]);

  const handleGoHome = () => {
    setShowcase(false);
    setResetViewSignal((n) => n + 1);
    setSelectedObjectId(null);
    setActiveRoute(null);
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const handleSelectObject = (id: InteractiveObjectId) => {
    setShowcase(false);
    setSelectedObjectId(id);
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
    setShowcase(false);
    const cat = NAV_CATEGORIES.find((c) => c.id === categoryId);
    setSelectedObjectId(cat?.objectId ?? null);
    setActiveRoute({
      categoryId,
      subItemId,
      faqCategoryId: faqCategoryId ?? null,
    });
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const handleStepCategory = (delta: number) => {
    const currentIdx = activeRoute
      ? NAV_CATEGORIES.findIndex((c) => c.id === activeRoute.categoryId)
      : -1;
    const nextIdx = getCircularObjectIndex(
      currentIdx >= 0 ? currentIdx : 0,
      delta,
      NAV_CATEGORIES.length,
    );
    const nextCat = NAV_CATEGORIES[nextIdx];
    const firstSub = nextCat.subItems.find((s) => !s.disabled);
    if (firstSub) {
      handleSelectPage(nextCat.id, firstSub.id);
    }
  };

  const isViewingPage = activeRoute !== null;

  return (
    <div
      data-mode={isViewingPage ? 'page' : 'home'}
      className={`relative flex w-full flex-col bg-[#F6F1E6] ${
        isViewingPage ? 'min-h-screen overflow-x-clip' : 'h-screen w-screen overflow-hidden'
      }`}
    >
      {/* Minimal Header: top-left square Parrot Inn logo (returns home) + top-right menu */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-between gap-3 p-4 md:p-5">
        <button
          type="button"
          onClick={() => {
            // 自己判斷「點兩下」：手機瀏覽器不一定會送出 dblclick，電腦和手機都用同一套判斷
            const now = performance.now();
            const isDouble = now - lastLogoTapRef.current < 400;
            lastLogoTapRef.current = isDouble ? 0 : now;
            handleGoHome();
            if (isDouble) setShowcase(true);
          }}
          aria-label="返回 3D 模型首頁並重置視角（雙擊進入環繞展示）"
          data-testid="home-logo-btn"
          className="pointer-events-auto flex h-11 w-11 touch-manipulation select-none items-center justify-center overflow-hidden rounded-xl border border-[#28221B]/15 bg-[#FFFDF8]/95 p-0.5 shadow-md transition-colors hover:border-[color:var(--color-accent)] hover:bg-white"
        >
          <img
            src={import.meta.env.BASE_URL + "assets/optimized/logo_160.png"}
            width={40}
            height={40}
            decoding="async"
            alt="鸚鵡客棧"
            className="h-full w-full rounded-[10px] object-cover"
            referrerPolicy="no-referrer"
          />
        </button>

        <div className="flex items-center gap-2">
          {isViewingPage && (
            <button
              type="button"
              onClick={handleGoHome}
              className="pointer-events-auto inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#3D2B1F] bg-[#3D2B1F] px-3.5 text-sm font-semibold text-[#FAF5EE] shadow-md transition-colors hover:bg-[#4E3829] whitespace-nowrap"
            >
              <Compass className="h-4 w-4" />
              <span>首頁</span>
            </button>
          )}
          {/* 私訊預約：固定在選單左邊，進入內頁時位置不變 */}
          <a
            href={dataStore.brand.messengerUrl}
            target="_blank"
            rel="noreferrer"
            data-testid="header-booking-btn"
            onClick={() => setShowcase(false)}
            className="pointer-events-auto inline-flex h-11 items-center gap-1.5 rounded-xl bg-[color:var(--color-accent)] px-3.5 text-sm font-semibold whitespace-nowrap text-white shadow-md transition-colors hover:bg-[color:var(--color-accent-deep)]"
          >
            <MessageCircle className="h-4 w-4" />
            私訊預約
          </a>
          <NavMenu
            activeCategoryId={activeRoute?.categoryId ?? null}
            activeSubItemId={activeRoute?.subItemId ?? null}
            activeFaqCategoryId={activeRoute?.faqCategoryId ?? null}
            onSelectPage={handleSelectPage}
            onGoHome={handleGoHome}
            promoBadge={showPromoBadge}
          />
        </div>
      </header>

      {/* Main 3D Viewport: full-screen on Home, scrollable compact banner on Content Page */}
      <main
        className={`relative w-full transition-[height] duration-300 ease-out ${
          isViewingPage
            ? 'h-[25vh] min-h-[160px] max-h-[380px] shrink-0 md:h-[38vh] md:min-h-[240px]'
            : 'h-full'
        }`}
      >
        {!IS_PRERENDER && (
        <Suspense fallback={null}>
          <SceneViewport
            selectedObjectId={selectedObjectId}
            onSelectObject={handleSelectObject}
            onSceneReady={() => setSceneReady(true)}
            resetViewSignal={resetViewSignal}
            showcase={showcase && !isViewingPage}
            promoBadge={showPromoBadge}
            onOpenPromo={() => {
              trackEvent('promo_badge_click');
              handleSelectPage('tools', 'promotions');
            }}
          />
        </Suspense>
        )}

        {!sceneReady && (
          <div role="status" aria-live="polite" className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#F6F1E6]">
            <p className="text-sm font-medium text-[#5A5043]">正在載入 3D 空間模型...</p>
          </div>
        )}

        {!isViewingPage && !showcase && (
          <div className="pointer-events-none fixed bottom-4 left-4 z-20 mr-4 rounded-xl border border-[#28221B]/12 bg-[#FFFDF8]/90 px-3.5 py-2 text-xs font-medium text-[#5A4F42] shadow-sm">
            <span className="hidden [@media(pointer:fine)]:inline">
              拖曳平移・滾輪縮放・⌘＋拖曳旋轉視角・點左上 Logo 重置視角・點擊模型物件或右上選單瀏覽介紹
            </span>
            <span className="[@media(pointer:fine)]:hidden">
              單指平移・雙指轉動旋轉、捏合縮放、上下滑調俯角・點左上 Logo 重置視角・點擊模型物件或右上選單瀏覽介紹
            </span>
          </div>
        )}
      </main>

      {/* Independent PRD V3.0 Content Page */}
      {activeRoute && (
        <div className="flex-1 bg-[#F6F1E6]">
          <ContentPage
            categoryId={activeRoute.categoryId}
            subItemId={activeRoute.subItemId}
            faqCategoryId={activeRoute.faqCategoryId ?? null}
            dataStore={dataStore}
            onSelectPage={handleSelectPage}
            onPrevCategory={() => handleStepCategory(-1)}
            onNextCategory={() => handleStepCategory(1)}
            onGoHome={handleGoHome}
          />
        </div>
      )}
    </div>
  );
}
