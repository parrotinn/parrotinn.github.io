import { useContext, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, ExternalLink, MessageCircle } from 'lucide-react';
import type { Promotion, PromotionImage } from '../data/promotions';
import { promoAfter, promoStatus } from '../data/promotions';
import { routeToPath, type PageRoute } from '../utils/routes';
import { SlideMark } from './MotionParts';
import { CopyCardBar } from './CopyCardBar';
import { LightboxContext } from './Lightbox';

type OpenPage = (route: PageRoute) => void;

/**
 * 圖片輪播：沿用每日行程表的設計——上方快速切換按鈕、可左右滑動、目前那張置中放大、外側左右箭頭。
 * 點置中的圖片會在原頁放大。
 */
function ImageCarousel({ images }: { images: PromotionImage[] }) {
  const openLightbox = useContext(LightboxContext);
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const programmaticScrollRef = useRef(false);
  const scrollTimerRef = useRef<number | null>(null);

  const scrollToIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(images.length - 1, idx));
    setActiveIndex(clamped);
    const container = scrollerRef.current;
    const card = cardRefs.current[clamped];
    if (!container || !card) return;
    programmaticScrollRef.current = true;
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    const cRect = container.getBoundingClientRect();
    const kRect = card.getBoundingClientRect();
    const targetLeft = container.scrollLeft + (kRect.left - cRect.left) - (cRect.width - kRect.width) / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    scrollTimerRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 700);
  };

  const handleScroll = () => {
    if (programmaticScrollRef.current) return;
    const container = scrollerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const center = cRect.left + cRect.width / 2;
    let closestIdx = activeIndex;
    let bestDist = Infinity;
    cardRefs.current.forEach((el, idx) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dist = Math.abs(r.left + r.width / 2 - center);
      if (dist < bestDist) {
        bestDist = dist;
        closestIdx = idx;
      }
    });
    if (closestIdx !== activeIndex) setActiveIndex(closestIdx);
  };

  return (
    <div className="min-w-0 space-y-3">
      <div className="relative flex flex-wrap items-center gap-2">
        <SlideMark dep={activeIndex} />
        {images.map((im, idx) => (
          <button
            key={im.url}
            type="button"
            data-mark={idx === activeIndex}
            onClick={() => scrollToIndex(idx)}
            className={`ui-pick transition-colors duration-200 ${
              idx === activeIndex
                ? 'text-white'
                : 'bg-accent-soft text-ink-muted ring-1 ring-inset ring-line hover:bg-brown/10 hover:text-brown'
            }`}
          >
            <span className="fx-mark-text">{idx + 1}. {im.label}</span>
          </button>
        ))}
      </div>

      <div className="relative">
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className="flex snap-x snap-mandatory items-center gap-4 overflow-x-auto overflow-y-hidden py-6"
          style={{ scrollbarWidth: 'thin' }}
        >
          <div aria-hidden="true" className="pointer-events-none w-[calc(50%-128px-1rem)] shrink-0 sm:w-[calc(50%-144px-1rem)]" />
          {images.map((im, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={im.url}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                type="button"
                onClick={(e) => {
                  const img = e.currentTarget.querySelector('img');
                  if (isActive && img) openLightbox(img);
                  else scrollToIndex(idx);
                }}
                aria-label={isActive ? `放大照片：${im.label}` : `切換到：${im.label}`}
                className={`snap-center shrink-0 overflow-hidden rounded-2xl border bg-white transition-all duration-300 ease-out ${
                  isActive
                    ? 'w-64 scale-105 cursor-zoom-in border-brown shadow-lg sm:w-72'
                    : 'w-64 scale-90 border-line opacity-75 hover:opacity-95 sm:w-72'
                }`}
              >
                <img
                  src={im.url}
                  alt={im.alt}
                  loading="lazy"
                  decoding="async"
                  width={im.width ?? 1222}
                  height={im.height ?? 1632}
                  data-lb=""
                  className="block h-auto w-full"
                />
              </button>
            );
          })}
          <div aria-hidden="true" className="pointer-events-none w-[calc(50%-128px-1rem)] shrink-0 sm:w-[calc(50%-144px-1rem)]" />
        </div>

        {[
          { dir: -1, label: '上一張', pos: 'left-[max(0px,calc(50%-134px-46px))] sm:left-[calc(50%-151px-52px)]', Icon: ChevronLeft, hidden: activeIndex === 0 },
          { dir: 1, label: '下一張', pos: 'right-[max(0px,calc(50%-134px-46px))] sm:right-[calc(50%-151px-52px)]', Icon: ChevronRight, hidden: activeIndex === images.length - 1 },
        ].map(({ dir, label, pos, Icon, hidden }) => (
          <button
            key={label}
            type="button"
            onClick={() => scrollToIndex(activeIndex + dir)}
            aria-label={label}
            tabIndex={hidden ? -1 : 0}
            className={`ui-hit absolute top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong bg-white/70 text-brown shadow-sm backdrop-blur-sm transition-opacity hover:bg-white/90 ${pos} ${
              hidden ? 'pointer-events-none opacity-0' : 'opacity-100'
            }`}
          >
            <Icon className="h-5 w-5" />
          </button>
        ))}
      </div>
      <p className="text-center text-xs text-ink-muted">左右滑動或點上方按鈕切換；點中間的圖片可以看大圖</p>
    </div>
  );
}

/** 要客人截圖的活動內容：框住的整張就是截圖範圍；外框 #ddd2c4 是底部橫條上方分隔線實際看到的顏色（line 疊在 accent-soft 上） */
function ScreenshotCard({ promo, label, messengerUrl }: { promo: Promotion; label: string; messengerUrl: string }) {
  return (
    <div data-screenshot-card className="overflow-hidden rounded-2xl border border-[#ddd2c4] bg-surface-soft">
        <div className="grid gap-2.5 px-[17px] pt-4 pb-3.5 sm:gap-3 sm:px-7 sm:pt-6 sm:pb-5">
          <div className="flex items-end justify-between gap-2 sm:gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="rounded-full bg-accent px-[11px] py-0.5 text-xs font-bold text-white">{label}</span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-ink-muted">
                  <CalendarDays className="h-3.5 w-3.5" />
                  {promo.period}
                </span>
              </div>
              {/* 標題前面的表情符號只留在彈窗，截圖卡片不放 */}
              <h3 className="mt-2 text-lg leading-snug font-bold text-ink sm:text-xl">{promo.title.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '')}</h3>
            </div>
            {promo.discount && (
              <p className="text-[17px] leading-none font-bold whitespace-nowrap text-ink sm:text-xl">
                住宿 <b className="text-[32px] font-extrabold sm:text-[38px]">{promo.discount}</b> 折
              </p>
            )}
          </div>
          <p className="text-sm leading-relaxed text-pretty text-ink">{promo.body}</p>
          {promo.terms && (
            <ul className="list-disc space-y-0.5 pl-4 text-[14px] leading-relaxed text-pretty text-ink-body marker:text-ink-muted/70 sm:text-sm">
              {promo.terms.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </div>
        {promo.cardImage && promo.messengerCta ? (
          <CopyCardBar image={promo.cardImage} alt={`${promo.title}活動卡片`} label={promo.messengerCta} messengerUrl={messengerUrl} />
        ) : (
          <p className="border-t border-line bg-accent-soft px-3 py-2.5 text-center text-sm font-bold text-ink">截圖這張卡片，預約時傳給我們</p>
        )}
    </div>
  );
}

function PromotionCard({ promo, messengerUrl, onOpenPage }: { promo: Promotion; messengerUrl: string; onOpenPage: OpenPage }) {
  const openLightbox = useContext(LightboxContext);
  const status = promoStatus(promo);
  const ended = status === 'ended';
  const after = promoAfter(promo);
  const upcoming = status === 'upcoming';
  const statusLabel = ended ? (promo.start || promo.end ? '已結束' : '已結束・不定期') : upcoming ? '尚未開始' : (promo.activeLabel ?? '進行中');
  return (
    <article
      id={promo.id}
      // 卡片底色：跟「每日住宿日程表」區塊同一組
      // 要客人截圖的活動：細框框住整個活動內容，一看就知道要截哪個範圍
      className={`min-w-0 scroll-mt-24 ${promo.screenshot ? '' : 'rounded-2xl border border-line bg-surface-soft p-5 sm:p-6'}`}
    >
      {promo.screenshot ? (
        <ScreenshotCard promo={promo} label={statusLabel} messengerUrl={messengerUrl} />
      ) : (
      <>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            ended
              ? 'bg-accent-soft text-ink-muted'
              : upcoming
                ? 'bg-accent-soft text-ink-muted'
                : 'bg-accent text-white'
          }`}
        >
          {statusLabel}
        </span>
        <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
          <CalendarDays className="h-3.5 w-3.5" />
          {promo.period}
        </span>
      </div>
      <h3 className={`mt-3 text-lg font-bold ${ended || upcoming ? 'text-ink-body' : 'text-ink'}`}>{promo.title}</h3>
      <p className="mt-2 text-sm leading-7 text-ink-body">{after?.body ?? promo.body}</p>
      {after && <p className="text-sm leading-7 text-ink-body">{after.note}</p>}
      {promo.terms && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-7 text-ink-body marker:text-ink-body">
          {promo.terms.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      </>
      )}

      {promo.images && promo.images.length > 1 && (
        <div className="mt-4">
          <ImageCarousel images={promo.images} />
        </div>
      )}
      {promo.images && promo.images.length === 1 && (
        // 只有一張圖：直接放大顯示，點圖在原頁放大
        <button
          type="button"
          onClick={(e) => {
            const img = e.currentTarget.querySelector('img');
            if (img) openLightbox(img);
          }}
          className="mx-auto mt-4 block w-full max-w-2xl cursor-zoom-in overflow-hidden rounded-xl border border-line bg-white"
          aria-label={`放大照片：${promo.images[0].label}`}
        >
          <img
            src={promo.images[0].url}
            alt={promo.images[0].alt}
            loading="lazy"
            decoding="async"
            width={promo.images[0].width}
            height={promo.images[0].height}
            data-lb=""
            className="block h-auto w-full"
          />
        </button>
      )}

      <div className="mt-4 flex flex-wrap gap-2 empty:hidden">
        {promo.page && (
          <a
            href={routeToPath(promo.page.route)}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return; // 開新分頁照瀏覽器原本的方式
              e.preventDefault();
              onOpenPage(promo.page!.route);
            }}
            className="btn-s inline-flex items-center gap-1.5 rounded-xl border border-line-strong bg-surface font-semibold text-brown hover:bg-accent-soft"
          >
            {promo.page.label}
            <ArrowRight className="h-4 w-4" />
          </a>
        )}
        {promo.link && (
          <a
            href={promo.link.url}
            target="_blank"
            rel="noreferrer"
            className="btn-s inline-flex items-center gap-1.5 rounded-xl border border-line-strong bg-surface font-semibold text-brown hover:bg-accent-soft"
          >
            <ExternalLink className="h-4 w-4" />
            {promo.link.label}
          </a>
        )}
        {promo.messengerCta && !promo.cardImage && (
          <a
            href={messengerUrl}
            target="_blank"
            rel="noreferrer"
            className="btn-s inline-flex items-center gap-1.5 rounded-xl border border-line-strong bg-surface font-semibold text-brown hover:bg-accent-soft"
          >
            <MessageCircle className="h-4 w-4" />
            {promo.messengerCta}
          </a>
        )}
      </div>
    </article>
  );
}

/**
 * 卡片左側的縱向線：進行中的活動用赤陶紅線（最上面標「進行中」），
 * 已結束的活動用灰線（最上面標「已結束」），從第一張已結束的卡片旁邊開始。
 */
function PromotionGroup({
  promos,
  messengerUrl,
  onOpenPage,
  lineCls,
  label,
  labelCls,
}: {
  promos: Promotion[];
  messengerUrl: string;
  onOpenPage: OpenPage;
  lineCls: string;
  label: string;
  labelCls: string;
}) {
  if (!promos.length) return null;
  return (
    <div>
      <p className={`mb-2 text-sm font-bold ${labelCls}`}>{label}</p>
      <div className="flex gap-3 sm:gap-4">
        <div aria-hidden="true" className={`w-1 shrink-0 rounded-full ${lineCls}`} />
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-4">
          {promos.map((p) => (
            <PromotionCard key={p.id} promo={p} messengerUrl={messengerUrl} onOpenPage={onOpenPage} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function Promotions({
  promotions,
  messengerUrl,
  onOpenPage,
}: {
  promotions: Promotion[];
  messengerUrl: string;
  onOpenPage: OpenPage;
}) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <PromotionGroup
        promos={promotions.filter((p) => promoStatus(p) === 'active')}
        messengerUrl={messengerUrl}
        onOpenPage={onOpenPage}
        lineCls="bg-accent"
        label="進行中"
        labelCls="text-accent"
      />
      <PromotionGroup
        promos={promotions.filter((p) => promoStatus(p) === 'upcoming')}
        messengerUrl={messengerUrl}
        onOpenPage={onOpenPage}
        lineCls="bg-line-strong"
        label="尚未開始"
        labelCls="text-ink-muted"
      />
      <PromotionGroup
        promos={promotions.filter((p) => promoStatus(p) === 'ended')}
        messengerUrl={messengerUrl}
        onOpenPage={onOpenPage}
        lineCls="bg-line-strong"
        label="已結束"
        labelCls="text-ink-muted"
      />
    </div>
  );
}
