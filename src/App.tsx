import { useEffect, useState } from 'react';
import { Compass } from 'lucide-react';
import { AdminModal } from './components/AdminModal';
import { ContentPage } from './components/ContentPage';
import { NavMenu } from './components/NavMenu';
import { SceneViewport } from './components/SceneViewport';
import {
  INITIAL_DATA_STORE,
  INTERACTIVE_OBJECTS,
  NAV_CATEGORIES,
} from './data/initialData';
import type {
  FaqCategoryId,
  InnDataStore,
  InteractiveObjectId,
  NavCategoryId,
} from './types/inn';
import { getCircularObjectIndex } from './utils/pricing';

const STORAGE_KEY = 'parrot_inn_data_store_v11';
const STORAGE_VERSION_KEY = 'parrot_inn_data_store_version';

// 程式內建資料（initialData.ts）的指紋。內建資料一改，指紋就會變，
// 瀏覽器裡存的舊資料會自動作廢，改用新的內建資料，避免新內容被舊快取蓋掉。
function fingerprint(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
const DATA_VERSION = fingerprint(JSON.stringify(INITIAL_DATA_STORE));

function loadInitialStore(): InnDataStore {
  try {
    if (window.localStorage.getItem(STORAGE_VERSION_KEY) !== DATA_VERSION) {
      return INITIAL_DATA_STORE;
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_DATA_STORE;
    const parsed = JSON.parse(raw) as Partial<InnDataStore>;
    return {
      ...INITIAL_DATA_STORE,
      ...parsed,
      brand: { ...INITIAL_DATA_STORE.brand, ...(parsed.brand ?? {}) },
      cnyConfig: { ...INITIAL_DATA_STORE.cnyConfig, ...(parsed.cnyConfig ?? {}) },
      promotionConfig: {
        ...INITIAL_DATA_STORE.promotionConfig,
        ...(parsed.promotionConfig ?? {}),
      },
      priceTiers: Array.isArray(parsed.priceTiers)
        ? parsed.priceTiers
        : INITIAL_DATA_STORE.priceTiers,
      dailySchedule: Array.isArray(parsed.dailySchedule)
        ? parsed.dailySchedule
        : INITIAL_DATA_STORE.dailySchedule,
      customServices: Array.isArray(parsed.customServices)
        ? parsed.customServices
        : INITIAL_DATA_STORE.customServices,
      shuttleRates: Array.isArray(parsed.shuttleRates)
        ? parsed.shuttleRates
        : INITIAL_DATA_STORE.shuttleRates,
      media: Array.isArray(parsed.media) ? parsed.media : INITIAL_DATA_STORE.media,
      contentBlocks: Array.isArray(parsed.contentBlocks)
        ? parsed.contentBlocks
        : INITIAL_DATA_STORE.contentBlocks,
      products: Array.isArray(parsed.products)
        ? parsed.products
        : INITIAL_DATA_STORE.products,
      donations: Array.isArray(parsed.donations)
        ? parsed.donations
        : INITIAL_DATA_STORE.donations,
      faqs: Array.isArray(parsed.faqs) ? parsed.faqs : INITIAL_DATA_STORE.faqs,
    };
  } catch {
    return INITIAL_DATA_STORE;
  }
}

export default function App() {
  const [dataStore, setDataStore] = useState<InnDataStore>(loadInitialStore);
  // 記住「這份畫面資料是從哪一版內建資料來的」。開發時熱更新會保留舊畫面狀態，
  // 用載入當下的版本存檔，下次重新整理就能認出它是舊的。
  const [loadedDataVersion] = useState(DATA_VERSION);
  const [selectedObjectId, setSelectedObjectId] =
    useState<InteractiveObjectId | null>(null);
  const [activeRoute, setActiveRoute] = useState<{
    categoryId: NavCategoryId;
    subItemId: string;
    faqCategoryId?: FaqCategoryId | null;
  } | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [resetViewSignal, setResetViewSignal] = useState(0);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(dataStore));
      window.localStorage.setItem(STORAGE_VERSION_KEY, loadedDataVersion);
    } catch {
      // Ignore storage quota issues
    }
  }, [dataStore, loadedDataVersion]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (adminOpen) return;
      if (e.key === 'Escape' && (activeRoute || selectedObjectId)) {
        handleGoHome();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adminOpen, activeRoute, selectedObjectId]);

  const handleGoHome = () => {
    setResetViewSignal((n) => n + 1);
    setSelectedObjectId(null);
    setActiveRoute(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectObject = (id: InteractiveObjectId) => {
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
    const cat = NAV_CATEGORIES.find((c) => c.id === categoryId);
    setSelectedObjectId(cat?.objectId ?? null);
    setActiveRoute({
      categoryId,
      subItemId,
      faqCategoryId: faqCategoryId ?? null,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
          onClick={handleGoHome}
          aria-label="返回 3D 模型首頁並重置視角"
          data-testid="home-logo-btn"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-[#28221B]/15 bg-[#FFFDF8]/95 p-0.5 shadow-md transition-colors hover:border-[#B84A2A] hover:bg-white"
        >
          <img
            src="/assets/aistudio/___2026-12-15_01.57.54_efff9e7e.png"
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
              className="pointer-events-auto inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#3D2B1F] bg-[#3D2B1F] px-3.5 text-xs font-semibold text-[#FAF5EE] shadow-md transition-colors hover:bg-[#4E3829] whitespace-nowrap"
            >
              <Compass className="h-4 w-4" />
              返回模型首頁
            </button>
          )}
          <NavMenu
            activeCategoryId={activeRoute?.categoryId ?? null}
            activeSubItemId={activeRoute?.subItemId ?? null}
            activeFaqCategoryId={activeRoute?.faqCategoryId ?? null}
            onSelectPage={handleSelectPage}
            onGoHome={handleGoHome}
            onOpenAdmin={() => setAdminOpen(true)}
          />
        </div>
      </header>

      {/* Main 3D Viewport: full-screen on Home, scrollable compact banner on Content Page */}
      <main
        className={`relative w-full transition-[height] duration-300 ease-out ${
          isViewingPage
            ? 'h-[38vh] min-h-[240px] max-h-[380px] shrink-0'
            : 'h-full'
        }`}
      >
        <SceneViewport
          selectedObjectId={selectedObjectId}
          onSelectObject={handleSelectObject}
          onSceneReady={() => setSceneReady(true)}
          resetViewSignal={resetViewSignal}
        />

        {!sceneReady && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#F6F1E6]">
            <p className="text-sm font-medium text-[#5A5043]">正在載入 3D 空間模型...</p>
          </div>
        )}

        {!isViewingPage && (
          <div className="pointer-events-none fixed bottom-4 left-4 z-20 mr-4 rounded-xl border border-[#28221B]/12 bg-[#FFFDF8]/90 px-3.5 py-2 text-[11px] font-medium text-[#5A4F42] shadow-sm">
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

      {/* Admin Login & Full CMS Console */}
      <AdminModal
        open={adminOpen}
        onClose={() => setAdminOpen(false)}
        dataStore={dataStore}
        onUpdateDataStore={setDataStore}
      />
    </div>
  );
}
