import type { NavCategory } from '../types/inn';

/**
 * PRD V3.0 Two-Level Navigation Architecture
 * Strictly 8 first-level categories. Each sub-category opens an independent content page.
 */
export const NAV_CATEGORIES: NavCategory[] = [
  {
    id: 'store-info',
    label: '店家資訊',
    objectId: 'obj-01-sign',
    description: '認識鸚鵡客棧的營業登記、交通位置、停車資訊、經營理念與品牌故事。',
    subItems: [
      { id: 'business-info', label: '店家資訊' },
      { id: 'parking', label: '停車資訊' },
      { id: 'philosophy', label: '經營理念' },
      { id: 'brand-story', label: '品牌故事' },
    ],
  },
  {
    id: 'boarding',
    label: '住宿服務',
    objectId: 'obj-02-cage',
    description: '重要公告、完整住宿流程、住宿服務與日程價格、住宿須知及優惠計算。',
    subItems: [
      { id: 'boarding-flow', label: '住宿流程' },
      { id: 'boarding-service', label: '住宿服務' },
      { id: 'boarding-notes', label: '住宿須知' },
      { id: 'boarding-calculator', label: '住宿優惠計算' },
    ],
  },
  {
    id: 'custom',
    label: '客製化服務',
    objectId: 'obj-03-balcony',
    description: '陽台放風（試營運不收費）、超時接待、免費客製化、加價客製化與春節調整。',
    subItems: [
      { id: 'free-flight', label: '放風服務（試營運不收費）' },
      { id: 'overtime-reception', label: '超時接待' },
      { id: 'custom-general', label: '免費客製化服務' },
      { id: 'custom-paid', label: '加價客製化服務' },
      { id: 'cny-adjustment', label: '過年住宿調整及說明' },
    ],
  },
  {
    id: 'team',
    label: '照顧團隊',
    objectId: 'obj-04-staff',
    description: '用心守護每一隻入住鳥寶的專業照顧團隊。',
    subItems: [{ id: 'team-members', label: '團隊成員' }],
  },
  {
    id: 'transport',
    label: '交通接送',
    objectId: 'obj-05-car',
    description: '專車接送服務與距離收費說明。',
    subItems: [{ id: 'shuttle', label: '專車接送' }],
  },
  {
    id: 'shop',
    label: '商品專區',
    objectId: 'obj-06-cart',
    description: '精選鳥籠、玩具、安撫睡袋、不鏽鋼杯與綜合飼料小舖。',
    subItems: [
      { id: 'shop-cages', label: '鳥籠小舖' },
      { id: 'shop-toys', label: '玩具小舖' },
      { id: 'shop-beds', label: '睡袋小舖' },
      { id: 'shop-bowls', label: '鋼杯小舖' },
      { id: 'shop-food', label: '飼料小舖' },
    ],
  },
  {
    id: 'tools',
    label: '資訊工具',
    objectId: 'obj-07-computer',
    description: 'Google 評價快照、優惠活動介紹、公益捐款紀錄與常見問答。',
    subItems: [
      { id: 'google-reviews', label: 'Google 地圖評價' },
      { id: 'promotions', label: '優惠活動介紹' },
      { id: 'donation-records', label: '善心捐款紀錄' },
      {
        id: 'boarding-faq',
        label: '常見問題',
        children: [
          { id: 'first-time', label: '第一次住宿問題？' },
          { id: 'common-boarding', label: '住宿常見問題？' },
          { id: 'services-flow', label: '服務及流程說明' },
          { id: 'cage-sizes-faq', label: '鳥籠尺寸說明' },
          { id: 'feed-guide', label: '提供的飼料說明' },
          { id: 'care-reminders', label: '照顧鸚鵡的其他問題？' },
        ],
      },
    ],
  },
  {
    id: 'environment',
    label: '環境設備',
    objectId: 'obj-08-ac',
    description: '園區一樓與三樓住宿空間導覽，以及三樓的 3D 實景導覽。',
    subItems: [
      { id: 'park-tour', label: '園區導覽' },
      { id: 'env-3d-tour', label: '3D導覽' },
    ],
  },
];
