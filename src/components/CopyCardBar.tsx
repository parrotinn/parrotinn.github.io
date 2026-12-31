import { useEffect, useRef, useState } from 'react';
import { trackEvent } from '../analytics';

/**
 * 活動卡片最下面的橫條：客人可以自己截圖，或按下去把整張活動卡片的圖片放進剪貼簿，再打開粉專對話，客人貼上就好。
 * 網站不能直接把圖片放進 Messenger；瀏覽器不讓複製圖片時（例如部分 App 內建瀏覽器），改成顯示圖片請客人儲存。
 * 圖片由 scripts/capture-promo-card.ts 拍下卡片產生，活動文字有改就要重拍。
 */
export function CopyCardBar({ image, alt, label, messengerUrl }: { image: string; alt: string; label: string; messengerUrl: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const blobRef = useRef<Blob | null>(null);
  const busyRef = useRef(false);

  // 圖片先下載好：Safari 只允許在按下的當下寫入剪貼簿
  useEffect(() => {
    let alive = true;
    fetchImage(image)
      .then((b) => {
        if (alive) blobRef.current = b;
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [image]);

  const copyAndOpen = async () => {
    if (busyRef.current) return;
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      setFailed(true);
      return;
    }
    busyRef.current = true;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobRef.current ?? fetchImage(image) })]);
      trackEvent('promo_card_copy');
      setCopied(true);
      window.setTimeout(() => {
        // 手機直接前往（會打開 Messenger）；電腦開新分頁，被擋下時改在原分頁打開
        const tab = window.matchMedia('(pointer: coarse)').matches ? null : window.open(messengerUrl, '_blank');
        if (tab) tab.opener = null;
        else window.location.href = messengerUrl;
      }, 900);
      window.setTimeout(() => setCopied(false), 5000);
    } catch {
      setFailed(true);
    } finally {
      busyRef.current = false;
    }
  };

  return (
    <>
      <a
        href={messengerUrl}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => {
          e.preventDefault();
          void copyAndOpen();
        }}
        className="group grid min-h-11 place-items-center border-t border-line bg-accent-soft px-3 py-2.5 text-center text-sm leading-6 font-bold text-ink"
      >
        {/* 兩段文字疊在同一格，切換時橫條高度不變 */}
        <span className={`col-start-1 row-start-1 ${copied ? 'invisible' : ''}`}>
          截圖這張卡片，預約時傳給我們
          {/* 拍活動圖時會藏起來（scripts/capture-promo-card.ts） */}
          <span data-card-action className="inline-block">
            或<span className="text-accent-deep underline decoration-accent/40 underline-offset-4 group-hover:decoration-accent">{label}</span>
          </span>
        </span>
        <span aria-live="polite" className="col-start-1 row-start-1 text-accent-deep">{copied ? '已複製，請在對話裡貼上' : ''}</span>
      </a>
      {failed && <SaveCardDialog image={image} alt={alt} messengerUrl={messengerUrl} onClose={() => setFailed(false)} />}
    </>
  );
}

async function fetchImage(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.blob();
}

/** 不能自動複製時：顯示活動圖，請客人長按儲存或截圖 */
function SaveCardDialog({ image, alt, messengerUrl, onClose }: { image: string; alt: string; messengerUrl: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    dialog?.focus();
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
      style={{ outline: 'none' }}
      aria-labelledby="save-card-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      // 全站按 Esc 會回首頁；彈窗開著時 Esc 只關彈窗
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation();
      }}
      className="m-auto max-h-[calc(100dvh-24px)] w-[calc(100vw-32px)] max-w-[400px] overflow-y-auto rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/55"
    >
      <div className="p-5">
        <h2 id="save-card-title" className="text-base font-bold text-ink">請先儲存活動圖</h2>
        <p className="mt-2 text-sm leading-7 text-ink-body">這個瀏覽器不能自動複製圖片。請長按圖片儲存，或直接截圖，再到對話裡傳給我們。</p>
        <img src={image} alt={alt} width={1026} height={1296} className="mt-3 block h-auto w-full" />
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="min-h-11 flex-1 rounded-xl border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:border-brown"
          >
            關閉
          </button>
          <a
            href={messengerUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-accent px-3 text-sm font-semibold text-white hover:bg-accent-deep"
          >
            前往私訊
          </a>
        </div>
      </div>
    </dialog>
  );
}
