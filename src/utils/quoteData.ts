/**
 * 住宿報價用的靜態資料（依店家報價 Skill：鸚鵡計算機/SKILL.md、服務與規定.md）。
 * 價目表、任務、客製化服務都以 Skill 為準，更新時請同步修改這裡。
 */

export type SpeciesPrice = 300 | 350 | 450 | 550;

export interface SpeciesOption {
  id: string;
  /** 報價單上寫的鳥種名稱 */
  name: string;
  price: SpeciesPrice;
  /** 俗名或辨識特徵（只顯示在選單） */
  hint?: string;
}

export interface SpeciesGroup {
  price: SpeciesPrice;
  label: string;
  species: SpeciesOption[];
}

const sp = (id: string, name: string, price: SpeciesPrice, hint?: string): SpeciesOption => ({
  id,
  name,
  price,
  hint,
});

export const SPECIES_GROUPS: SpeciesGroup[] = [
  {
    price: 300,
    label: '每晚 300 元',
    species: [
      sp('pacific', '太平洋', 300),
      sp('budgie', '虎皮', 300),
      sp('lovebird', '牡丹', 300, '桃面愛情，明顯白色眼圈'),
      sp('peach-faced', '小鸚', 300, '桃面愛情，只有白色眼皮'),
      sp('neophema', '草科', 300, '桔梗、光輝、秋草'),
      sp('lineolated', '橫斑', 300, '鸚哥'),
      sp('bulbul', '白頭翁', 300),
      sp('java-sparrow', '文鳥', 300),
      sp('zebra-finch', '斑胸草雀', 300, '珍珠鳥、錦花鳥'),
      sp('black-bulbul', '紅嘴黑鵯', 300),
      sp('gray-treepie', '樹雀', 300),
      sp('magpie-robin', '鵲鴝', 300),
      sp('white-eye', '綠繡眼', 300),
      sp('quail', '鵪鶉', 300),
    ],
  },
  {
    price: 350,
    label: '每晚 350 元',
    species: [
      sp('quaker', '和尚', 350),
      sp('cockatiel', '玄鳳', 350),
      sp('ringneck', '月輪', 350),
      sp('green-cheek', '小太陽', 350, '錐尾'),
      sp('sun-conure', '金太陽', 350),
      sp('senegal', '塞內加爾', 350),
      sp('caique', '凱克', 350),
      sp('lory', '吸蜜', 350),
      sp('jardine', '賈丁氏', 350),
      sp('hahns-macaw', '紅肩金剛', 350),
      sp('blue-headed-macaw', '藍頭金剛', 350),
      sp('pionus', 'P屬', 350, '鱗頭、白額、藍頭、達士奇、青銅翅'),
      sp('myna', '八哥', 350),
      sp('pigeon', '鴿子', 350),
    ],
  },
  {
    price: 450,
    label: '每晚 450 元',
    species: [
      sp('eclectus', '折衷', 450),
      sp('african-grey', '灰鸚鵡', 450),
      sp('amazon', '亞馬遜', 450),
      sp('severe-macaw', '栗額金剛', 450),
      sp('goffin', '戈芬氏', 450, '鳳頭・小白，紅色眼窩'),
      sp('ducorps', '杜可波氏', 450, '鳳頭・杜波，白色圓冠'),
      sp('galah', '粉紅鳳頭', 450, '粉巴、玫瑰葵花，粉色羽毛'),
      sp('lesser-sulphur', '葵花鳳頭', 450, '大巴丹，小隻、黃色尖冠'),
      sp('chicken', '雞', 450, '中大型鳥籠'),
    ],
  },
  {
    price: 550,
    label: '每晚 550 元',
    species: [
      sp('macaw', '金剛', 550, '上方未列的金剛'),
      sp('umbrella', '白鳳頭', 550, '雨傘巴丹、大白，大隻、白色圓冠'),
      sp('blue-eyed', '藍眼鳳頭', 550, '藍眼巴丹，大隻、藍色眼袋'),
      sp('moluccan', '鮭色鳳頭', 550, '摩鹿加、紅葵，大隻、白紅色羽毛'),
      sp('duck', '鴨子', 550, '客製化房間'),
    ],
  },
];

export const SPECIES_BY_ID: Record<string, SpeciesOption> = Object.fromEntries(
  SPECIES_GROUPS.flatMap((g) => g.species).map((s) => [s.id, s]),
);

export interface TaskOption {
  id: string;
  label: string;
  /** 報價單「活動優惠」寫法 */
  quoteLabel: string;
}

export const QUOTE_TASKS: TaskOption[] = [
  { id: 'google-review', label: 'Google 地圖好評', quoteLabel: 'Google地圖好評95折' },
  { id: 'fb-share', label: 'Facebook 公開分享指定貼文', quoteLabel: '臉書分享貼文95折' },
  { id: 'fb-checkin', label: 'Facebook 公開貼文並打卡', quoteLabel: '臉書打卡95折' },
  { id: 'ig-checkin', label: 'Instagram 公開貼文並打卡', quoteLabel: 'IG打卡95折' },
  { id: 'referral', label: '成功推薦好友入住', quoteLabel: '推薦好友入住95折' },
];

export type ServiceFrequency = 'daily' | 'times' | 'either';

export interface ServiceOption {
  id: string;
  /** 報價單上的服務名稱 */
  name: string;
  unitPrice: number;
  /** 數量單位：台、籠、隻 */
  countUnit: string;
  priceLabel: string;
  frequency: ServiceFrequency;
  note?: string;
}

/** 服務與規定.md 第 1–6 項（指甲修剪金額不固定，另外處理），以及官網的收費放風 */
export const QUOTE_SERVICES: ServiceOption[] = [
  {
    id: 'incubator-temp',
    name: '保溫箱調節溫度',
    unitPrice: 100,
    countUnit: '台',
    priceLabel: '100 元／每台每天',
    frequency: 'either',
    note: '燈光照明免費',
  },
  {
    id: 'diaper-pad',
    name: '鋪設尿布墊',
    unitPrice: 100,
    countUnit: '籠',
    priceLabel: '100 元／每籠每次',
    frequency: 'either',
  },
  {
    id: 'single-supplement',
    name: '單一營養品點心放置',
    unitPrice: 100,
    countUnit: '籠',
    priceLabel: '100 元／每籠每次',
    frequency: 'either',
    note: '需自備備品',
  },
  {
    id: 'multi-supplement',
    name: '多種營養品點心放置',
    unitPrice: 150,
    countUnit: '籠',
    priceLabel: '150 元／每籠每次',
    frequency: 'either',
    note: '兩種以上，需自備備品',
  },
  {
    id: 'single-medicine',
    name: '單一藥品餵食',
    unitPrice: 100,
    countUnit: '隻',
    priceLabel: '100 元／每隻每次',
    frequency: 'either',
    note: '含餵奶，需自備備品',
  },
  {
    id: 'multi-medicine',
    name: '多種藥品餵食',
    unitPrice: 150,
    countUnit: '隻',
    priceLabel: '150 元／每隻每次',
    frequency: 'either',
    note: '兩種以上（含餵奶），需自備備品',
  },
  {
    id: 'paid-flight',
    name: '收費放風',
    unitPrice: 150,
    countUnit: '隻',
    priceLabel: '150 元／每隻每次',
    frequency: 'times',
    note: '15 分鐘，附縮時影片',
  },
];

export const CAGE_CODES = ['A', 'B', 'C', 'D', 'E'] as const;
