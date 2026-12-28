export type AssetSourceType = 'REAL' | 'AI' | '3D' | 'VIDEO' | 'PLACEHOLDER';

export type AssetStatus = '已上傳' | '尚缺素材';

export type InteractiveObjectId =
  | 'obj-01-sign'
  | 'obj-02-cage'
  | 'obj-03-balcony'
  | 'obj-04-staff'
  | 'obj-05-car'
  | 'obj-06-cart'
  | 'obj-07-computer'
  | 'obj-08-ac';

export type NavCategoryId =
  | 'store-info'
  | 'boarding'
  | 'custom'
  | 'team'
  | 'transport'
  | 'shop'
  | 'tools'
  | 'environment';

export type FaqCategoryId =
  | 'first-time'
  | 'common-boarding'
  | 'services-flow'
  | 'cage-sizes-faq'
  | 'feed-guide'
  | 'care-reminders';

export interface NavSubItem {
  id: string;
  label: string;
  disabled?: boolean;
  disabledNote?: string;
  children?: { id: FaqCategoryId; label: string }[];
}

export interface NavCategory {
  id: NavCategoryId;
  label: string;
  objectId: InteractiveObjectId;
  description: string;
  subItems: NavSubItem[];
}

export interface MediaAsset {
  id: string;
  title: string;
  category: string;
  url: string | null; // null shows clean placeholder: 在後台可以直接更新成實際的照片
  alt: string;
  caption?: string;
  hasText?: boolean; // 圖片上有文字：顯示時放大，方便閱讀
}

export interface ContentBlock {
  id: string;
  categoryId: NavCategoryId;
  subItemId: string;
  title: string;
  subtitle?: string;
  paragraphs: string[];
  highlights?: { label: string; value: string }[];
  /** 以卡片呈現的重點項目 */
  cards?: { title: string; body?: string }[];
  /** 紅字注意事項卡片 */
  warning?: string;
  /** 圖片＋文字的介紹卡片 */
  featureCard?: { mediaId: string; text: string };
  mediaIds?: string[];
  /** 顯示在圖片下方的文字（支援 **粗體**） */
  afterMediaText?: string;
  /** 顯示在圖片下方、每段一組左右滑動卡片的介紹（例如園區導覽的設備介紹） */
  afterMediaSections?: EquipmentSection[];
  callout?: {
    tone: 'info' | 'warm' | 'warning';
    title: string;
    items: string[];
  };
  specialWidget?:
    | 'boarding-service-unified'
    | 'daily-schedule'
    | 'pricing-tiers'
    | 'cage-equipment'
    | 'calculator'
    | 'boarding-notices'
    | 'faq'
    | 'custom-services'
    | 'overtime-reception'
    | 'flight-compare'
    | 'shuttle-rates'
    | 'shops'
    | 'google-reviews'
    | 'donations'
    | 'promotions'
    | 'env-disabled-tour'
    | 'business-contact'
    | 'boarding-flow';
}

export interface BirdPriceTier {
  id: 'tier-300' | 'tier-350' | 'tier-450' | 'tier-550';
  label: string; // Customer-facing tier label ONLY (no internal species mapping publicly)
  nightlyRate: number;
  description: string;
  internalSpeciesMapping: string[]; // Visible & editable strictly in Admin Console
}

export interface CageEquipmentSpec {
  id: string;
  code: string;
  name: string;
  dimensions: string;
  material: string;
  recommendedNote: string;
  includedItems: string[];
  mediaId?: string;
}

export interface DailyScheduleSlot {
  id: string;
  time: string;
  title: string;
  description: string;
  illustrationKey:
    | 'wake'
    | 'breakfast'
    | 'clean'
    | 'freeflight'
    | 'dinner'
    | 'check'
    | 'sleep';
  mediaId?: string;
}

export interface TaskDiscountOption {
  id: string;
  label: string;
  description: string;
  percentOff: number; // e.g. 5 = 5% off
  active: boolean;
}

export type ServiceBillingUnit = 'per_unit_day' | 'per_cage_time' | 'per_bird_time';

export interface CustomServiceOption {
  id: string;
  name: string;
  category: '一般客製化' | '放風服務' | '加價客製化';
  price: number;
  unit: ServiceBillingUnit;
  unitLabel: string; // e.g. 每台每日 / 每籠每次 / 每隻每次
  description: string;
  active: boolean;
}

export interface ShuttleRateRow {
  id: string;
  tableType: 'distance' | 'landmark';
  label: string;
  distance?: string;
  motoOneWay: string;
  motoRoundTrip: string;
  carOneWay: string;
  carRoundTrip: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  date: string;
  content: string;
  active: boolean;
}

export type ProductCategory =
  | '玩具小舖'
  | '睡袋小舖'
  | '鋼杯小舖'
  | '飼料小舖'
  | '鳥籠小舖';

export interface ProductItem {
  id: string;
  name: string;
  category: ProductCategory;
  cageZone?: '大籠專區' | '中籠專區' | '中小籠專區' | '小籠專區';
  dimensions?: string;
  price: number;
  /** 金額後面加「左右」 */
  priceApprox?: boolean;
  /** 以文字取代金額，例如「依需求報價」 */
  priceText?: string;
  /** 金額補充，例如「100–600 元不等」「每斤（600 克）」 */
  priceNote?: string;
  description: string;
  /** 販售方式 */
  salesMethod?: string;
  availability: string;
  mediaId?: string;
}

export interface DonationRecord {
  id: string;
  date: string;
  organization: string;
  amount: number;
  note: string;
  mediaId?: string;
  /** 同一筆捐款有多張佐證圖時使用（依序上下排列） */
  mediaIds?: string[];
}

export interface GoogleReviewItem {
  id: string;
  author: string;
  rating: number;
  date: string;
  /** 重點小卡，例如「特殊照護」 */
  highlight?: string;
  comment: string;
}

export interface GoogleReviewsSnapshot {
  source: string;
  ratingAverage: number;
  totalReviews: number;
  lastUpdated: string;
  syncStatus: 'last_known_good' | 'synced';
  note: string;
  reviews: GoogleReviewItem[];
}

export interface FaqItem {
  id: string;
  categoryId: FaqCategoryId;
  subTopic?: string;
  question: string;
  answer: string;
  mediaIds?: string[];
}

export interface BrandInfo {
  name: string;
  englishName: string;
  sinceYear: number;
  address: string;
  /** 地址的 Google 地圖導航連結 */
  addressMapUrl?: string;
  parkingName: string;
  /** 停車場的 Google 地圖導航連結 */
  parkingMapUrl?: string;
  parkingNote: string;
  businessHours: string;
  phones: string[];
  facebookUrl: string;
  /** 私訊預約：FB Messenger 聊天室連結 */
  messengerUrl: string;
  instagramUrl: string;
  lineId: string;
  registrationNumber: string;
  registrationName: string;
  receptionInfo: string[];
}

export interface CnyConfig {
  year: number;
  peakSurchargeStart: string; // YYYY-MM-DD inclusive night (2027-02-05)
  peakSurchargeEnd: string; // YYYY-MM-DD inclusive night (2027-02-09)
  peakSurchargePerBirdNight: number; // +50
  eligibleCheckInStart: string; // 2027-02-04
  eligibleCheckOutEnd: string; // 2027-02-10
  earlyBirdDeadline: string; // 2027-01-04
  earlyBirdPercentOff: number; // 5%
}

export interface BoardingNoticeItem {
  id: string;
  index?: number;
  text: string;
  isHeader?: boolean;
}

export interface InteractiveObjectConfig {
  id: InteractiveObjectId;
  order: number;
  code: string;
  name: string;
  subtitle: string;
  shortLabel: string;
  defaultCategoryId: NavCategoryId;
  defaultSubItemId?: string;
  scenePosition: [number, number, number];
  cameraPosition: [number, number, number];
  cameraTarget: [number, number, number];
  followTarget?: 'car' | 'staff';
}

export interface PromotionConfig {
  generalLengthTiers: { minNights: number; percentOff: number; label: string }[];
  cnyLengthTiers: { minNights: number; percentOff: number; label: string }[];
  separateCageGroupSize: number; // 3
  separateCagePercentOff: number; // 5
  maxDiscountPercentCap: number; // 25 (i.e. 75折 floor)
}

export interface InnDataStore {
  brand: BrandInfo;
  cnyConfig: CnyConfig;
  promotionConfig: PromotionConfig;
  priceTiers: BirdPriceTier[];
  cageEquipment: CageEquipmentSpec[];
  dailySchedule: DailyScheduleSlot[];
  taskDiscounts: TaskDiscountOption[];
  customServices: CustomServiceOption[];
  shuttleRates: ShuttleRateRow[];
  announcements: AnnouncementItem[];
  products: ProductItem[];
  donations: DonationRecord[];
  googleReviews: GoogleReviewsSnapshot;
  faqs: FaqItem[];
  media: MediaAsset[];
  contentBlocks: ContentBlock[];
  boardingNotices: BoardingNoticeItem[];
}

export interface EquipmentSection {
  heading: string;
  items: {
    id: string;
    /** 卡片短標題 */
    label: string;
    icon:
      | 'parking'
      | 'shuttle'
      | 'schedule'
      | 'window'
      | 'palette'
      | 'sun'
      | 'smart'
      | 'fan'
      | 'toys'
      | 'bird'
      | 'water'
      | 'clean';
    /** 卡片底色 RGB */
    tint: string;
    /** 說明文字（支援 **粗體**） */
    text: string;
  }[];
}
