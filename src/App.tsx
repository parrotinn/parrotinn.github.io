import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowUp, Compass, MessageCircle } from 'lucide-react';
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
  // 3D 準備好後，載入畫面用 0.3 秒淡出；一開始淡出就能操作模型
  const [loadingGone, setLoadingGone] = useState(false);
  useEffect(() => {
    if (!sceneReady) return;
    const id = window.setTimeout(() => setLoadingGone(true), 300);
    return () => window.clearTimeout(id);
  }, [sceneReady]);
  // 🎁 官網預約優惠提醒：活動期間常駐顯示在選單的「資訊工具」「優惠活動介紹」
  const [showPromoBadge] = useState(isWebPromoActive);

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
  // 內頁最上面的「導覽選單」：每點一次加一，通知 NavMenu 打開
  const [menuSignal, setMenuSignal] = useState(0);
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

  // 內頁標題旁的 ← →：同分類依序換頁，到頭了才換到隔壁分類
  const handleStepPage = (delta: 1 | -1) => {
    if (!activeRoute) return;
    const next = stepRoute(activeRoute, delta);
    handleSelectPage(next.categoryId, next.subItemId);
  };

  // Logo 右邊的 ↑：內頁回到最上面；模型首頁回到初始視角
  const handleToTop = () => {
    if (!activeRoute) {
      handleGoHome();
      return;
    }
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const isViewingPage = activeRoute !== null;

  return (
    <div
      data-mode={isViewingPage ? 'page' : 'home'}
      className={`relative flex w-full flex-col bg-canvas ${
        isViewingPage ? 'min-h-screen overflow-x-clip' : 'h-screen w-screen overflow-hidden'
      }`}
    >
      {/* Minimal Header: top-left square Parrot Inn logo (returns home) + top-right menu */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-between gap-2 p-4 md:p-5">
        <div className="flex items-center gap-2">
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
          className="pointer-events-auto flex h-11 w-11 touch-manipulation select-none items-center justify-center overflow-hidden rounded-xl border border-line-strong bg-surface/95 p-0.5 shadow-md transition-colors hover:border-accent hover:bg-white"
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
        <button
          type="button"
          onClick={handleToTop}
          aria-label={isViewingPage ? '回到頁面最上面' : '回到初始視角'}
          title={isViewingPage ? '回到頁面最上面' : '回到初始視角'}
          data-testid="to-top-btn"
          className="pointer-events-auto inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line-strong bg-surface/95 text-brown shadow-md transition-colors hover:border-brown-warm hover:bg-brown-warm hover:text-white"
        >
          <ArrowUp className="h-5 w-5" />
        </button>
        </div>

        <div className="flex items-center gap-2">
          {isViewingPage && (
            <button
              type="button"
              onClick={handleGoHome}
              className="pointer-events-auto inline-flex h-11 items-center gap-1.5 rounded-xl border border-brown-warm bg-brown-warm px-3.5 text-sm font-semibold text-white shadow-md transition-colors hover:bg-brown whitespace-nowrap"
            >
              <Compass className="h-4 w-4 max-[388px]:hidden" />
              <span>首頁</span>
            </button>
          )}
          {/* 私訊預約：固定在選單左邊，進入內頁時位置不變 */}
          <a
            href={dataStore.brand.messengerUrl}
            target="_blank"
            rel="noreferrer"
            aria-label="私訊預約"
            data-testid="header-booking-btn"
            onClick={() => setShowcase(false)}
            className="btn-p pointer-events-auto inline-flex h-11 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-sm font-semibold whitespace-nowrap text-white shadow-md transition-colors hover:bg-accent-deep"
          >
            <MessageCircle className={`h-4 w-4 ${isViewingPage ? 'max-[388px]:hidden' : ''}`} />
            {/* 內頁多一個「首頁」：優先圖示＋文字，放不下（<389px）只留文字，再放不下（<350px）才縮成「預約」 */}
            <span>
              <span className={isViewingPage ? 'max-[349px]:hidden' : ''}>私訊</span>預約
            </span>
          </a>
          <NavMenu
            activeCategoryId={activeRoute?.categoryId ?? null}
            activeSubItemId={activeRoute?.subItemId ?? null}
            activeFaqCategoryId={activeRoute?.faqCategoryId ?? null}
            onSelectPage={handleSelectPage}
            onGoHome={handleGoHome}
            promoBadge={showPromoBadge}
            openSignal={menuSignal}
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
        {/* 首頁主標題：畫面上看不到，給搜尋引擎與螢幕閱讀器用（內頁各自有自己的 h1） */}
        {!isViewingPage && <h1 className="sr-only">鸚鵡客棧｜桃園蘆竹鸚鵡住宿</h1>}

        {!IS_PRERENDER && (
        <Suspense fallback={null}>
          <SceneViewport
            selectedObjectId={selectedObjectId}
            onSelectObject={handleSelectObject}
            onSceneReady={() => setSceneReady(true)}
            onWebglError={() => setSceneReady(true)}
            resetViewSignal={resetViewSignal}
            showcase={showcase && !isViewingPage}
          />
        </Suspense>
        )}

        {/* 載入畫面：首頁固定視角的靜態圖（用 scripts/capture-loading.ts 拍的，沒有車、人、狗、音符、氣流） */}
        {!loadingGone && (
          <div
            data-testid="scene-loading"
            className={`absolute inset-0 z-30 overflow-hidden bg-canvas transition-opacity duration-300 motion-reduce:transition-none ${
              sceneReady ? 'pointer-events-none opacity-0' : ''
            }`}
          >
            <picture>
              <source
                media="(max-aspect-ratio: 3/4)"
                srcSet={import.meta.env.BASE_URL + 'assets/optimized/loading_home_mobile.webp'}
              />
              <img
                src={import.meta.env.BASE_URL + 'assets/optimized/loading_home.webp'}
                alt=""
                fetchPriority="high"
                className="h-full w-full scale-[1.08] object-cover object-center blur-[12px] brightness-[0.8]"
              />
            </picture>
            {/* 跟 3D 畫面一樣的下緣壓暗，切換時亮度才不會跳 */}
            <div
              aria-hidden
              className="absolute inset-x-0 bottom-0 h-[38%]"
              style={{ background: 'linear-gradient(to bottom, rgba(16,22,20,0), rgba(16,22,20,0.34))' }}
            />
            <div role="status" aria-live="polite" className="absolute inset-0 flex items-center justify-center px-4">
              <p className="pl-[0.2em] text-[clamp(19px,1.9vw,28px)] font-medium tracking-[0.2em] whitespace-nowrap text-white [text-shadow:0_1px_8px_rgba(20,22,15,0.45)]">
                即將抵達鸚鵡客棧
              </p>
            </div>
          </div>
        )}

        {!isViewingPage && !showcase && (
          <div className="pointer-events-none fixed bottom-4 left-4 z-20 mr-4 rounded-xl border border-line bg-surface/90 px-3.5 py-2 text-xs font-medium text-ink-body shadow-sm">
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
      )}
    </div>
  );
}
