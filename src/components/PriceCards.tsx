import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { DrawCheck, SlideMark } from './MotionParts';
import type { BirdPriceTier } from '../types/inn';
import {
  MAX_DISCOUNT,
  roundToNearestTen,
  SIMPLE_STAY_OFF,
  stayTierPct,
  WEB_PROMO_MAX_NIGHTS,
  WEB_PROMO_PCT,
} from '../utils/pricing';

/** 住宿天數選項：依報價規則的長住級距（滿 7 天 95 折、滿 14 天 9 折、滿 28 天 85 折） */
const STAY_OPTIONS = [
  { id: '1-6', label: '6 天以下', nights: 1 },
  { id: '7-13', label: '7–13 天', nights: 7 },
  { id: '14-27', label: '14–27 天', nights: 14 },
  { id: '28+', label: '28 天以上', nights: 28 },
];

type PromoKind = 'web' | 'simple' | 'task' | 'multi' | 'pair';

interface PromoOption {
  id: string;
  kind: PromoKind;
  /** 按鈕上的短標題 */
  title: string;
  /** 選取後顯示在最下方的說明 */
  detail: string;
  /** 最下方說明的標題（預設用按鈕標題） */
  noteTitle?: string;
}

/** 其他優惠按鈕：同一排，每種優惠之間用直線分開（label 只是程式內的分類名稱，不顯示） */
const PROMO_GROUPS: { label: string; options: PromoOption[] }[] = [
  {
    label: '官網活動與住宿方案',
    options: [
      {
        id: 'web',
        kind: 'web',
        title: '官網活動',
        detail: `首次住宿出示官網活動截圖 9 折（12/1–3/31 入住、住 ${WEB_PROMO_MAX_NIGHTS} 晚內）`,
      },
      {
        id: 'simple',
        kind: 'simple',
        title: '純住宿',
        detail: `不餵水果、不拍照片影片，每隻每晚減 ${SIMPLE_STAY_OFF} 元；不能與任何優惠合併（包含天數優惠）`,
      },
    ],
  },
  {
    label: '條件折扣',
    options: [
      {
        id: 'multi',
        kind: 'multi',
        title: '多鳥',
        detail: '分籠住宿，每滿 3 隻 95 折',
      },
      {
        // 同籠：同價位每隻 75 折；不同價位便宜的半價、另一隻原價，平均也是 75 折，所以試算一律以 75 折計算
        id: 'pair',
        kind: 'pair',
        title: '同籠',
        noteTitle: '同籠半價',
        detail: '2 隻不同價位住同一籠，便宜的那隻半價、另一隻原價',
      },
    ],
  },
  {
    label: '任務優惠',
    options: [
      {
        id: 'google-review',
        kind: 'task',
        title: '地圖好評',
        detail: '在 Google 地圖留下好評 95 折',
      },
      {
        id: 'fb-share',
        kind: 'task',
        title: 'FB 分享',
        detail: 'Facebook 公開分享粉專指定貼文 95 折',
      },
      {
        id: 'fb-checkin',
        kind: 'task',
        title: 'FB 打卡',
        detail: 'Facebook 公開發文並打卡鸚鵡客棧 95 折',
      },
      {
        id: 'ig-checkin',
        kind: 'task',
        title: 'IG 打卡',
        detail: 'Instagram 公開發文並打卡鸚鵡客棧 95 折',
      },
      {
        id: 'referral',
        kind: 'task',
        title: '推薦好友',
        detail: '成功推薦好友入住 95 折',
      },
    ],
  },
];
const PROMO_BY_ID = Object.fromEntries(
  PROMO_GROUPS.flatMap((g) => g.options).map((o) => [o.id, o]),
);
const PROMO_ORDER = PROMO_GROUPS.flatMap((g) => g.options.map((o) => o.id));
const CAGE_KINDS: PromoKind[] = ['multi', 'pair'];
const PAIR_DISCOUNT = 25;

const zhe = (pct: number) => {
  const z = 100 - pct;
  return z === 50 ? '半價' : `${z % 10 === 0 ? z / 10 : z} 折`;
};
/** 每晚價格四捨五入到十位數（與報價計算機相同） */
const priceAt = (rate: number, pct: number) => roundToNearestTen((rate * (100 - pct)) / 100);
const tierName = (t: BirdPriceTier) => t.label.split(' ')[0];

/** 價格顏色：綠 → 黃 → 橘 → 紅，越貴越綠、折扣越多（越便宜）越接近紅色；黃色用深一點的金黃，白底才看得清楚 */
const PRICE_STOPS: [number, number, number][] = [
  [46, 139, 87], // 綠（原價）
  [201, 154, 6], // 黃
  [224, 112, 27], // 橘
  [192, 57, 43], // 紅（最多折扣）
];
function priceColor(pct: number): [number, number, number] {
  const t = Math.min(Math.max(pct / MAX_DISCOUNT, 0), 1) * (PRICE_STOPS.length - 1);
  const i = Math.min(Math.floor(t), PRICE_STOPS.length - 2);
  const f = t - i;
  const [a, b] = [PRICE_STOPS[i], PRICE_STOPS[i + 1]];
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)) as [number, number, number];
}

/** 逐位上下捲動（像里程表）：數字變大從下面翻上來、變小從上面翻下來 */
function RollingNumber({ value }: { value: number }) {
  const digits = String(value).split('');
  return (
    <span className="inline-flex items-baseline tabular-nums" aria-label={String(value)}>
      {digits.map((d, i) => (
        <span
          key={digits.length - i}
          aria-hidden="true"
          className="relative inline-block h-[1em] overflow-hidden leading-none"
        >
          <span
            className="flex flex-col transition-transform duration-700 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
            style={{ transform: `translateY(-${Number(d) * 10}%)` }}
          >
            {Array.from({ length: 10 }, (_, n) => (
              <span key={n} className="block h-[1em] leading-none">
                {n}
              </span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

/** slide：底色由 SlideMark 畫，按鈕自己不上底色 */
const chipClass = (active: boolean, slide = false) =>
  `ui-pick shrink-0 transition-colors duration-200 ${
    active
      ? slide ? 'text-white' : 'bg-brown-warm text-white shadow-sm'
      : 'bg-accent-soft text-ink-muted ring-1 ring-inset ring-line hover:bg-brown/10 hover:text-brown'
  }`;

/** 手機左右滑動的一排按鈕：右邊淡出漸層提示還有更多，捲到最右邊時漸層消失（同專車接送表格）；電腦版換行不用滑 */
function ScrollRow({
  label,
  scrollToSelected = false,
  children,
}: {
  label: string;
  /** 一打開就把選中的按鈕捲進畫面（只捲這一排，不會捲動整頁） */
  scrollToSelected?: boolean;
  children: ReactNode;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [atEnd, setAtEnd] = useState(false);
  const update = () => {
    const row = rowRef.current;
    if (row) setAtEnd(row.scrollLeft + row.clientWidth >= row.scrollWidth - 4);
  };
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const chip = row.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (scrollToSelected && chip && row.scrollWidth > row.clientWidth) {
      row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
    }
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [scrollToSelected]);

  return (
    <div className="flex items-start gap-2.5">
      {/* 手機：標題分兩行（天數／優惠），和按鈕一樣高，省下寬度給按鈕；電腦一行 */}
      <span className="shrink-0 whitespace-nowrap text-xs font-bold leading-[17px] text-ink sm:leading-[34px]">
        {label.slice(0, 2)}
        <br className="sm:hidden" />
        {label.slice(2)}
      </span>
      <div className="relative min-w-0 flex-1">
        <div
          ref={rowRef}
          onScroll={update}
          className="relative flex items-center gap-2 overflow-x-auto overflow-y-hidden pb-1 max-sm:-my-1.5 max-sm:py-1.5 sm:flex-wrap sm:gap-y-2 sm:overflow-visible"
          style={{ scrollbarWidth: 'none' }}
          aria-label={label}
        >
          {children}
        </div>
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-surface to-transparent transition-opacity duration-200 sm:hidden ${
            atEnd ? 'opacity-0' : 'opacity-100'
          }`}
        />
      </div>
    </div>
  );
}

/**
 * 住宿價格試算：分頁選價位、選住宿天數、選優惠，算出一隻鳥每晚的價格；說明小字統一放最下面。
 * 預設收合：只顯示標題和價格列（預覽），點標題或價格列展開完整的試算。
 */
export function PriceCards({ tiers, title }: { tiers: BirdPriceTier[]; title: string }) {
  const [open, setOpen] = useState(false);
  // 展開收合時，瀏覽器會自動修正捲動位置，標題反而被推走；動畫期間先關掉
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('overflow-anchor', 'none');
    const t = window.setTimeout(() => root.style.removeProperty('overflow-anchor'), 400);
    return () => {
      window.clearTimeout(t);
      root.style.removeProperty('overflow-anchor');
    };
  }, [open]);
  // 預設：中小型鳥、6 天以下、官網活動＋地圖好評＋FB 分享＋FB 打卡（剛好折到 75 折）；純住宿不能與優惠合併，所以不預選
  const [tierId, setTierId] = useState(tiers.find((t) => t.id === 'tier-350')?.id ?? tiers[0]?.id);
  const [stayId, setStayId] = useState('1-6');
  const [promos, setPromos] = useState<string[]>(['web', 'google-review', 'fb-share', 'fb-checkin']);
  const tier = tiers.find((t) => t.id === tierId) ?? tiers[0];
  const stay = STAY_OPTIONS.find((s) => s.id === stayId) ?? STAY_OPTIONS[0];
  if (!tier) return null;

  const selected = PROMO_ORDER.filter((id) => promos.includes(id)).map((id) => PROMO_BY_ID[id]);
  const pair = selected.find((o) => o.kind === 'pair');
  const webOn = selected.some((o) => o.kind === 'web');
  const tasks = selected.filter((o) => o.kind === 'task').length;
  const off = selected.some((o) => o.kind === 'simple') ? SIMPLE_STAY_OFF : 0;
  const multiOn = selected.some((o) => o.kind === 'multi');

  const extraPct = 5 * tasks + (webOn ? WEB_PROMO_PCT : 0) + (multiOn ? 5 : 0);
  /** 純住宿不能與任何優惠合併，折數一律 0 */
  const pctFor = (nights: number) =>
    off > 0 ? 0 : Math.min(MAX_DISCOUNT, (pair ? PAIR_DISCOUNT : 0) + stayTierPct(nights, false) + extraPct);
  const stayPct = stayTierPct(stay.nights, false);
  const pct = pctFor(stay.nights);
  /** 已經折到上限（75 折）：按鈕都還能選，但合計最多 75 折，金額前面顯示「最低只要」 */
  const atMax = pct >= MAX_DISCOUNT;

  const rate = tier.nightlyRate;
  const price = priceAt(rate, pct) - off;
  const hasDiscount = pct > 0 || off > 0;
  const [cr, cg, cb] = priceColor(off > 0 ? (off / rate) * 100 : pct);
  const tone = `rgb(${cr}, ${cg}, ${cb})`;
  const toneBg = `rgba(${cr}, ${cg}, ${cb}, 0.12)`;
  const nextStay = STAY_OPTIONS[STAY_OPTIONS.indexOf(stay) + 1];
  const nextPct = nextStay ? pctFor(nextStay.nights) : 0;

  const togglePromo = (opt: PromoOption) => {
    setPromos((cur) => {
      if (cur.includes(opt.id)) return cur.filter((id) => id !== opt.id);
      // 純住宿不能與任何優惠合併：選它就清掉其他，選其他就取消它
      if (opt.kind === 'simple') return [opt.id];
      // 多鳥・同籠二選一；其他優惠可以複選，互不影響（合計最多 75 折）
      let next = cur.filter((id) => PROMO_BY_ID[id].kind !== 'simple');
      if (CAGE_KINDS.includes(opt.kind))
        next = next.filter((id) => !CAGE_KINDS.includes(PROMO_BY_ID[id].kind));
      return [...next, opt.id];
    });
  };

  return (
    <div className="rounded-2xl border border-line bg-surface">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left sm:px-5"
      >
        <span className="text-base font-bold text-ink">{title}</span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-brown transition-transform duration-300 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      <div className="px-3 pb-5 sm:px-5">
        {/* 展開收合都有高度動畫；收合時加 inert，鍵盤不會跑進去 */}
        <div className="fx-acc fx-acc-quick" data-open={open} inert={!open}>
          <div>
          <div className="space-y-4 pb-4 max-sm:space-y-6 max-sm:pb-5">
            {/* 第一層：鳥的價位（分頁標籤直接寫原價） */}
            <div
              role="tablist"
              aria-label="鳥的大小"
              className="relative grid grid-cols-4 border-b border-line sm:flex sm:gap-6"
            >
              <SlideMark dep={tier.id} line />
              {tiers.map((t) => {
                const active = t.id === tier.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-mark={active}
                    onClick={() => setTierId(t.id)}
                    className={`ui-line flex-col leading-tight transition-colors sm:flex-row sm:gap-1.5 ${
                      active
                        ? 'text-ink'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {tierName(t)}
                    <span
                      className={`font-semibold ${active ? 'text-accent' : ''}`}
                    >
                      {t.nightlyRate}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 第二層：住宿天數（和其他優惠一樣：手機左右滑動、電腦換行；一打開捲到選中的天數） */}
            <ScrollRow label="天數優惠" scrollToSelected>
              {/* 天數只能選一個：底色塊滑過去；優惠可以複選，用勾勾 */}
              <SlideMark dep={stay.id} />
              {STAY_OPTIONS.map((s) => {
                const active = s.id === stay.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={active}
                    data-mark={active}
                    onClick={() => setStayId(s.id)}
                    className={chipClass(active, true)}
                  >
                    <span className="fx-mark-text">{s.label}</span>
                  </button>
                );
              })}
            </ScrollRow>

            {/* 第三層：其他優惠（手機左右滑動、電腦換行；每種優惠之間用直線分開） */}
            <ScrollRow label="其他優惠">
              {PROMO_GROUPS.map((group, gi) => (
                <div key={group.label} className="flex shrink-0 items-center gap-2">
                  {gi > 0 && (
                    <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-ink/20" />
                  )}
                  {group.options.map((opt) => {
                    const active = promos.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        title={opt.detail}
                        onClick={() => togglePromo(opt)}
                        className={chipClass(active)}
                      >
                        <DrawCheck on={active} />
                        {opt.title}
                      </button>
                    );
                  })}
                </div>
              ))}
            </ScrollRow>
          </div>
          </div>
        </div>

        {/* 價格列（收合時就是預覽，點一下展開）：原價（斜線，和省多少錢同樣大小）→ 合計折數小卡 → 省多少錢 ……… （最低只要）折扣後金額 */}
        <div
          onClick={open ? undefined : () => setOpen(true)}
          className={`flex items-center justify-between gap-3 rounded-2xl border border-brown/80 bg-white px-4 py-3.5 shadow-sm sm:px-5 ${
            open ? '' : 'cursor-pointer'
          }`}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
            {hasDiscount ? (
              <span className="relative inline-block whitespace-nowrap text-lg font-bold leading-none text-ink-muted">
                NT${rate}
                <span
                  aria-hidden="true"
                  className="absolute inset-x-[-2px] top-1/2 h-[2px] transition-colors duration-500"
                  style={{ transform: 'translateY(-50%) rotate(-8deg)', backgroundColor: tone }}
                />
              </span>
            ) : (
              <span className="text-xs font-semibold text-ink-muted">原價</span>
            )}
            {hasDiscount && (
              <span
                key={`pct-${pct}-${off}`} // 折數改變時重新出現，彈一下
                className="fx-pop whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-bold transition-colors duration-500"
                style={{ color: tone, backgroundColor: toneBg }}
              >
                {off > 0 ? '純住宿' : zhe(pct)}
              </span>
            )}
            {hasDiscount && (
              <span
                key={`save-${rate - price}`}
                className="fx-pop whitespace-nowrap text-xs font-bold transition-colors duration-500"
                style={{ color: tone }}
              >
                省 {rate - price} 元
              </span>
            )}
          </div>
          <p
            className="shrink-0 whitespace-nowrap text-3xl font-extrabold leading-none transition-colors duration-500"
            style={{ color: tone }}
          >
            {atMax && (
              <span className="best-price-pop mb-1 origin-right text-xs font-bold max-sm:!block max-sm:text-right sm:mb-0 sm:mr-1">
                最低只要
              </span>
            )}
            <span className="mr-0.5 text-sm font-bold">NT$</span>
            <RollingNumber value={price} />
          </p>
        </div>

        {/* 說明小字：全部集中在最下面（展開時才顯示） */}
        <div className="fx-acc fx-acc-quick" data-open={open} inert={!open}>
          <div>
          <ul className="space-y-1 pt-4 text-xs leading-relaxed text-ink-muted">
            {selected.map((o) => (
              <li key={o.id}>
                <span className="font-semibold text-ink-body">{o.noteTitle ?? o.title}：</span>
                {o.detail}
              </li>
            ))}
            {nextStay && nextPct > pct && (
              <li>
                <button
                  type="button"
                  onClick={() => setStayId(nextStay.id)}
                  className="font-semibold text-accent underline decoration-dotted underline-offset-2 hover:text-accent-deep"
                >
                  住滿 {nextStay.nights} 天，每晚只要 NT${priceAt(rate, nextPct)} →
                </button>
              </li>
            )}
            <li>
              一隻鳥每晚價格，折扣可相加，最多 {zhe(MAX_DISCOUNT)}
              （四捨五入到十位數、過年另計），以實際報價為準。
            </li>
          </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
