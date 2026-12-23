/** 店家資訊 → 交通方式卡片：title 標題、method 方式（粗體）、note 說明 */
export interface TransitItem {
  title: string;
  method: string;
  /** method 結尾接一個站內連結（例如「專車接送」頁） */
  methodLink?: { label: string; categoryId: 'transport'; subItemId: string };
  note: string;
  /** 卡片下方可展開的圖片（例如行車路線圖），mediaId 對應 initialData 的 media */
  expandMedia?: { label: string; mediaId: string };
}

export const TRANSIT_GUIDE: TransitItem[] = [
  {
    title: '開車',
    method: '國道 1 號南崁交流道下約 5 分鐘',
    note: '往南崁方向沿中正路直行，右轉南華一街後再右轉圳佳路，即可抵達鸚鵡客棧',
    expandMedia: { label: '查看行車路線', mediaId: 'map-interchange' },
  },
  {
    title: '搭台鐵＋公車',
    method: '台鐵桃園站轉 5014／5015／5022／5059 公車',
    note: '「長榮」或「頂南崁」站下車，步行約 5–8 分鐘；或桃園站前搭計程車約 15 分鐘',
  },
  {
    title: '搭公車',
    method: '可轉乘 952／1356／1841／1961／5250',
    note: '車程約 30–60 分鐘（依上車地點而定），於「長榮」站下車，步行約 5–8 分鐘',
  },
  {
    title: '搭高鐵',
    method: '高鐵桃園站轉機場捷運，到「山鼻站」',
    note: '轉 5014A 公車到「蘆竹區公所」站下車，步行約 5–8 分鐘；或搭計程車約 10 分鐘',
  },
  {
    title: '預約接送',
    method: '依照距離計費，詳情請點',
    methodLink: { label: '專車接送', categoryId: 'transport', subItemId: 'shuttle' },
    note: '請事先預約，依當天狀況安排接送服務',
  },
];

/** Google 地圖嵌入（不需要 API 金鑰）：搜尋店名＋地址，會顯示店家卡片與「在 Google 地圖中開啟」 */
export const STORE_MAP_EMBED_URL =
  'https://www.google.com/maps?q=' +
  encodeURIComponent('鸚鵡客棧 桃園市蘆竹區圳佳路8號') +
  '&hl=zh-TW&z=16&output=embed';
