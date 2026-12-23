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
  status: 'active' | 'ended';
  body: string;
  /** 活動辦法（條列） */
  terms?: string[];
  /** 給客人截圖用的重點卡片（加強外框、顯示截圖提示） */
  screenshot?: boolean;
  link?: { url: string; label: string };
  /** 改成「私訊粉專」按鈕（沒有固定貼文連結時使用） */
  messengerCta?: string;
  images?: PromotionImage[];
}

const img = (n: number) => import.meta.env.BASE_URL + `assets/promotions/cny2027_${n}.jpg`;

// 官網預約優惠的期間（首頁右下角小卡、計算機共用）；計價規則在 utils/pricing.ts 的 WEB_PROMO_*
export const WEB_PROMO_ID = 'web-booking-2027';
export const WEB_PROMO_UNTIL = '2027-03-31';

export const PROMOTIONS: Promotion[] = [
  {
    id: WEB_PROMO_ID,
    title: '2027 官網預約優惠',
    period: '2026/12/01 – 2027/03/31',
    status: 'active',
    body: '第一次住宿鸚鵡客棧的鳥寶，預約時出示這則活動訊息的截圖，當次住宿享 9 折優惠。',
    terms: [
      '限第一次住宿的顧客，每位顧客限用一次。',
      '請截圖這則活動訊息，預約時私訊傳給我們。',
      '適用 2026/12/01 – 2027/03/31 入住，且住宿一個月（30 晚）以內的訂單。',
      '只折住宿費，客製化服務、接送等其他費用不打折。',
      '可以和條件優惠、任務優惠並用，所有優惠合計最低 75 折。',
      '春節期間（2027/2/5 – 2/9 晚）及特殊活動期間不適用。',
    ],
    screenshot: true,
    messengerCta: '私訊預約',
  },
  {
    id: 'cny-2027-early-bird',
    title: '2027 預約過年早鳥優惠',
    period: '2026/12/01 – 2027/01/04',
    status: 'active',
    body: '過年住宿早鳥預約，優惠可疊加，最高享 75 折。自備鳥籠、過年營運調整與注意事項，請一併參考下方圖片或粉專的「鸚鵡客棧 2027 年春節住宿資訊」公告。',
    link: { url: 'https://www.facebook.com/share/p/1K8skmEsNX/', label: '查看粉專公告' },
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
    title: '2026 三項條件優惠及五項任務優惠',
    period: '2026/01/01 – 2026/12/31',
    status: 'active',
    body: '全年適用的三項條件優惠及五項任務優惠。實際適用項目請依粉專公告，並在預約時與小編核對。',
    link: { url: 'https://www.facebook.com/share/p/1CXdgx4zwE/', label: '查看粉專公告' },
    images: [
      {
        url: import.meta.env.BASE_URL + 'assets/promotions/promo2026_conditions_missions.jpg',
        label: '條件與任務',
        alt: '2026 優惠：連續住宿滿 7 天 95 折、滿 14 天 9 折、滿 28 天 85 折；同籠每偶數隻半價；非同籠每住滿三隻 95 折；完成 Google 五星好評、FB 分享指定貼文、FB 或 IG 公開貼文打卡、成功推薦好友入住等任務再打 95 折',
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
