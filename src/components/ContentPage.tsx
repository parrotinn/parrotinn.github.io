import { lazy, Suspense, useContext, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  House,
  BadgeCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  SquareParking,
  Star,
} from 'lucide-react';
import { NAV_CATEGORIES } from '../data/initialData';
import { pagesOf } from '../site/siteMenu';
import { backToSite, HOME } from '../utils/backToSite';
import { menuGroupOf } from '../utils/routes';
import type {
  FaqCategoryId,
  InnDataStore,
  MediaAsset,
  NavCategoryId,
  ProductCategory,
} from '../types/inn';
import { BoardingCalculator } from './BoardingCalculator';
import { DailySchedule } from './DailySchedule';
import { EquipmentCards } from './EquipmentCards';
import { PriceCards } from './PriceCards';
import { Promotions } from './Promotions';
import { BOARDING_FLOW_STEPS } from '../data/boardingFlow';
import { STORE_MAP_EMBED_URL, TRANSIT_GUIDE } from '../data/transitGuide';
import { PROMOTIONS, promoStatus, WEB_PROMO_ID } from '../data/promotions';
import { WebPromoDialog } from './WebPromoDialog';
import { reviewCountText } from '../utils/reviewText';
import { promoMutedToday } from '../utils/promoMute';
import { RefundTimeline } from './RefundTimeline';
import { Lightbox, LightboxContext, type LightboxState } from './Lightbox';
import { FlowTimeline } from './FlowTimeline';
import { ReceptionCompare } from './ReceptionCompare';
import { SIMPLE_STAY_NAME, SIMPLE_STAY_OFF } from '../utils/pricing';
import { FlightCompare } from './FlightCompare';
import { LoopVideo } from './LoopVideo';
import { useReveal } from '../utils/useReveal';
import { isPrerender } from '../utils/motion';


// 3D導覽（含 three.js）點進去才載入
const Tour3D = lazy(() => import('./Tour3D').then((m) => ({ default: m.Tour3D })));

interface ContentPageProps {
  categoryId: NavCategoryId;
  subItemId: string;
  faqCategoryId?: FaqCategoryId | null;
  dataStore: InnDataStore;
  onSelectPage: (
    categoryId: NavCategoryId,
    subItemId: string,
    faqCategoryId?: FaqCategoryId | null,
  ) => void;
  /** 點 3D 模型上的標籤（跟首頁一樣進到介紹頁） */
  onPrevPage: () => void;
  onNextPage: () => void;
  /** 打開右上角的選單 */
  /** 網址 # 後面的字：常見問題打開那一題、3D 導覽打開那一種 */
  hash?: string;
}

// 評論者名稱遮蔽：每個字（以空白分開）保留頭尾，中間每個字元都換掉，數字拿掉。
// 英文用小寫 o、中文用 O，例如 Justin Tsai → Joooon Tooi、circle64 → cooooe、黃思銘 → 黃O銘
function maskName(name: string): string {
  const maskChar = (ch: string) => (/[A-Za-z]/.test(ch) ? 'o' : 'O');
  return name
    .trim()
    .split(/\s+/)
    .map((word) => {
      const chars = Array.from(word.replace(/\d+/g, ''));
      if (chars.length <= 1) return chars.join('');
      if (chars.length === 2) return chars[0] + maskChar(chars[1]);
      return chars[0] + chars.slice(1, -1).map(maskChar).join('') + chars[chars.length - 1];
    })
    .filter(Boolean)
    .join(' ');
}

// Google 地圖：留下評論／觀看評論
const GOOGLE_WRITE_REVIEW_URL =
  'https://www.google.com.tw/maps/place/%E9%B8%9A%E9%B5%A1%E5%AE%A2%E6%A3%A7%EF%BC%88%E7%B7%9A%E4%B8%8A%E9%A0%90%E7%B4%84%E5%88%B6%EF%BC%89/@25.0436903,121.2965658,18z/data=!4m18!1m9!3m8!1s0x34681f05d799b6d5:0x3ac398235cf76a1!2z6bia6bWh5a6i5qOn77yI57ea5LiK6aCQ57SE5Yi277yJ!8m2!3d25.0436903!4d121.2973869!9m1!1b1!16s%2Fg%2F11h_4zz7w6!3m7!1s0x34681f05d799b6d5:0x3ac398235cf76a1!8m2!3d25.0436903!4d121.2973869!9m1!1b1!16s%2Fg%2F11h_4zz7w6?authuser=0&hl=zh-TW&entry=ttu';
const GOOGLE_READ_REVIEWS_URL =
  'https://www.google.com.tw/maps/place/%E9%B8%9A%E9%B5%A1%E5%AE%A2%E6%A3%A7/@25.0436903,121.2973869,17z/data=!4m7!3m6!1s0x34681f05d799b6d5:0x3ac398235cf76a1!8m2!3d25.0436903!4d121.2973869!9m1!1b1?hl=zh-TW';

// 鳥寶生活照片／影片（Google 雲端硬碟）
const BIRD_LIFE_URL =
  'https://drive.google.com/drive/folders/1Z6U-cbJOEIXjZCTNZ26Ge94V42mJQMuZ';

// 團隊成員：順序對應 Q 版插圖由左至右
const TEAM_MEMBERS = [
  { name: '曼婷', roles: '照顧鸚鵡、整理環境' },
  { name: '犬犬', roles: '專案管理、設備維修' },
  { name: '怡婷', roles: '線上客服、行銷企劃' },
  { name: 'AK', roles: '程式設計' },
  { name: '捲毛', roles: '營運管理' },
];


// 電話顯示為 0955-199-588，連結用 tel:
const formatPhone = (p: string) => p.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1-$2-$3');
const telLinkCls =
  'font-semibold text-accent underline decoration-accent/35 underline-offset-4 hover:decoration-accent';

const SHOP_SUB_TO_CATEGORY: Record<string, ProductCategory> = {
  'shop-toys': '玩具小舖',
  'shop-beds': '睡袋小舖',
  'shop-bowls': '鋼杯小舖',
  'shop-food': '飼料小舖',
  'shop-cages': '鳥籠小舖',
};

const FAQ_CATEGORIES: {
  id: FaqCategoryId;
  label: string;
  summary: string;
}[] = [
  {
    id: 'first-time',
    label: '第一次住宿問題？',
    summary: '預約提供資料、應備與自由攜帶物品、自備飼料與自備鳥籠建議、適應行為整理。',
  },
  {
    id: 'common-boarding',
    label: '住宿常見問題？',
    summary: '易受驚適應、室內活動、攝影機服務、空調溫度說明、預約制原因、環境與收費標準。',
  },
  {
    id: 'services-flow',
    label: '服務及流程說明',
    summary: '硬裝與軟裝設備特色、住宿／換水／水果下午茶／洗籠與深度清理流程。',
  },
  {
    id: 'cage-sizes-faq',
    label: '鳥籠尺寸說明',
    summary: '鳥籠尺寸及建議配置、籠位安排原則，以及小籠至大籠／大站台與保溫箱實拍對照。',
  },
  {
    id: 'feed-guide',
    label: '提供的飼料說明',
    summary: '中大型／小型鳥有殼與無殼綜合飼料成份，以及需自行準備之配方與品項。',
  },
  {
    id: 'care-reminders',
    label: '照顧鸚鵡的其他問題？',
    summary: '前輩們的小提醒：餵奶篇、安全進食篇、室內／室外活動篇、鳥籠篇、洗澡篇、才藝篇。',
  },
];

const CARE_SUBTOPICS = [
  '全部',
  '餵奶篇',
  '安全進食篇',
  '室內活動篇',
  '室外活動篇',
  '鳥籠篇',
  '洗澡篇',
  '才藝篇',
] as const;

const CAGE_SHOP_ZONES = [
  '全部',
  '大籠專區',
  '中籠專區',
  '中小籠專區',
  '小籠專區',
  '外出籠 / 站架',
] as const;

/** 把 **文字** 轉成粗體，其餘照原樣輸出（搭配 whitespace-pre-line 保留換行） */
function renderRichText(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i} className="font-bold text-ink">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    ),
  );
}

/** 常見問題答案：獨立一行的「【標題】」下方空半行再接內文 */
function renderFaqAnswer(text: string) {
  return text.split(/^(【[^】\n]+】)\n/m).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="mb-3.5 block">
        {part}
      </span>
    ) : (
      <span key={i}>{renderRichText(part)}</span>
    ),
  );
}

function MediaCard({
  asset,
  className = '',
  imgClassName = 'max-h-[70vh]',
  revealSelf = false,
}: {
  asset: MediaAsset;
  className?: string;
  imgClassName?: string;
  /** 包在大卡片裡時，也要自己單獨播放捲動進場 */
  revealSelf?: boolean;
}) {
  const openLightbox = useContext(LightboxContext);
  const imgRef = useRef<HTMLImageElement>(null);
  if (!asset.url) return null;
  return (
    <figure
      data-rv-self={revealSelf ? '' : undefined}
      className={`fx-zoom relative overflow-hidden rounded-2xl border border-line bg-white ${className}`}
    >
      {/* 照片已事先依版面比例裁切，這裡等比例縮放填滿卡片；
          有文字的圖不限高度，讓字盡量放大好閱讀 */}
      <img
        ref={imgRef}
        src={asset.url}
        alt={asset.alt}
        loading="lazy"
        className={`block h-auto w-full object-contain ${asset.hasText ? '' : imgClassName}`}
        referrerPolicy="no-referrer"
        data-lb=""
      />
      <button
        type="button"
        aria-label={`放大照片：${asset.alt}`}
        onClick={() => imgRef.current && openLightbox(imgRef.current)}
        className="absolute inset-0 cursor-zoom-in rounded-2xl focus-visible:-outline-offset-4"
      />
    </figure>
  );
}

export function ContentPage({
  categoryId,
  subItemId,
  faqCategoryId = null,
  dataStore,
  onSelectPage,
  onPrevPage,
  onNextPage,
  hash = '',
}: ContentPageProps) {
  const [careSubTopic, setCareSubTopic] = useState<(typeof CARE_SUBTOPICS)[number]>('全部');
  const [cageZoneFilter, setCageZoneFilter] = useState<(typeof CAGE_SHOP_ZONES)[number]>('全部');
  const [openFaqIds, setOpenFaqIds] = useState<string[]>([]);
  // 從搜尋點進來：直接展開那一題
  useEffect(() => {
    if (hash.startsWith('faq-')) setOpenFaqIds((o) => (o.includes(hash) ? o : [...o, hash]));
  }, [hash]);
  // 鳥籠尺寸說明：一進來答案就是展開的
  useEffect(() => {
    if (faqCategoryId === 'cage-sizes-faq') setOpenFaqIds(dataStore.faqs.filter((f) => f.categoryId === faqCategoryId).map((f) => f.id));
  }, [faqCategoryId, dataStore.faqs]);
  const [showRegistration, setShowRegistration] = useState(false);
  const [expandedTransit, setExpandedTransit] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const routeKey = `${categoryId}/${subItemId}/${faqCategoryId ?? ''}`;
  useReveal(sectionRef, routeKey);
  // 照片開著時按瀏覽器上一頁：換頁後照片要跟著關
  useEffect(() => setLightbox(null), [routeKey]);
  const openLightbox = (img: HTMLImageElement) => {
    // 收合中的常見問題照片不列入左右切換
    const imgs = [...(sectionRef.current?.querySelectorAll<HTMLImageElement>('img[data-lb]') ?? [])].filter(
      (n) => !n.closest('[inert]'),
    );
    setLightbox({ items: imgs.map((n) => ({ src: n.src, alt: n.alt })), index: Math.max(0, imgs.indexOf(img)) });
  };

  // 🎁 打開「住宿服務」頁時跳出官網新客見面禮，勾了「今日不再提示」當天就不跳；活動期間外不跳，打包預先產生頁面時也不跳（不然會被存進網頁檔）
  const webPromo = PROMOTIONS.find((p) => p.id === WEB_PROMO_ID);
  const [promoOpen, setPromoOpen] = useState(false);
  useEffect(() => {
    const show =
      subItemId === 'boarding-service' &&
      !isPrerender &&
      webPromo !== undefined &&
      promoStatus(webPromo) === 'active' &&
      !promoMutedToday();
    setPromoOpen(show);
  }, [subItemId, webPromo]);

  const toggleFaqItem = (id: string) => {
    setOpenFaqIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const category = NAV_CATEGORIES.find((c) => c.id === categoryId) ?? NAV_CATEGORIES[0];
  // 上面的分頁和路徑照選單的分類（site/siteMenu.ts）
  const menuGroup = menuGroupOf({ categoryId, subItemId, faqCategoryId });
  const menuPages = pagesOf(menuGroup).map((i) => ({ ...i, parts: i.to.split('/').filter(Boolean) }));
  const here = [categoryId, subItemId, faqCategoryId].filter(Boolean).join('/') + '/';
  const activeTo = menuPages.find((i) => i.to === here)?.to ?? menuPages.find((i) => here.startsWith(i.to))?.to;
  const block =
    dataStore.contentBlocks.find((b) => b.subItemId === subItemId) ??
    dataStore.contentBlocks.find((b) => b.categoryId === category.id);

  if (!block) return null;

  const mediaMap = new Map(dataStore.media.map((m) => [m.id, m]));
  const blockMedia = (block.mediaIds ?? [])
    // 統一編號截圖收進店家資訊的「統一編號」項目內，不放在下方圖片區
    .filter((id) => !(block.specialWidget === 'business-contact' && id === 'placeholder-registration'))
    .map((id) => mediaMap.get(id))
    .filter((m): m is MediaAsset & { url: string } => Boolean(m && m.url));
  const pricingPoster = mediaMap.get('pricing-poster');
  const registrationMedia = mediaMap.get('placeholder-registration');
  const activeShopCategory = SHOP_SUB_TO_CATEGORY[subItemId] ?? '玩具小舖';

  const renderParagraphList = (paragraphs: string[], fill = false) => (
    <div
      className={`space-y-2.5 rounded-2xl border border-line bg-white p-4 sm:p-5 ${
        fill ? 'flex h-full flex-col justify-center' : ''
      }`}
    >
      {paragraphs.map((p, idx) => (
        <p
          key={idx}
          className="whitespace-pre-line text-sm leading-7 text-ink-body sm:text-base"
        >
          {p}
        </p>
      ))}
    </div>
  );


  // 園區導覽：介紹 → 設備卡片 → 一樓、三樓（整排寬，段落橫著排）→ 圖片
  const isParkTour = block.id === 'cb-park-tour';
  const equipment = block.afterMediaSections && (
    <EquipmentCards sections={block.afterMediaSections} renderText={(t) => t.replace(/\*\*/g, '')} />
  );
  const renderCards = () =>
    isParkTour && block.cards ? (
      <div className="space-y-4">
        {block.cards.map((card) => {
          const parts = (card.body ?? '').split('\n\n');
          return (
            <article key={card.title} className="rounded-2xl border border-line bg-white p-5 sm:p-6">
              <h3 className="text-base font-bold text-ink">{card.title}</h3>
              <div className={`mt-2 grid gap-x-8 gap-y-3 ${parts.length > 1 ? 'md:grid-cols-3' : ''}`}>
                {parts.map((t) => (
                  <p key={t.slice(0, 12)} className="text-sm leading-7 text-ink-body">{t}</p>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    ) : block.cards && block.cards.length > 0 ? (
      <div className="grid gap-4 sm:grid-cols-2">
        {block.cards.map((card) => (
          <article
            key={card.title}
            className="rounded-2xl border border-line bg-white p-5"
          >
            <h3 className="text-base font-bold text-ink">{card.title}</h3>
            {card.body && (
              <p className="mt-2 whitespace-pre-line text-sm leading-7 text-ink-body">
                {card.body}
              </p>
            )}
          </article>
        ))}
      </div>
    ) : null;

  const renderBusinessContact = () => (
        <div className="mb-6 grid items-stretch gap-4 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2 sm:p-5">
          <div className="space-y-3 rounded-xl border border-line p-4 text-sm leading-6 text-ink-body sm:p-5">
            <p className="flex items-start gap-2">
              <MapPin className="mt-1 h-4 w-4 shrink-0 text-accent" />
              <span>
                <strong>交通位置：</strong>
                {dataStore.brand.addressMapUrl ? (
                  <a href={dataStore.brand.addressMapUrl} target="_blank" rel="noreferrer" className={telLinkCls}>
                    {dataStore.brand.address}
                  </a>
                ) : (
                  dataStore.brand.address
                )}
              </span>
            </p>
            <p className="flex items-start gap-2">
              <Phone className="mt-1 h-4 w-4 shrink-0 text-accent" />
              <span>
                <strong>聯絡電話：</strong>
                <a href={`tel:${dataStore.brand.phones[0]}`} className={telLinkCls}>
                  {formatPhone(dataStore.brand.phones[0])}
                </a>
                （住宿諮詢）、
                <a href={`tel:${dataStore.brand.phones[1]}`} className={telLinkCls}>
                  {formatPhone(dataStore.brand.phones[1])}
                </a>
                （接待服務）
              </span>
            </p>
            <p className="flex items-start gap-2">
              <Globe className="mt-1 h-4 w-4 shrink-0 text-accent" />
              <span>
                <strong>網路社群：</strong>
                <a href={dataStore.brand.facebookUrl} target="_blank" rel="noreferrer" className={telLinkCls}>
                  Facebook
                </a>
                、
                <a href={dataStore.brand.instagramUrl} target="_blank" rel="noreferrer" className={telLinkCls}>
                  Instagram
                </a>
              </span>
            </p>
            <p className="flex items-start gap-2">
              <SquareParking className="mt-1 h-4 w-4 shrink-0 text-accent" />
              <span>
                <strong>合作停車場：</strong>
                {dataStore.brand.parkingMapUrl ? (
                  <a href={dataStore.brand.parkingMapUrl} target="_blank" rel="noreferrer" className={telLinkCls}>
                    {dataStore.brand.parkingName}
                  </a>
                ) : (
                  dataStore.brand.parkingName
                )}
              </span>
            </p>
            <p className="flex items-start gap-2">
              <Clock className="mt-1 h-4 w-4 shrink-0 text-accent" />
              <span>
                <strong>服務時間：</strong>
                {dataStore.brand.businessHours}
              </span>
            </p>
            <div className="flex items-start gap-2">
              <BadgeCheck className="mt-1 h-4 w-4 shrink-0 text-accent" />
              <div className="min-w-0">
                <strong>統一編號：</strong>
                {dataStore.brand.registrationNumber}
                {registrationMedia?.url && (
                  <button
                    type="button"
                    onClick={() => setShowRegistration((v) => !v)}
                    aria-expanded={showRegistration}
                    aria-controls="registration-proof"
                    className="mt-1 flex items-center gap-1 text-sm font-semibold text-accent hover:text-accent-deep"
                  >
                    {showRegistration ? '收起登記資料' : '查看登記資料'}
                    <ChevronDown
                      className={`h-4 w-4 transition-transform motion-reduce:transition-none ${showRegistration ? 'rotate-180' : ''}`}
                    />
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-col justify-between gap-4 rounded-xl bg-surface-soft p-4 sm:p-5">
            <div className="space-y-3 text-sm leading-6 text-ink-body">
              <div>
                <p className="font-bold text-ink">如需住宿，請於粉專私訊提供：</p>
                <ol className="mt-1.5 space-y-0.5 text-ink-body">
                  <li>1. 聯絡電話及名稱</li>
                  <li>2. 居住地區</li>
                  <li>3. 鳥寶的品種、名字和鳥籠需求</li>
                  <li>4. 住宿期間</li>
                  <li>5. 住宿原因</li>
                </ol>
              </div>
              <div>
                <p className="font-bold text-ink">
                  如需住宿幼鳥，請攜帶湯匙或針筒、奶粉，並於粉專私訊提供：
                </p>
                <ul className="mt-1.5 space-y-0.5 text-ink-body">
                  <li>• 鳥寶年齡</li>
                  <li>• 餵奶方式（包含奶水比例、餵奶技巧、餵奶時間）</li>
                </ul>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={dataStore.brand.messengerUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-p inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-deep"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                私訊預約
              </a>
            </div>
          </div>
          {registrationMedia?.url && showRegistration && (
            <div id="registration-proof" className="sm:col-span-2">
              <MediaCard asset={registrationMedia} />
            </div>
          )}
        </div>
  );

  // 交通方式：標題正常、方式粗體、說明正常；下方嵌入 Google 地圖。標題右邊有展開／收合按鈕，預設展開
  const renderTransitGuide = () => (
    // 外框與卡片樣式比照「住宿價格」：外層米咖啡底、內層白色卡片
    <details
      open
      className="group mb-6 rounded-2xl border border-line bg-surface-soft p-5 sm:p-6"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <h2 className="text-xl font-bold text-ink">交通方式</h2>
        <ChevronDown className="h-5 w-5 shrink-0 text-brown transition-transform duration-300 group-open:rotate-180" />
      </summary>
      <div className="mt-5 space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TRANSIT_GUIDE.map((t) => {
          const expandAsset = t.expandMedia ? mediaMap.get(t.expandMedia.mediaId) : undefined;
          const isOpen = expandedTransit === t.title && Boolean(expandAsset?.url);
          return (
          // 展開路線圖時，這張卡片佔滿整排，圖才看得清楚
          <div
            key={t.title}
            className={`rounded-2xl border border-line bg-white p-5 text-sm leading-6 ${
              isOpen ? 'sm:col-span-2 lg:col-span-3' : ''
            }`}
          >
            <p className="text-ink-muted">{t.title}</p>
            <p className="mt-1 font-bold text-ink">
              {t.method}
              {t.methodLink && (
                <>
                  {' '}
                  <button
                    type="button"
                    onClick={() => onSelectPage(t.methodLink!.categoryId, t.methodLink!.subItemId)}
                    className={`${telLinkCls} font-bold`}
                  >
                    {t.methodLink.label}
                  </button>
                </>
              )}
            </p>
            {t.note && <p className="mt-1 text-ink-body">{t.note}</p>}
            {t.expandMedia && expandAsset?.url && (
              <>
                <button
                  type="button"
                  onClick={() => setExpandedTransit(isOpen ? null : t.title)}
                  aria-expanded={isOpen}
                  className="mt-2 flex items-center gap-1 text-sm font-semibold text-accent hover:text-accent-deep"
                >
                  {isOpen ? '收起行車路線' : t.expandMedia.label}
                  <ChevronDown
                    className={`h-4 w-4 transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isOpen && (
                  <div className="mt-3">
                    <MediaCard asset={expandAsset as MediaAsset & { url: string }} />
                  </div>
                )}
              </>
            )}
          </div>
          );
        })}
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-white">
        <iframe
          src={STORE_MAP_EMBED_URL}
          title="鸚鵡客棧位置地圖"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          className="block h-[320px] w-full sm:h-[380px]"
          allowFullScreen
        />
      </div>
      </div>
    </details>
  );

  const renderWarning = () => (
    <div className="rounded-2xl border border-accent/30 bg-notice p-5">
      <p className="text-sm font-semibold leading-7 text-ink-body">{block.warning}</p>
    </div>
  );
  const featureMedia = block.featureCard ? mediaMap.get(block.featureCard.mediaId) : undefined;

  const hasMedia = blockMedia.length > 0;
  const hasParagraphs = block.paragraphs.length > 0;
  // 單張圖片＋文字並排時，紅字注意事項放在文字卡片下方
  const warningBesideImage =
    blockMedia.length === 1 && hasParagraphs && !blockMedia[0].hasText && Boolean(block.warning);
  const useCompactSideImage =
    block.id === 'cb-shop-toys' || block.id === 'cb-shop-food' || block.id === 'cb-custom-general';
  // 專車接送：右側兩張卡片以正常字級填滿，左側圖片配合兩張卡片的總高度填滿（桌機版）
  const useWideImage = block.id === 'cb-shuttle';

  return (
    <LightboxContext value={openLightbox}>
    <section
      ref={sectionRef}
      className="fx-page mx-auto w-full max-w-5xl px-4 pb-20 pt-6 sm:px-6 md:px-8"
    >
      {lightbox && <Lightbox state={lightbox} onClose={() => setLightbox(null)} />}
      {promoOpen && webPromo && (
        <WebPromoDialog
          promo={webPromo}
          onClose={() => setPromoOpen(false)}
          onGoPromo={() => {
            onSelectPage('tools', 'promotions');
            // 等活動頁畫好，再捲到那張活動卡片，客人直接截圖
            window.setTimeout(() => document.getElementById(webPromo.id)?.scrollIntoView({ block: 'start' }), 150);
          }}
        />
      )}
      {/* Breadcrumb */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
          <a
            href={HOME}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              backToSite(true);
            }}
            className="-my-3 inline-flex min-h-11 items-center gap-1 font-medium text-ink-body hover:text-brown"
          >
            <House className="h-3.5 w-3.5" />
            首頁
          </a>
          <ChevronRight className="h-3.5 w-3.5 opacity-60" />
          {(menuPages.length > 1 || menuGroup.label !== block.title) && (
            <>
              <span>{menuGroup.label}</span>
              <ChevronRight className="h-3.5 w-3.5 opacity-60" />
            </>
          )}
          <span className="font-semibold text-brown">{block.title}</span>
        </div>
      </div>

      {/* 同一類的分頁（只有一頁的分類不用顯示） */}
      {menuPages.length > 1 && (
        <div className="mb-5 flex flex-wrap gap-2 border-b border-line pb-3">
          {menuPages.map((p) => (
            <button
              key={p.to}
              type="button"
              aria-current={p.to === activeTo ? 'page' : undefined}
              onClick={() => onSelectPage(p.parts[0] as NavCategoryId, p.parts[1], (p.parts[2] as FaqCategoryId) ?? null)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                p.to === activeTo
                  ? 'bg-brown-warm text-white shadow-sm'
                  : 'bg-white text-ink-body border border-line hover:border-brown hover:text-brown'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      {/* Page Heading with Left/Right Object Navigation Arrows */}
      <header className="relative mb-5 space-y-2 rounded-2xl border border-transparent">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {block.title}
          </h1>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onPrevPage}
              aria-label="上一頁介紹"
              data-testid="prev-object-btn"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line-strong bg-white text-ink shadow-sm transition-colors hover:border-brown-warm hover:bg-brown-warm hover:text-white"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={onNextPage}
              aria-label="下一頁介紹"
              data-testid="next-object-btn"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line-strong bg-white text-ink shadow-sm transition-colors hover:border-brown-warm hover:bg-brown-warm hover:text-white"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>
        {block.subtitle && (
          <p className="text-sm leading-relaxed text-ink-muted sm:text-base">
            {block.subtitle}
          </p>
        )}
      </header>

      {/* Top Callout when viewing unified 住宿服務 so important notices appear first */}
      {block.callout && block.specialWidget === 'boarding-service-unified' && (
        <div
          data-testid="important-notice-top"
          className={`mb-6 rounded-2xl border p-5 ${
            block.callout.tone === 'warm'
              ? 'border-accent/30 bg-notice'
              : 'border-line bg-surface-soft'
          }`}
        >
          <h3 className="text-base font-bold text-ink">{block.callout.title}</h3>
          <ul className="mt-2.5 space-y-1.5 text-sm leading-6 text-ink-body">
            {block.callout.items.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Highlights：放在文字介紹上方 */}
      {block.highlights && block.highlights.length > 0 && (
        <div
          className={`mb-4 grid gap-3 ${block.highlights.length > 1 ? 'sm:grid-cols-3' : ''}`}
        >
          {block.highlights.map((h, idx) => (
            <div
              key={idx}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-2xl border border-line bg-surface-soft px-5 py-4"
            >
              <p className="text-base font-medium text-ink-muted">{h.label}</p>
              <p className="text-base font-bold text-ink">{h.value}</p>
            </div>
          ))}
        </div>
      )}

      {block.specialWidget === 'business-contact' && renderBusinessContact()}
      {block.specialWidget === 'business-contact' && renderTransitGuide()}

      {block.specialWidget === 'boarding-flow' && (
        <div className="mb-6 space-y-4">
          <FlowTimeline
            steps={BOARDING_FLOW_STEPS}
            photo={
              // 手機：橫幅裁切在鳥寶；電腦：填滿左半邊
              <figure className="fx-zoom relative aspect-[4/3] overflow-hidden md:aspect-auto">
                <img
                  src={import.meta.env.BASE_URL + 'assets/photos/boarding_flow.webp'}
                  alt="兩隻和尚鸚鵡在住宿籠內的食碗邊用餐"
                  width={1100}
                  height={1467}
                  data-lb=""
                  className="absolute inset-0 h-full w-full object-cover object-[50%_66%]"
                />
                <button
                  type="button"
                  aria-label="放大照片：兩隻和尚鸚鵡在住宿籠內的食碗邊用餐"
                  onClick={(e) => {
                    const img = e.currentTarget.parentElement?.querySelector('img');
                    if (img) openLightbox(img);
                  }}
                  className="absolute inset-0 cursor-zoom-in focus-visible:-outline-offset-4"
                />
              </figure>
            }
          />
        </div>
      )}

      {block.specialWidget === 'flight-compare' && (
        <div className="mb-6">
          <FlightCompare />
        </div>
      )}

      {/* Main Intro: Balanced layout minimizing whitespace without cropping any image */}
      {(hasMedia || hasParagraphs || Boolean(block.cards?.length)) && (
        <div className="mb-6 space-y-4">
          {blockMedia.length === 1 && hasParagraphs && !blockMedia[0].hasText ? (
            <>
              <div className="grid items-stretch gap-5 md:grid-cols-12">
                <div
                  className={
                    useWideImage
                      ? 'md:col-span-7'
                      : `self-center ${useCompactSideImage ? 'md:col-span-4' : 'md:col-span-6'}`
                  }
                >
                  {useWideImage ? (
                    <figure className="fx-zoom relative overflow-hidden rounded-2xl border border-line bg-white md:h-full">
                      <img
                        src={blockMedia[0].url}
                        alt={blockMedia[0].alt}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        data-lb=""
                        className="block h-auto w-full md:absolute md:inset-0 md:h-full md:object-cover"
                      />
                      <button
                        type="button"
                        aria-label={`放大照片：${blockMedia[0].alt}`}
                        onClick={(e) => {
                          const img = e.currentTarget.parentElement?.querySelector('img');
                          if (img) openLightbox(img);
                        }}
                        className="absolute inset-0 cursor-zoom-in rounded-2xl focus-visible:-outline-offset-4"
                      />
                    </figure>
                  ) : (
                    <MediaCard asset={blockMedia[0]} />
                  )}
                </div>
                <div
                  className={`flex flex-col gap-4 ${useWideImage ? 'md:col-span-5' : useCompactSideImage ? 'md:col-span-8' : 'md:col-span-6'}`}
                >
                  {useWideImage ? (
                    <>
                      {renderParagraphList(block.paragraphs)}
                      {block.warning && renderWarning()}
                    </>
                  ) : (
                    <>
                      <div className="flex-1">{renderParagraphList(block.paragraphs, true)}</div>
                      {block.warning && renderWarning()}
                    </>
                  )}
                </div>
              </div>
              {renderCards()}
            </>
          ) : (
            <>
              {hasParagraphs && renderParagraphList(block.paragraphs)}
              {isParkTour && equipment}
              {renderCards()}
              {hasMedia && (
                <div
                  className={
                    block.id === 'cb-business-info'
                      ? 'grid items-center gap-4 sm:grid-cols-12'
                      : blockMedia.length === 1
                        ? blockMedia[0].hasText
                          ? 'mx-auto max-w-3xl'
                          : 'max-w-xl'
                        : block.id === 'cb-team-members'
                          ? 'grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5'
                          : block.id === 'cb-philosophy'
                          ? 'grid items-start gap-4 sm:grid-cols-2'
                          : block.id === 'cb-free-flight'
                          ? 'grid grid-cols-2 gap-4 sm:grid-cols-4'
                          : block.id === 'cb-park-tour'
                          ? 'grid grid-cols-2 gap-3 sm:grid-cols-4'
                          : blockMedia.length === 2
                          ? 'grid items-center gap-4 sm:grid-cols-2'
                          : 'grid items-center gap-4 sm:grid-cols-2 lg:grid-cols-3'
                  }
                >
                  {blockMedia.map((item, idx) => {
                    const businessSpan =
                      block.id === 'cb-business-info'
                        ? item.hasText || blockMedia.filter((m) => !m.hasText).length === 1
                          ? 'sm:col-span-12'
                          : 'sm:col-span-6'
                        : block.id === 'cb-free-flight' && idx === 0
                          ? 'col-span-full'
                          : item.hasText && blockMedia.length > 1 && block.id !== 'cb-philosophy'
                          ? 'sm:col-span-full'
                          : '';
                    if (block.id === 'cb-team-members') {
                      const member = TEAM_MEMBERS[idx];
                      return (
                        <div key={item.id} className="space-y-2 text-center">
                          <MediaCard asset={item} />
                          {member && (
                            <div>
                              <p className="text-lg font-bold text-ink">{member.name}</p>
                              <p className="mt-0.5 text-sm text-ink-body">{member.roles}</p>
                            </div>
                          )}
                        </div>
                      );
                    }
                    return (
                      <MediaCard
                        key={item.id}
                        asset={item}
                        className={businessSpan}
                      />
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 圖片下方的補充文字（例如園區導覽下方的設備介紹） */}
      {block.afterMediaText && (
        <div className="mb-6 space-y-4">
          {/* 以「【標題】」前的空行分段，每段一張全寬卡片（上下排列）；段落第一行「【標題】」當卡片標題，標題與內文之間空一行 */}
          {block.afterMediaText.split(/\n\s*\n(?=(?:\*\*)?【)/).map((section, i) => {
            const [firstLine, ...rest] = section.split('\n');
            const heading = firstLine.match(/^(?:\*\*)?【(.+)】(?:\*\*)?$/)?.[1];
            const body = heading ? rest.join('\n').trim() : section;
            return (
              <div
                key={i}
                className="rounded-2xl border border-line bg-surface-soft p-5 sm:p-6"
              >
                {heading && <h3 className="mb-4 text-base font-bold text-ink">{heading}</h3>}
                <p className="whitespace-pre-line text-sm leading-7 text-ink-body sm:text-base">
                  {renderRichText(body)}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {!isParkTour && equipment}

      {block.warning && !warningBesideImage && <div className="mb-6">{renderWarning()}</div>}

      {/* 圖片＋文字介紹卡片（例如捐款對象） */}
      {featureMedia?.url && block.featureCard && (
        <div className="mb-6 grid items-center gap-5 rounded-2xl border border-line bg-white p-4 sm:grid-cols-12 sm:p-5">
          <div className="sm:col-span-7">
            <MediaCard asset={featureMedia} />
          </div>
          <p className="text-base font-bold leading-7 text-ink sm:col-span-5">
            {block.featureCard.text}
          </p>
        </div>
      )}

      {block.id === 'cb-cny-adjustment' && <RefundTimeline />}

      {/* Standard Callout for non-unified blocks */}
      {block.callout && block.specialWidget !== 'boarding-service-unified' && (
        <div
          className={`mb-6 rounded-2xl border p-5 ${
            block.callout.tone === 'warm'
              ? 'border-accent/30 bg-notice'
              : 'border-line bg-surface-soft'
          }`}
        >
          <h3 className="text-sm font-bold text-ink">{block.callout.title}</h3>
          <ul className="mt-2 space-y-1.5 text-sm text-ink-body">
            {block.callout.items.map((item, idx) => (
              <li key={idx}>• {item}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Special Interactive Widgets */}
      {block.specialWidget === 'boarding-service-unified' && (
        <div className="space-y-8">
          {/* Merged Daily Schedule */}
          <section id="daily" className="scroll-mt-20 space-y-4 rounded-2xl border border-line bg-surface-soft p-5 sm:p-6">
            <h2 className="text-xl font-bold text-ink">每日住宿日程表</h2>
            <DailySchedule slots={dataStore.dailySchedule} media={dataStore.media} />
          </section>

          {/* Merged Boarding Pricing */}
          <section id="price" className="scroll-mt-20 space-y-5 rounded-2xl border border-line bg-surface-soft p-5 sm:p-6">
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-ink">住宿價格</h2>
              <p className="text-sm leading-7 text-ink-body">
                我們接受現金或銀行轉帳付款，收款帳號：國泰世華 013，帳號末五碼 93935，完整帳號請私訊確認。匯款成功後，請幫我們上傳匯款明細到鸚鵡客棧的粉專私訊，以核對付款資料，謝謝您的配合！
              </p>
            </div>

            {/* 電腦版：價格圖在左、300–550 價格卡片在右，純住宿方案接在價格卡片下面，再下面是試算；價格圖完整顯示不裁切，右邊卡片撐到和圖一樣高；手機版價格圖排在最下面 */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {pricingPoster?.url && (
              <MediaCard
                asset={{ ...pricingPoster, url: pricingPoster.url }}
                revealSelf
                className="order-last mx-auto w-full max-w-xl lg:order-none lg:max-w-none lg:self-start"
              />
            )}
            <div className="grid gap-4 sm:grid-cols-2 lg:gap-3">
              {dataStore.priceTiers.map((tier) => (
                <div
                  key={tier.id}
                  className="flex flex-col justify-between rounded-2xl border border-line bg-white p-5 lg:p-4"
                >
                  <div>
                    <h3 className="text-base font-bold text-ink">{tier.label}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-ink-body">
                      {tier.description}
                    </p>
                  </div>
                  <p className="mt-4 text-2xl font-extrabold text-accent">
                    NT$ {tier.nightlyRate}
                    <span className="ml-1 text-xs font-medium text-ink-muted">／隻／晚</span>
                  </p>
                </div>
              ))}
              {/* 住宿方案：規則與 pricing.ts 的 simpleStayDiscount 一致；寬度和上面兩張卡片一樣 */}
              <div className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 sm:col-span-2 lg:p-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h3 className="text-base font-bold text-ink">{SIMPLE_STAY_NAME}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-body">
                    住宿期間用訊息回報鳥寶狀況，不餵食水果、不拍照片和影片。不能與任何優惠合併使用，過年期間（2/5–2/9）不適用。
                  </p>
                </div>
                <p className="shrink-0 text-2xl font-extrabold text-accent">
                  減 {SIMPLE_STAY_OFF} 元
                  <span className="ml-1 text-xs font-medium text-ink-muted">／隻／晚</span>
                </p>
              </div>
            </div>

            {/* 試算每晚價格：預設收合，只顯示價格列預覽；點標題或價格列展開 */}
            <div className="min-w-0 lg:col-span-2">
              <PriceCards tiers={dataStore.priceTiers} title="試算每晚價格" />
            </div>
            <div className="lg:col-span-2">
              <button type="button" onClick={() => onSelectPage('boarding', 'boarding-calculator')} className="btn-s inline-flex min-h-11 items-center gap-1 rounded-xl border border-line-strong bg-white px-4 text-sm font-semibold text-brown">
                填日期和鳥寶，算實際金額
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            </div>
          </section>
        </div>
      )}

      {block.specialWidget === 'promotions' && (
        <Promotions
          promotions={PROMOTIONS}
          messengerUrl={dataStore.brand.messengerUrl}
          onOpenPage={(r) => onSelectPage(r.categoryId, r.subItemId)}
        />
      )}

      {block.specialWidget === 'daily-schedule' && (
        <DailySchedule slots={dataStore.dailySchedule} media={dataStore.media} />
      )}

      {block.specialWidget === 'pricing-tiers' && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {dataStore.priceTiers.map((tier) => (
              <div
                key={tier.id}
                className="flex flex-col justify-between rounded-2xl border border-line bg-white p-5"
              >
                <div>
                  <h3 className="text-base font-bold text-ink">{tier.label}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-body">{tier.description}</p>
                </div>
                <p className="mt-4 text-2xl font-extrabold text-accent">
                  NT$ {tier.nightlyRate}
                  <span className="ml-1 text-xs font-medium text-ink-muted">／隻／晚</span>
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-line bg-surface-soft p-5">
            <h3 className="text-base font-bold text-ink">住宿加價購</h3>
            <ul className="mt-3 divide-y divide-line text-sm text-ink-body">
              <li className="flex items-center justify-between py-2.5">
                <span>過年期間</span>
                <span className="font-bold text-accent">加 50 元</span>
              </li>
              <li className="flex items-center justify-between py-2.5">
                <span>使用保溫箱</span>
                <span className="font-bold text-accent">加 100 元</span>
              </li>
              <li className="flex items-center justify-between py-2.5">
                <span>簡易餵食服務</span>
                <span className="font-bold text-accent">加 100 元起</span>
              </li>
              <li className="flex items-center justify-between py-2.5">
                <span>繁瑣餵食服務</span>
                <span className="font-bold text-accent">加 150 元起</span>
              </li>
            </ul>
          </div>
        </div>
      )}

      {block.specialWidget === 'cage-equipment' && (
        <div className="grid gap-5 md:grid-cols-3">
          {dataStore.cageEquipment.map((cage) => {
            const media = cage.mediaId ? mediaMap.get(cage.mediaId) : undefined;
            return (
              <article
                key={cage.id}
                className="overflow-hidden rounded-2xl border border-line bg-white"
              >
                {media?.url && (
                  <MediaCard
                    asset={media}
                    className="rounded-none border-0 border-b border-line"
                  />
                )}
                <div className="space-y-2 p-4">
                  <p className="text-xs font-semibold text-accent">{cage.dimensions}</p>
                  <h3 className="text-base font-bold text-ink">{cage.name}</h3>
                  <p className="text-xs text-ink-body">{cage.material}</p>
                  <p className="text-xs leading-relaxed text-ink-body">
                    {cage.recommendedNote}
                  </p>
                  <ul className="space-y-1 border-t border-line pt-2 text-xs text-ink-muted">
                    {cage.includedItems.map((it, idx) => (
                      <li key={idx}>• {it}</li>
                    ))}
                  </ul>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {block.specialWidget === 'calculator' && (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => {
              onSelectPage('boarding', 'boarding-service');
              window.setTimeout(() => document.getElementById('price')?.scrollIntoView({ block: 'start' }), 350);
            }}
            className="btn-s inline-flex min-h-11 items-center gap-1 rounded-xl border border-line-strong bg-white px-4 text-sm font-semibold text-brown"
          >
            看各種鳥寶的住宿價格
            <ChevronRight className="h-4 w-4" />
          </button>
          <BoardingCalculator dataStore={dataStore} />
        </div>
      )}

      {block.specialWidget === 'boarding-notices' && (
        <div className="space-y-5">
          {[
            {
              title: '入住須知',
              items: dataStore.boardingNotices
                .filter((n) => n.isHeader)
                .map((n, idx) => ({ id: n.id, text: `${idx + 1}. ${n.text.replace(/^\d+\.\s*/, '')}` })),
            },
            {
              title: '住宿政策',
              items: dataStore.boardingNotices
                .filter((n) => !n.isHeader)
                .map((n) => ({ id: n.id, text: `${n.index}. ${n.text}` })),
            },
          ].map((section) => (
            <section
              key={section.title}
              className="space-y-3 rounded-2xl border border-line bg-white p-4 sm:p-5"
            >
              <h2 className="text-xl font-bold text-ink">{section.title}</h2>
              <div className="space-y-2.5">
                {section.items.map((item) => (
                  <p
                    key={item.id}
                    className="whitespace-pre-line text-sm leading-7 text-ink-body sm:text-base"
                  >
                    {item.text}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {block.specialWidget === 'faq' && (
        <div className="space-y-5">
          {!faqCategoryId ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-line bg-surface-soft p-4">
                <p className="text-sm font-bold text-ink">
                  鸚鵡客棧 Parrot Inn 常見問題｜請選擇問題分類瀏覽
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  點選下方各分類卡片後，即可進入查看完整 Q&A 說明與注意事項。
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {FAQ_CATEGORIES.map((cat, idx) => {
                  const count = dataStore.faqs.filter((f) => f.categoryId === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setCareSubTopic('全部');
                        setOpenFaqIds([]);
                        onSelectPage('tools', 'boarding-faq', cat.id);
                      }}
                      className="fx-link flex flex-col justify-between rounded-2xl border border-line bg-white p-5 text-left transition-colors hover:border-brown hover:bg-surface-soft"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex h-6 items-center rounded-md bg-accent-soft px-2 text-xs font-bold text-brown">
                            0{idx + 1}
                          </span>
                          <span className="text-xs font-medium text-ink-muted">
                            {count} 則說明
                          </span>
                        </div>
                        <h3 className="mt-3 text-base font-bold text-ink">{cat.label}</h3>
                        <p className="mt-1.5 text-xs leading-6 text-ink-body">{cat.summary}</p>
                      </div>
                      <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-accent">
                        進入查看 Q&A
                        <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOpenFaqIds([]);
                    onSelectPage('tools', 'boarding-faq', null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line-strong bg-white px-3.5 py-2 text-xs font-semibold text-brown hover:bg-accent-soft"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  返回常見問題分類
                </button>
                <span className="text-xs font-semibold text-ink-muted">
                  目前分類：{FAQ_CATEGORIES.find((c) => c.id === faqCategoryId)?.label}
                </span>
              </div>

              {/* Quick 3rd-level category switcher */}
              <div className="flex flex-wrap gap-2">
                {FAQ_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setCareSubTopic('全部');
                      setOpenFaqIds([]);
                      onSelectPage('tools', 'boarding-faq', cat.id);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      faqCategoryId === cat.id
                        ? 'bg-brown-warm text-white'
                        : 'border border-line bg-white text-ink-body hover:border-brown'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* Sub-topic tabs specifically inside 照顧鸚鵡的其他問題？ */}
              {faqCategoryId === 'care-reminders' && (
                <div className="flex flex-wrap gap-1.5 rounded-xl bg-accent-soft p-2.5">
                  {CARE_SUBTOPICS.map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => {
                        setCareSubTopic(topic);
                        setOpenFaqIds([]);
                      }}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                        careSubTopic === topic
                          ? 'bg-brown-warm text-white'
                          : 'bg-white text-ink-body hover:bg-surface-soft'
                      }`}
                    >
                      {topic}
                    </button>
                  ))}
                </div>
              )}

              <p className="text-xs font-medium text-ink-muted">
                點擊下方問題即可展開詳細內容說明。
              </p>

              <div className="space-y-3">
                {dataStore.faqs
                  .filter(
                    (f) =>
                      f.categoryId === faqCategoryId &&
                      (faqCategoryId !== 'care-reminders' ||
                        careSubTopic === '全部' ||
                        f.subTopic === careSubTopic),
                  )
                  .map((faq) => {
                    const isOpen = openFaqIds.includes(faq.id);
                    const faqMedia = (faq.mediaIds ?? [])
                      .map((id) => mediaMap.get(id))
                      .filter((m): m is MediaAsset => Boolean(m));
                    return (
                      <div
                        key={faq.id}
                        id={faq.id}
                        className="scroll-mt-20 overflow-hidden rounded-2xl border border-line bg-white"
                      >
                        <button
                          type="button"
                          onClick={() => toggleFaqItem(faq.id)}
                          aria-expanded={isOpen}
                          className="flex w-full items-center justify-between gap-3 p-5 text-left transition-colors hover:bg-surface-soft"
                        >
                          <div>
                            <h3 className="text-sm font-bold text-ink">
                              Q：{faq.question}
                            </h3>
                          </div>
                          <ChevronDown className={`h-5 w-5 shrink-0 text-brown transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
                        </button>
                        <div className="fx-acc" data-open={isOpen} inert={!isOpen}>
                          <div>
                          <div className="border-t border-line bg-surface-soft/60 px-5 pb-5 pt-4 space-y-4">
                            <p className="whitespace-pre-line text-sm leading-7 text-ink-body">
                              {renderFaqAnswer(faq.answer)}
                            </p>
                            {faqMedia.some((m) => m.url) && (
                              <div className="grid items-center gap-4 sm:grid-cols-3">
                                {faqMedia
                                  .filter((item) => item.url)
                                  .map((item) => (
                                    <MediaCard
                                      key={item.id}
                                      asset={item}
                                      className={item.hasText ? 'sm:col-span-full' : ''}
                                    />
                                  ))}
                              </div>
                            )}
                          </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      )}

      {block.specialWidget === 'custom-services' && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {dataStore.customServices
              .filter((s) => s.active)
              .map((svc) => (
                <article
                  key={svc.id}
                  className={`flex overflow-hidden rounded-2xl border border-line bg-white ${
                    svc.id === 'svc-paid-flight' ? 'sm:col-span-2' : ''
                  }`}
                >
                  {/* 影片放卡片右側、與卡片等高，四周留白邊並做圓角，像一張裱框照片 */}
                  {svc.id === 'svc-single-med-milk' && (
                    <LoopVideo
                      src={import.meta.env.BASE_URL + 'assets/videos/monk_eating.mp4'}
                      poster={import.meta.env.BASE_URL + 'assets/videos/monk_eating.webp'}
                      label="和尚鸚鵡站在木台上，吃白色小碗裡的食物"
                      className="order-last my-3 mr-3 min-h-40 w-[7.5rem] shrink-0 self-stretch rounded-xl sm:min-h-48 sm:w-36"
                    />
                  )}
                  <div className={`flex min-w-0 flex-1 flex-col justify-between gap-4 p-5 ${svc.id === 'svc-single-med-milk' ? 'pr-4' : ''}`}>
                  <div>
                    <h3 className="text-base font-bold text-ink">{svc.name}</h3>
                    <p className="mt-2 text-sm leading-6 text-ink-body">{svc.description}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    <p className="text-sm font-bold text-accent">
                      {svc.unitLabel}加收 {svc.price} 元
                    </p>
                    {svc.id === 'svc-paid-flight' && (
                      <button
                        type="button"
                        onClick={() => onSelectPage('custom', 'free-flight')}
                        className="btn-s inline-flex items-center rounded-xl border border-line-strong bg-accent-soft px-4 py-2 text-sm font-semibold text-accent-deep"
                      >
                        看免費與收費的差別
                      </button>
                    )}
                  </div>
                  </div>
                </article>
              ))}
          </div>

          <div className="rounded-2xl border border-accent/30 bg-notice p-5">
            <h3 className="text-base font-bold text-ink">加價服務備註與預約提醒</h3>
            <p className="mt-2 text-sm leading-7 text-ink-body">
              第三至第六點部分需要自備備品。以上列舉之加價服務項目，將視情況接待安排，如遇特殊狀況將調漲金額或拒絕住宿！因此建議您在住宿之前與我們確認您的住宿需求，以提供更符合您需求的服務項目。
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface-soft p-5">
            <h3 className="text-base font-bold text-ink">合作醫院服務：鸚鵡指甲修剪</h3>
            <p className="mt-2 text-sm leading-7 text-ink-body">
              與逗號寵物醫院合作，提供鸚鵡指甲修剪服務，費用約為 350 元（每次掛號費 0 至 100 元＋診療費 100 元＋每隻診察費 100 至 150 元＋代為服務費 100 元）。
            </p>
          </div>
        </div>
      )}

      {block.specialWidget === 'overtime-reception' && (
        <div className="space-y-6">
          <ReceptionCompare />
          {/* （免費）自助接待服務 */}
          <details className="group rounded-2xl border border-line bg-white p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-bold text-ink">（免費）自助接待服務</h2>
                <span className="inline-block rounded-md bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-brown">
                  免費服務
                </span>
              </div>
              <ChevronDown className="h-5 w-5 shrink-0 text-brown transition-transform duration-300 group-open:rotate-180 motion-reduce:transition-none" />
            </summary>
            <div className="mt-4 space-y-5 border-t border-line pt-4">
              <p className="text-sm leading-7 text-ink-body">
                如果您需要在非營業時間內接送鳥寶，請使用我們的自助接待系統，具體操作如下：
              </p>

            <section className="space-y-2">
              <h3 className="text-base font-bold text-ink">一、影片介紹</h3>
              <p className="text-sm leading-7 text-ink-body">暫時不提供影片介紹。</p>
            </section>

            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-ink">二、操作須知</h3>
              <ol className="space-y-3 text-sm leading-7 text-ink-body">
                <li>
                  <p>1. 我們會在一天前與您確認，外出籠樣式、攜帶物品及付款資訊。</p>
                  <p className="mt-0.5 pl-4">
                    • 此功能僅限一次開關鐵捲門，請提前準備好所有攜帶物品（如睡袋、站棍、玩具、飼料等）。
                  </p>
                  <p className="pl-4">
                    • 如您是接回鳥寶，會請您在一天前以匯款方式支付住宿費用。
                  </p>
                </li>
                <li>
                  <p>2. 請按下門鈴，鐵捲門將在稍後自動開啟。</p>
                </li>
                <li>
                  <p>
                    3. 若為送交鳥寶：請依音響系統引導，將鳥寶的外出籠放置於檯面上並上鎖。／若為接回鳥寶：音響系統會引導您領取外出籠，並請務必於取回後將鎖頭歸還至指定位置。
                  </p>
                  <p className="mt-0.5 pl-4">
                    • 此空間僅作短暫等待使用，因此不提供水與飼料。
                  </p>
                </li>
                <li>
                  <p>
                    4. 離開前請確保，送交的外出籠已鎖妥／接回的鎖頭已歸還，並勿放置於地面或不安全位置，確保鳥寶安全。
                  </p>
                </li>
                <li>
                  <p>5. 一切皆妥當後，請按下門鈴，鐵捲門將自動關閉。</p>
                  <p className="mt-0.5 pl-4">
                    • 在您使用自助服務期間，我們對鳥寶的安全恕不負責，請飼主多加留意。
                  </p>
                </li>
                <li>
                  <p>6. 請勿進入管制區域（如柵欄門或鐵門內），亦請勿偷竊或破壞任何設備。</p>
                  <p className="mt-0.5 pl-4">
                    • 此處已設置監控鏡頭，如因進入管制區域觸發警報或造成影響，我們將依法追究法律責任。
                  </p>
                </li>
                <li>
                  <p>7. 工作人員將在數分鐘至數小時內抵達現場提供服務，請您放心使用該服務。</p>
                </li>
              </ol>
            </section>

            <section className="space-y-2">
              <h3 className="text-base font-bold text-ink">三、緊急聯絡方式</h3>
              <p className="text-sm leading-7 text-ink-body">
                如果有任何問題，請致電{' '}
                <a href={`tel:${dataStore.brand.phones[0]}`} className={telLinkCls}>
                  {formatPhone(dataStore.brand.phones[0])}
                </a>
                {' / '}
                <a href={`tel:${dataStore.brand.phones[1]}`} className={telLinkCls}>
                  {formatPhone(dataStore.brand.phones[1])}
                </a>
                ，感謝您的配合！
              </p>
            </section>
            </div>
          </details>

          {/* （付費）人工接待服務 */}
          <details className="group rounded-2xl border border-line bg-white p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-bold text-ink">（付費）人工接待服務</h2>
                <span className="inline-block rounded-md bg-notice px-2.5 py-0.5 text-xs font-bold text-accent">
                  付費服務
                </span>
              </div>
              <ChevronDown className="h-5 w-5 shrink-0 text-brown transition-transform duration-300 group-open:rotate-180 motion-reduce:transition-none" />
            </summary>
            <div className="mt-4 space-y-5 border-t border-line pt-4">
              <p className="text-sm leading-7 text-ink-body">
                適合希望鳥寶立即享有完整照顧者，由專人接待並直接入住正式住宿環境（含水與飼料提供）。
              </p>

            <section className="space-y-3">
              <h3 className="text-base font-bold text-ink">費用計算</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-line bg-surface-soft p-4">
                  <p className="text-xs font-semibold text-ink-muted">2小時內</p>
                  <p className="mt-1 text-sm font-bold text-ink">收取半日住宿費用。</p>
                </div>
                <div className="rounded-xl border border-line bg-surface-soft p-4">
                  <p className="text-xs font-semibold text-ink-muted">2–4小時內</p>
                  <p className="mt-1 text-sm font-bold text-ink">收取一日住宿費用。</p>
                </div>
                <div className="rounded-xl border border-line bg-surface-soft p-4">
                  <p className="text-xs font-semibold text-ink-muted">超過4小時</p>
                  <p className="mt-1 text-sm font-bold text-ink-body">恕不提供接待服務。</p>
                </div>
              </div>
            </section>
            </div>
          </details>
        </div>
      )}

      {block.specialWidget === 'shuttle-rates' && (
        <div className="space-y-6">
          {/* Table 2: Landmark rates */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-bold text-ink">周邊地標距離金額參考</h3>
              <span className="text-xs font-medium text-ink-muted sm:hidden">左右滑動看更多 →</span>
            </div>
            <ScrollFadeX>
              <table className="w-full min-w-[600px] table-fixed text-left text-sm tabular-nums">
                <colgroup>
                  <col className="w-[25%]" />
                  <col className="w-[15%]" />
                  <col className="w-[15%]" />
                  <col className="w-[15%]" />
                  <col className="w-[15%]" />
                  <col className="w-[15%]" />
                </colgroup>

                <thead className="border-b border-line bg-brown-warm text-xs font-semibold text-white">
                  <tr>
                    <th className="px-4 py-3">地點</th>
                    <th className="px-4 py-3">距離</th>
                    <th className="px-4 py-3">機車單趟</th>
                    <th className="px-4 py-3">機車雙趟</th>
                    <th className="px-4 py-3">汽車單趟</th>
                    <th className="px-4 py-3">汽車雙趟</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {dataStore.shuttleRates
                    .filter((r) => r.tableType === 'landmark')
                    .map((row) => (
                      <tr key={row.id}>
                        <td className="px-4 py-3 font-semibold text-ink">{row.label}</td>
                        <td className="px-4 py-3 font-medium text-ink-body">
                          {row.distance ?? '—'}
                        </td>
                        <td className="px-4 py-3 font-medium text-ink-body">{row.motoOneWay}</td>
                        <td className="px-4 py-3 font-medium text-ink-body">{row.motoRoundTrip}</td>
                        <td className="px-4 py-3 font-medium text-ink-body">{row.carOneWay}</td>
                        <td className="px-4 py-3 font-medium text-ink-body">{row.carRoundTrip}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </ScrollFadeX>
          </div>

          {/* Table 1: Distance rates */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-bold text-ink">單趟距離對照金額表</h3>
              <span className="text-xs font-medium text-ink-muted sm:hidden">左右滑動看更多 →</span>
            </div>
            <ScrollFadeX>
              <table className="w-full min-w-[600px] table-fixed text-left text-sm tabular-nums">
                <colgroup>
                  <col className="w-[25%]" />
                  <col className="w-[15%]" />
                  <col className="w-[15%]" />
                  <col className="w-[15%]" />
                  <col className="w-[15%]" />
                  <col className="w-[15%]" />
                </colgroup>

                <thead className="border-b border-line bg-brown-warm text-xs font-semibold text-white">
                  <tr>
                    <th colSpan={2} className="px-4 py-3">單趟距離</th>
                    <th className="px-4 py-3">機車單趟</th>
                    <th className="px-4 py-3">機車雙趟</th>
                    <th className="px-4 py-3">汽車單趟</th>
                    <th className="px-4 py-3">汽車雙趟</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {dataStore.shuttleRates
                    .filter((r) => r.tableType === 'distance')
                    .map((row) => (
                      <tr key={row.id}>
                        <td colSpan={2} className="px-4 py-3 font-semibold text-ink">{row.label}</td>
                        <td className="px-4 py-3 font-medium text-ink-body">{row.motoOneWay}</td>
                        <td className="px-4 py-3 font-medium text-ink-body">{row.motoRoundTrip}</td>
                        <td className="px-4 py-3 font-medium text-ink-body">{row.carOneWay}</td>
                        <td className="px-4 py-3 font-medium text-ink-body">{row.carRoundTrip}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </ScrollFadeX>
          </div>
        </div>
      )}

      {block.specialWidget === 'shops' && (
        <div className="space-y-5">
          {activeShopCategory === '鳥籠小舖' && (
            <div className="space-y-2.5 rounded-2xl border border-line bg-surface-soft p-4">
              <p className="text-xs font-bold text-ink">
                請問要到哪個專區呢？（大籠 / 中籠 / 小籠專區、外出籠 / 站架）
              </p>
              <div className="flex flex-wrap gap-2">
                {CAGE_SHOP_ZONES.map((zone) => (
                  <button
                    key={zone}
                    type="button"
                    onClick={() => setCageZoneFilter(zone)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-300 ${
                      cageZoneFilter === zone
                        ? 'scale-105 bg-brown-warm text-white shadow-sm'
                        : 'bg-accent-soft text-ink-muted ring-1 ring-inset ring-line hover:bg-brown/10 hover:text-brown'
                    }`}
                  >
                    {zone}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeShopCategory === '鳥籠小舖' &&
          cageZoneFilter !== '全部' &&
          !dataStore.products.some((p) => p.category === '鳥籠小舖' && p.cageZone === cageZoneFilter) ? (
            // 該專區目前沒有刊登品項
            <div className="rounded-2xl border border-dashed border-line-strong bg-surface-soft p-8 text-center">
              <p className="text-sm font-semibold text-ink-body">{cageZoneFilter}</p>
              <p className="mt-1 text-xs text-ink-muted">
                目前無線上刊登品項，歡迎來店現場挑選或私訊粉絲專頁洽詢。
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {dataStore.products
                .filter((p) => {
                  if (p.category !== activeShopCategory) return false;
                  if (activeShopCategory !== '鳥籠小舖' || cageZoneFilter === '全部') {
                    return true;
                  }
                  return p.cageZone === cageZoneFilter;
                })
                .map((product) => {
                  const media = product.mediaId ? mediaMap.get(product.mediaId) : undefined;
                  return (
                    <article
                      key={product.id}
                      className="overflow-hidden rounded-2xl border border-line bg-white"
                    >
                      {media?.url ? (
                        <MediaCard
                          asset={media}
                          className="rounded-none border-0 border-b border-line"
                          imgClassName="max-h-80"
                        />
                      ) : (
                        product.category === '鳥籠小舖' && (
                          // 沒有照片的鳥籠保留同樣大小的格子
                          <div className="flex aspect-[4/3] items-center justify-center border-b border-line bg-surface-soft px-6 text-center text-sm font-semibold leading-6 text-ink-muted">
                            目前無圖片導覽，請至店面選購
                          </div>
                        )
                      )}
                      <div className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-bold text-ink">{product.name}</h3>
                          {product.cageZone && (
                            <span className="shrink-0 rounded-md bg-accent-soft px-2 py-0.5 text-xs font-semibold text-brown">
                              {product.cageZone}
                            </span>
                          )}
                        </div>
                        {/* 每張卡片固定順序：介紹 → 尺寸 → 金額 → 販售方式 → 數量 */}
                        {product.category !== '飼料小舖' && (
                          <p className="whitespace-pre-line text-sm leading-6 text-ink-body">介紹：{product.description}</p>
                        )}
                        <div className="space-y-2.5 text-sm text-ink-body">
                          {/* 飼料：介紹每行（適合鸚鵡、成分）和販售方式等欄位用同樣的行距 */}
                          {product.category === '飼料小舖' &&
                            product.description?.split('\n').filter(Boolean).map((line) => <p key={line}>{line}</p>)}
                          {product.dimensions && <p>尺寸：{product.dimensions}</p>}
                          {product.salesMethod && <p>販售方式：{product.salesMethod}</p>}
                          <p>數量：{product.availability}</p>
                          <p>
                            金額：
                            <span className="font-extrabold text-accent">
                              {product.priceText ?? (
                                <>
                                  NT$ {product.price.toLocaleString()}
                                  {product.priceNote?.includes('依款式') ? ' 起' : ''}
                                  {product.priceApprox ? ' 左右' : ''}
                                </>
                              )}
                            </span>
                            {product.priceNote && (
                              <span className="ml-1 text-ink-muted">（{product.priceNote}）</span>
                            )}
                          </p>
                        </div>
                      </div>
                    </article>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {block.specialWidget === 'google-reviews' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-white p-5">
            <div>
              <p className="text-xs text-ink-muted">{dataStore.googleReviews.source}</p>
              <p className="mt-1 text-2xl font-extrabold text-ink">
                Google {dataStore.googleReviews.ratingAverage.toFixed(1)}
                <span className="text-star">★</span>
                <span className="text-base font-semibold text-ink-body">
                  ・{reviewCountText(dataStore.googleReviews)}評論
                </span>
              </p>
            </div>
            <div className="flex flex-col items-start gap-2.5 sm:items-end">
              <div className="flex flex-wrap gap-2">
                <a
                  href={BIRD_LIFE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-s inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-accent-soft px-3.5 py-2 text-xs font-semibold text-accent-deep hover:border-brown"
                >
                  欣賞鳥寶生活
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <a
                  href={GOOGLE_WRITE_REVIEW_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-s inline-flex items-center gap-1.5 rounded-lg bg-brown-warm px-3.5 py-2 text-xs font-semibold text-white hover:bg-brown"
                >
                  留下您的評論
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <a
                  href={GOOGLE_READ_REVIEWS_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-s inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-white px-3.5 py-2 text-xs font-semibold text-brown hover:border-brown"
                >
                  觀看其他評論
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <p className="text-xs text-ink-muted">
                最後更新：{dataStore.googleReviews.lastUpdated}
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {dataStore.googleReviews.reviews.map((rev) => (
              <div
                key={rev.id}
                className="flex flex-col rounded-2xl border border-line bg-white p-5"
              >
                {/* 第一行：人名 → 星等 → 最右邊重點小卡 */}
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-bold text-ink">
                    {maskName(rev.author)}
                  </p>
                  <div
                    className="flex shrink-0 text-star"
                    aria-label={`${rev.rating} 顆星`}
                  >
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`h-3.5 w-3.5 ${i < rev.rating ? 'fill-current' : 'opacity-30'}`}
                      />
                    ))}
                  </div>
                  {rev.highlight && (
                    <span className="ml-auto shrink-0 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-tag-ink">
                      {rev.highlight}
                    </span>
                  )}
                </div>
                {/* 第二行：評論內容 */}
                <p className="mt-3 whitespace-pre-line border-t border-dashed border-line pt-3 text-sm leading-7 text-ink-body">
                  {rev.comment}
                </p>
              </div>
            ))}
          </div>
          <p className="text-center text-xs text-ink-muted">
            以上節錄自 Google 地圖公開評論原文，「…」表示省略部分內容；為保護隱私，評論者名稱已隱藏部分字元。
          </p>
        </div>
      )}

      {block.specialWidget === 'donations' && (
        <div className="space-y-4">
          {dataStore.donations.map((don) => {
            const proofs = (don.mediaIds ?? (don.mediaId ? [don.mediaId] : []))
              .map((id) => mediaMap.get(id))
              .filter((m): m is MediaAsset => !!m?.url);
            const proof = proofs[0];
            const proofHasText = proofs.some((m) => m.hasText);
            const multi = proofs.length > 1;
            return (
              <div
                key={don.id}
                className={`rounded-2xl border border-line bg-white p-4 sm:p-5 ${
                  proof?.url ? `grid items-center gap-5 ${multi ? '' : 'sm:grid-cols-12'}` : ''
                }`}
              >
                {proof?.url && (
                  <div
                    className={
                      multi
                        ? `grid items-start gap-3 ${proofs.length >= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}` // 多張佐證圖：電腦左右並排，手機上下排列
                        : proofHasText ? 'sm:col-span-7' : 'sm:col-span-5'
                    }
                  >
                    {proofs.map((m) => (
                      <MediaCard key={m.id} asset={m} />
                    ))}
                  </div>
                )}
                <div
                  className={`flex flex-col justify-center ${
                    proof?.url && !multi ? (proofHasText ? 'sm:col-span-5' : 'sm:col-span-7') : ''
                  }`}
                >
                  <h3 className="text-base font-bold text-ink">
                    {don.organization}
                  </h3>
                  <p className="mt-1 text-xl font-extrabold text-accent">
                    NT$ {don.amount.toLocaleString()}
                  </p>
                  <p className="mt-2 text-sm text-ink-body">{don.note}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {block.specialWidget === 'env-disabled-tour' && (
        <Suspense fallback={<p className="text-sm text-ink-muted">正在載入 3D導覽...</p>}>
          <Tour3D
            key={hash}
            start={hash}
            onOpen={onSelectPage}
            messengerUrl={dataStore.brand.messengerUrl}
          />
        </Suspense>
      )}
    </section>
    </LightboxContext>
  );
}

// 可左右捲動的表格外框：右側還有內容時顯示淡出漸層，捲到最右邊就消失
function ScrollFadeX({ children }: { children: React.ReactNode }) {
  const [atEnd, setAtEnd] = useState(false);
  const update = (el: HTMLDivElement | null) => {
    if (!el) return;
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
  };
  return (
    <div className="relative">
      <div
        ref={update}
        onScroll={(e) => update(e.currentTarget)}
        className="overflow-x-auto rounded-2xl border border-line bg-white"
      >
        {children}
      </div>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-px right-px w-12 rounded-r-2xl bg-gradient-to-l from-white to-transparent transition-opacity duration-200 ${
          atEnd ? 'opacity-0' : 'opacity-100'
        }`}
      />
    </div>
  );
}
