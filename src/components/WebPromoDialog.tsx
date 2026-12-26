import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, Check, ChevronDown, X } from 'lucide-react';
import type { Promotion } from '../data/promotions';

/** 彈窗上只放最重要的 3 個條件；完整細則直接用優惠活動介紹的 terms（data/promotions.ts），改規則時兩邊都要看 */
const KEY_RULES = [
  '限首次入住使用一次（31 晚內訂單）',
  '春節（2/5–2/9）不適用，僅折抵住宿費',
  '可與其他優惠併用（合計最低 75 折）',
];

/** 🎁 官網新客見面禮彈窗：打開「住宿服務」頁時跳出，帶客人到優惠活動介紹截圖 */
export function WebPromoDialog({
  promo,
  onGoPromo,
  onClose,
}: {
  promo: Promotion;
  /** 前往優惠活動介紹頁的這張活動卡片 */
  onGoPromo: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const [showTerms, setShowTerms] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // 焦點放在彈窗本身，關閉鈕才不會一打開就有外框
    dialog?.focus();
    // 彈窗開著時，後面的頁面不跟著捲動
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = prev;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      // 最外圍的橘色框：固定顯示（設計，不是瀏覽器的焦點框）
      style={{ outline: '2px solid var(--color-accent)', outlineOffset: 2 }}
      aria-labelledby="web-promo-title"
      data-testid="web-promo-dialog"
      onClose={onClose}
      // 點彈窗外面的暗處關閉
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      // 全站按 Esc 會回首頁；彈窗開著時 Esc 只關彈窗
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation();
      }}
      className="m-auto max-h-[calc(100dvh-24px)] w-[calc(100vw-32px)] max-w-[420px] overflow-y-auto rounded-2xl bg-[#FFFDF8] p-0 text-[#28221B] shadow-2xl backdrop:bg-[#28221B]/55"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="rounded-full bg-[color:var(--color-accent)] px-2.5 py-0.5 text-xs font-semibold text-white">
              {promo.activeLabel ?? '進行中'}
            </span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-[#6A5F50]">
              <CalendarDays className="h-3.5 w-3.5" />
              {promo.period}
            </span>
          </div>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="關閉"
            className="-my-2 -mr-2.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#5B5043] transition-colors hover:bg-[#EFE7D8]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 id="web-promo-title" className="mt-4 font-bold text-[#3D2B1F]">
          <span className="block text-base">{promo.title}</span>
          <span className="mt-1 block text-[34px] leading-tight font-extrabold text-[color:var(--color-accent)]">
            住宿 9 折
          </span>
        </h2>
        <p className="mt-2 text-sm leading-7 text-[#4F463B]">
          首次入住客戶，預約時出示活動截圖，當次住宿費享 9 折！
        </p>

        <ul className="mt-3 space-y-1.5 text-sm leading-6 text-[#4F463B]">
          {KEY_RULES.map((r) => (
            <li key={r} className="flex gap-2">
              <Check className="mt-1 h-4 w-4 shrink-0 text-[color:var(--color-accent)]" />
              {r}
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={onGoPromo}
          className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[color:var(--color-accent)] px-3 py-2.5 text-base font-semibold text-white transition-colors hover:bg-[color:var(--color-accent-deep)]"
        >
          到活動頁截圖，享住宿 9 折
          <ArrowRight className="h-5 w-5 shrink-0" />
        </button>

        {promo.terms && (
          <>
            <button
              type="button"
              onClick={() => setShowTerms((v) => !v)}
              aria-expanded={showTerms}
              className="mx-auto mt-1 -mb-2 flex min-h-11 items-center gap-1 px-3 text-sm font-semibold text-[#5B5043] hover:text-[#28221B]"
            >
              查看完整細則
              <ChevronDown className={`h-4 w-4 transition-transform duration-300 ${showTerms ? 'rotate-180' : ''}`} />
            </button>
            {showTerms && (
              <ul className="mt-2 list-disc space-y-1 border-t border-[#28221B]/10 pt-3 pl-5 text-xs leading-6 text-[#4F463B]">
                {promo.terms.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
