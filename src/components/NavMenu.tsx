import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Home, Menu, X } from 'lucide-react';
import { NAV_CATEGORIES } from '../data/initialData';
import type { FaqCategoryId, NavCategoryId } from '../types/inn';
import { reducedMotion } from '../utils/motion';

interface NavMenuProps {
  activeCategoryId: NavCategoryId | null;
  activeSubItemId: string | null;
  activeFaqCategoryId?: FaqCategoryId | null;
  onSelectPage: (
    categoryId: NavCategoryId,
    subItemId: string,
    faqCategoryId?: FaqCategoryId | null,
  ) => void;
  onGoHome: () => void;
  /** 「資訊工具」與「優惠活動介紹」旁顯示🎁（官網預約優惠提醒） */
  promoBadge?: boolean;
}

export function NavMenu({
  activeCategoryId,
  activeSubItemId,
  activeFaqCategoryId,
  onSelectPage,
  onGoHome,
  promoBadge = false,
}: NavMenuProps) {
  const [open, setOpenRaw] = useState(false);
  const [closing, setClosing] = useState(false);
  // 關閉時先留在畫面上播完滑出（180ms）再移除
  const setOpen = (v: boolean) => {
    if (!v && open && !reducedMotion()) setClosing(true);
    setOpenRaw(v);
  };
  useEffect(() => {
    if (!closing) return;
    const id = window.setTimeout(() => setClosing(false), 180);
    return () => window.clearTimeout(id);
  }, [closing]);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  // Move focus into the drawer on open; return it to the trigger on close.
  useEffect(() => {
    if (open) {
      // preventScroll：選單還在畫面外滑入，不讓瀏覽器為了對焦把它直接捲進來
      closeRef.current?.focus({ preventScroll: true });
    } else if (wasOpen.current) {
      triggerRef.current?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open]);
  const [expandedCatId, setExpandedCatId] = useState<NavCategoryId | null>(
    activeCategoryId ?? 'boarding',
  );
  const [expandedSubId, setExpandedSubId] = useState<string | null>(
    activeSubItemId === 'boarding-faq' ? 'boarding-faq' : null,
  );

  useEffect(() => {
    if (open && activeCategoryId) {
      setExpandedCatId(activeCategoryId);
    }
    if (open && activeSubItemId === 'boarding-faq') {
      setExpandedSubId('boarding-faq');
    }
  }, [open, activeCategoryId, activeSubItemId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handlePickSub = (
    categoryId: NavCategoryId,
    subItemId: string,
    disabled?: boolean,
    faqCategoryId?: FaqCategoryId | null,
  ) => {
    if (disabled) return;
    onSelectPage(categoryId, subItemId, faqCategoryId ?? null);
    setOpen(false);
  };

  const handleHomeClick = () => {
    onGoHome();
    setOpen(false);
  };

  const drawer = open || closing
    ? createPortal(
        <div
          data-closing={!open}
          className="fx-drawer pointer-events-auto fixed inset-0 z-[100] flex justify-end overflow-hidden bg-[#1D1610]/55"
          onClick={() => setOpen(false)}
          onWheel={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-label="網站導覽選單"
        >
          <aside
            className="pointer-events-auto flex h-full w-full max-w-sm flex-col bg-[#FBF8F3] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            {/* Drawer Header — Dark Coffee Theme */}
            <div className="flex items-center justify-between border-b border-[#4E3829]/15 bg-brown px-5 py-4 text-white">
              <div>
                <p className="text-sm font-semibold tracking-wide">導覽選單</p>
                <p className="text-xs text-white/75">選擇分類瀏覽詳細介紹</p>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label="關閉選單"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#FAF5EE]/25 text-white transition-colors hover:bg-[#5A4131]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Return to 3D Home */}
            <div className="border-b border-[#4E3829]/12 px-4 py-3">
              <button
                type="button"
                onClick={handleHomeClick}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                  !activeCategoryId
                    ? 'bg-[#4E3829] text-white'
                    : 'bg-[#EDE4D8] text-brown hover:bg-[#E1D4C3]'
                }`}
              >
                <Home className="h-4 w-4" />
                <span>返回模型首頁</span>
              </button>
            </div>

            {/* Level 1 -> Level 2 Accordion */}
            <nav className="flex-1 overflow-y-auto px-4 py-3" aria-label="兩層式分類導覽">
              <ul className="space-y-2">
                {NAV_CATEGORIES.map((category) => {
                  const isExpanded = expandedCatId === category.id;
                  const isCurrentCat = activeCategoryId === category.id;
                  const isHighlighted =
                    expandedCatId !== null ? isExpanded : isCurrentCat;
                  return (
                    <li
                      key={category.id}
                      className="overflow-hidden rounded-xl border border-[#4E3829]/15 bg-white"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCatId(isExpanded ? null : category.id)
                        }
                        aria-expanded={isExpanded}
                        data-highlighted={isHighlighted ? 'true' : 'false'}
                        className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold transition-colors ${
                          isHighlighted
                            ? 'bg-[#EFE6DA] text-brown'
                            : 'text-brown hover:bg-[#F6EFE6]'
                        }`}
                      >
                        <span>{category.label}</span>
                        <span className="flex items-center gap-2">
                          {promoBadge && category.id === 'tools' && (
                            <span aria-hidden="true" className="promo-badge-icon">🎁</span>
                          )}
                          <ChevronRight
                            className={`h-4 w-4 text-[#7D6654] transition-transform duration-150 ${
                              isExpanded ? 'rotate-90 text-[#4E3829]' : ''
                            }`}
                          />
                        </span>
                      </button>

                      {isExpanded && (
                        <ul className="space-y-0.5 border-t border-[#4E3829]/10 bg-[#F7F1E8] px-2.5 py-2">
                          {category.subItems.map((sub) => {
                            const isActiveSub =
                              isCurrentCat && activeSubItemId === sub.id;
                            const hasChildren = Boolean(sub.children && sub.children.length > 0);
                            const isSubExpanded = expandedSubId === sub.id;

                            if (hasChildren && sub.children) {
                              return (
                                <li key={`${category.id}-${sub.id}`} className="space-y-0.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedSubId(isSubExpanded ? null : sub.id)
                                    }
                                    aria-expanded={isSubExpanded}
                                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                                      isActiveSub
                                        ? 'bg-[#4E3829]/15 font-semibold text-brown'
                                        : 'font-medium text-[#4A382B] hover:bg-white hover:text-[#2D1F16]'
                                    }`}
                                  >
                                    <span>{sub.label}</span>
                                    <ChevronRight
                                      className={`h-3.5 w-3.5 text-[#7D6654] transition-transform duration-150 ${
                                        isSubExpanded ? 'rotate-90 text-[#4E3829]' : ''
                                      }`}
                                    />
                                  </button>
                                  {isSubExpanded && (
                                    <ul className="ml-3 space-y-0.5 border-l-2 border-[#4E3829]/20 pl-2">
                                      <li>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handlePickSub(category.id, sub.id, false, null)
                                          }
                                          className={`flex w-full items-center justify-between min-h-9 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                                            isActiveSub && !activeFaqCategoryId
                                              ? 'bg-[#4E3829] font-semibold text-white'
                                              : 'font-medium text-[#5A4636] hover:bg-white'
                                          }`}
                                        >
                                          全部問題分類總覽
                                        </button>
                                      </li>
                                      {sub.children.map((child) => {
                                        const isActiveChild =
                                          isActiveSub && activeFaqCategoryId === child.id;
                                        return (
                                          <li key={child.id}>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handlePickSub(category.id, sub.id, false, child.id)
                                              }
                                              className={`flex w-full items-center justify-between min-h-9 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                                                isActiveChild
                                                  ? 'bg-[#4E3829] font-semibold text-white'
                                                  : 'font-medium text-[#5A4636] hover:bg-white'
                                              }`}
                                            >
                                              {child.label}
                                            </button>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  )}
                                </li>
                              );
                            }

                            return (
                              <li key={`${category.id}-${sub.id}`}>
                                <button
                                  type="button"
                                  disabled={sub.disabled}
                                  onClick={() =>
                                    handlePickSub(category.id, sub.id, sub.disabled)
                                  }
                                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                                    sub.disabled
                                      ? 'cursor-not-allowed text-[#9B8D80]'
                                      : isActiveSub
                                        ? 'bg-[#4E3829] font-semibold text-white'
                                        : 'font-medium text-[#4A382B] hover:bg-white hover:text-[#2D1F16]'
                                  }`}
                                >
                                  <span>{sub.label}</span>
                                  {promoBadge && sub.id === 'promotions' && (
                                    <span aria-hidden="true" className="promo-badge-icon">🎁</span>
                                  )}
                                  {sub.disabled && (
                                    <span className="text-xs text-[#9B8D80]">
                                      {sub.disabledNote ?? '規劃中'}
                                    </span>
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </nav>
          </aside>
        </div>,
        document.body,
      )
    : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="開啟導覽選單"
        aria-expanded={open}
        data-testid="hamburger-menu-btn"
        className="pointer-events-auto inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#4E3829]/25 bg-[#FBF8F3]/95 text-brown shadow-md transition-colors hover:border-[#4E3829] hover:bg-[#4E3829] hover:text-white"
      >
        <Menu className="h-5 w-5" />
      </button>
      {drawer}
    </>
  );
}
