import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { WEB_PROMO_UNTIL } from '../data/promotions';
import { trackEvent } from '../analytics';

// 首頁右下角的「首次預約 9 折」小卡（提醒用，優惠本身在優惠活動介紹頁隨時看得到）：
// 這台裝置第一次打開官網時，3D 載入完後從右邊滑出；點卡片 → 優惠活動介紹；按叉或往右滑 → 關掉。
// 出現過一次就記在這台裝置上，下次再打開官網不再出現（同一次瀏覽中回到首頁仍會顯示，直到關掉）。
// 活動結束（WEB_PROMO_UNTIL 之後）自動不顯示。
const STORAGE_KEY = 'parrotinn-promo-web2027-shown';

function wasShown(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberShown() {
  try {
    window.localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    /* 無痕模式等存不了，就只關這一次 */
  }
}

function todayTaipei(): string {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

interface PromoToastProps {
  /** 只在首頁、3D 載入完成後顯示 */
  visible: boolean;
  onOpen: () => void;
}

export function PromoToast({ visible, onOpen }: PromoToastProps) {
  const [dismissed, setDismissed] = useState(() => wasShown() || todayTaipei() > WEB_PROMO_UNTIL);
  const [entered, setEntered] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const startRef = useRef<{ x: number; y: number; id: number } | null>(null);
  const movedRef = useRef(false);

  // 延遲一下再滑出，不跟 3D 載入搶注意力
  useEffect(() => {
    if (!visible || dismissed) {
      setEntered(false);
      return;
    }
    const t = window.setTimeout(() => {
      setEntered(true);
      rememberShown();
    }, 1200);
    return () => window.clearTimeout(t);
  }, [visible, dismissed]);

  if (dismissed || !visible) return null;

  const close = (how: 'button' | 'swipe') => {
    rememberShown();
    trackEvent('promo_card_close', { method: how });
    setLeaving(true);
    window.setTimeout(() => setDismissed(true), 250);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    startRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    movedRef.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = startRef.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    if (!movedRef.current && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - s.y)) {
      movedRef.current = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (movedRef.current) setDragX(Math.max(0, dx)); // 只能往右拉
  };
  const onPointerEnd = () => {
    if (!startRef.current) return;
    startRef.current = null;
    if (dragX > 70) close('swipe');
    else setDragX(0);
  };

  const shown = entered && !leaving;
  const translate = shown ? dragX : 'calc(100% + 2rem)';

  return (
    <div
      className="fixed right-4 bottom-28 z-30 w-[min(17.5rem,calc(100vw-2rem))] touch-pan-y select-none [@media(pointer:fine)]:bottom-20 md:bottom-6"
      style={{
        transform: `translateX(${typeof translate === 'number' ? `${translate}px` : translate})`,
        opacity: shown ? Math.max(0.3, 1 - dragX / 220) : 0,
        transition: startRef.current && movedRef.current ? 'none' : 'transform 350ms ease-out, opacity 350ms ease-out',
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      aria-hidden={!shown}
    >
      <div className="relative rounded-2xl border-2 border-[color:var(--color-accent)] bg-[#FFFDF8] shadow-lg">
        <button
          type="button"
          onClick={() => {
            if (movedRef.current) return; // 剛剛是在滑，不算點擊
            trackEvent('promo_card_click');
            onOpen();
          }}
          className="flex w-full items-center gap-3 rounded-2xl py-3 pr-10 pl-3 text-left"
          tabIndex={shown ? 0 : -1}
        >
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FBF2EC] text-2xl">
            🎁
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-bold text-[#28221B]">首次預約享 9 折</span>
            <span className="mt-0.5 block text-xs leading-5 text-[#665C4E]">出示活動截圖・3/31 前入住</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => close('button')}
          aria-label="關閉優惠提示"
          tabIndex={shown ? 0 : -1}
          className="absolute top-1 right-1 inline-flex h-9 w-9 items-center justify-center rounded-full text-[#7A6A58] hover:bg-[#F1E8DA]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
