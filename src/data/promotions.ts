import type { PageRoute } from '../utils/routes';

/** 資訊工具 → 優惠活動介紹：每一項活動一張卡片；有圖片的活動用左右滑動的圖片輪播（同每日行程表的設計） */
export interface PromotionImage {
  url: string;
  /** 上方快速切換按鈕的短標題 */
  label: string;
  alt: string;
  width?: number;
  height?: number;
}

export interface Promotion {
  id: string;
  title: string;
  period: string;
  /** 活動開始、結束日（YYYY-MM-DD，台灣時間，含當天）。有填就依今天日期自動判斷尚未開始／進行中／已結束 */
  start?: string;
  end?: string;
  /** 沒有填 start/end 的活動（例如不定期活動）才用這個手動狀態 */
  status: 'upcoming' | 'active' | 'ended';
  /** 進行中時的標籤文字（預設「進行中」） */
  activeLabel?: string;
  body: string;
  /** 過了 date（台灣時間，含當天仍算有效）之後：內文換成 body，下面用括號寫已經結束的內容 */
  after?: { date: string; body: string; note: string };
  /** 活動辦法（條列） */
  terms?: string[];
  /** 要客人截圖的活動：細框框住整個活動，底部顯示「截圖這張卡片，預約時傳給我們」 */
  screenshot?: boolean;
  /** 截圖卡片右上角的折數，例如 9 → 住宿 9 折 */
  discount?: number;
  link?: { url: string; label: string };
  /** 連到站內頁面的按鈕 */
  page?: { route: PageRoute; label: string };
  /** 改成「私訊粉專」按鈕（沒有固定貼文連結時使用） */
  messengerCta?: string;
  /** 有這張圖時，截圖卡片最下面的橫條可以按：先複製圖片再打開對話；圖片用 scripts/capture-promo-card.ts 產生，活動內容有改要重拍 */
  cardImage?: string;
  images?: PromotionImage[];
}

const img = (n: number) => import.meta.env.BASE_URL + `assets/promotions/cny2027_${n}.jpg`;

// 官網預約優惠的期間（首頁右下角小卡、計算機共用）；計價規則在 utils/pricing.ts 的 WEB_PROMO_*
export const WEB_PROMO_ID = 'web-booking-2027';
export const WEB_PROMO_UNTIL = '2027-03-31';

export const PROMOTIONS: Promotion[] = [
  {
    id: WEB_PROMO_ID,
    title: '🎁 官網新客見面禮',
    activeLabel: '限時優惠',
    period: '2026/12/01 – 2027/03/31',
    start: '2026-12-01',
    end: WEB_PROMO_UNTIL,
    status: 'active',
    body: '第一次住宿的顧客，預約時私訊出示這則活動訊息的截圖，當次住宿享 9 折優惠。',
    terms: [
      '每位顧客限用一次。',
      '適用 2026/12/01 – 2027/03/31 入住，且住宿一個月（31 晚）以內的訂單。',
      '春節期間（2027/2/5 – 2/9）及特殊活動期間不適用。',
      '只折住宿費，客製化服務、接送等其他費用不打折。',
      '可以和條件優惠、任務優惠並用，所有優惠合計最低 75 折。',
    ],
    screenshot: true,
    discount: 9,
    messengerCta: '按這裡直接傳送到私訊上',
    cardImage: import.meta.env.BASE_URL + 'assets/promotions/web_booking_card.png',
  },
  {
    id: 'cny-2027-early-bird',
    title: '2027 過年優惠',
    period: '2026/12/01 – 2027/02/10',
    start: '2026-12-01',
    end: '2027-02-10',
    status: 'active',
    body: '過年住宿早鳥預約，優惠可疊加，最高享 75 折。自備鳥籠、過年營運調整與注意事項，請一併參考下方圖片與「過年住宿公告」。',
    after: {
      date: '2027-01-04',
      body: '過年住宿優惠可疊加，最高享 75 折。自備鳥籠、過年營運調整與注意事項，請一併參考下方圖片與「過年住宿公告」。',
      note: '（早鳥優惠已於 2027/01/04 結束，原內容：01/04 前預訂並付清享 95 折，限 02/04 前入住、02/10 後離宿，過年適用。）',
    },
    page: { route: { categoryId: 'custom', subItemId: 'cny-adjustment' }, label: '過年住宿公告' },
    images: [
      { url: img(1), label: '過年住宿攻略', alt: '鸚鵡客棧 2027 過年住宿攻略：最高享 75 折優惠，早鳥預約、天數優惠、同籠第二隻半價、多鳥優惠、任務優惠' },
      { url: img(2), label: '優惠活動內容', alt: '優惠活動報給你知：早鳥預約、天數優惠、同籠第二隻半價、多鳥優惠、任務優惠的適用條件與折扣' },
      { url: img(3), label: '優惠注意事項', alt: '優惠活動注意事項：疊加計算方式、最低 75 折、採預約報名等 8 點說明' },
      { url: img(4), label: '過年營運調整', alt: '2027 過年營運調整與服務說明：訂金、除夕至初四不接待、每隻每天加收 50 元等' },
      { url: img(5), label: '自備鳥籠說明', alt: '2027 過年自備鳥籠說明：不減免費用、請提供照片與尺寸、接送日期不受限制' },
    ],
  },
  {
    id: 'promo-2026-conditions-missions',
    title: '三項條件優惠及五項任務優惠',
    period: '2027/01/01 – 2027/12/31',
    start: '2027-01-01',
    end: '2027-12-31',
    status: 'active',
    body: '全年適用的三項條件優惠及五項任務優惠。實際適用項目請依粉專公告，並在預約時與小編核對。',
    link: { url: 'https://www.facebook.com/share/p/1CXdgx4zwE/', label: '查看粉專公告' },
    images: [
      {
        url: import.meta.env.BASE_URL + 'assets/promotions/promo_conditions_missions.jpg',
        label: '條件與任務',
        alt: '不限期優惠：連續住宿滿 7 天 95 折、滿 14 天 9 折、滿 28 天 85 折；同籠每偶數隻半價；非同籠每住滿三隻 95 折；完成 Google 地圖好評、FB 分享指定貼文、FB 或 IG 公開貼文打卡、成功推薦好友入住等任務再打 95 折',
        width: 1440,
        height: 1017,
      },
    ],
  },
  {
    id: 'off-season-free-trial',
    title: '淡季當日免費體驗',
    period: '不定期推出',
    status: 'ended',
    body: '曾在淡季推出當日 10:00–22:00 免費住宿體驗，目前不在活動期間。想了解更多相關資訊，可以先私訊粉專詢問。',
    messengerCta: '私訊粉專詢問',
  },
];

/** 今天（台灣時間）的 YYYY-MM-DD */
function todayTaipei(): string {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 有設定 after 的活動，過了那天就回傳 after，還沒過回傳 undefined */
export function promoAfter(p: Promotion, today = todayTaipei()) {
  return p.after && today > p.after.date ? p.after : undefined;
}

/** 依活動的開始／結束日自動判斷狀態；沒填日期的活動用手動的 status */
export function promoStatus(p: Promotion, today = todayTaipei()): Promotion['status'] {
  if (p.start && today < p.start) return 'upcoming';
  if (p.end && today > p.end) return 'ended';
  if (p.start || p.end) return 'active';
  return p.status;
}
