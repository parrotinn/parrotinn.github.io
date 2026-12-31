// 全站選單（首頁和每個內頁共用）。只決定「放在哪一類、怎麼排」，網址仍然是 navCategories.ts 的舊網址，一個都沒改。
// alias：同一頁在另一類再放一個入口（只出現在選單，不算那一類的分頁）；hash：直接停在那一頁的某一段
export interface MenuItem { label: string; to: string; hash?: string; alias?: boolean; gift?: boolean }
export interface MenuGroup { id: string; label: string; items: MenuItem[] }

export const TOUR = 'environment/env-3d-tour/';
export const SITE_MENU: MenuGroup[] = [
  { id: 'tour', label: '3D 線上參觀', items: [
    { label: '3D 線上參觀', to: TOUR },
    { label: '陽台導覽', to: TOUR, hash: 'balcony' },
    { label: '實景導覽', to: TOUR, hash: 'photo' },
    { label: '鳥籠導覽', to: TOUR, hash: 'cage' },
    { label: '模型導覽', to: TOUR, hash: 'model' },
  ] },
  { id: 'stay', label: '住宿服務', items: [
    { label: '住宿服務', to: 'boarding/boarding-service/' },
    { label: '每日照顧', to: 'boarding/boarding-service/', hash: 'daily' },
    { label: '住宿價格', to: 'boarding/boarding-service/', hash: 'price' },
    { label: '住宿優惠計算', to: 'boarding/boarding-calculator/' },
    { label: '優惠活動介紹', to: 'tools/promotions/', gift: true },
    { label: '住宿流程', to: 'boarding/boarding-flow/' },
    { label: '鳥籠尺寸說明', to: 'tools/boarding-faq/cage-sizes-faq/' },
    { label: '住宿須知', to: 'boarding/boarding-notes/' },
    { label: '常見問題', to: 'tools/boarding-faq/' },
  ] },
  { id: 'care', label: '客製照顧', items: [
    { label: '免費客製化服務', to: 'custom/custom-general/' },
    { label: '加價客製化服務', to: 'custom/custom-paid/' },
    { label: '放風服務', to: 'custom/free-flight/' },
    { label: '超時接待', to: 'custom/overtime-reception/' },
    { label: '過年住宿調整', to: 'custom/cny-adjustment/' },
  ] },
  { id: 'about', label: '認識客棧', items: [
    { label: '品牌故事', to: 'store-info/brand-story/' },
    { label: '經營理念', to: 'store-info/philosophy/' },
    { label: '照顧團隊', to: 'team/team-members/' },
    { label: '環境與設備', to: 'environment/park-tour/' },
    { label: 'Google 評價', to: 'tools/google-reviews/' },
    { label: '善心捐款紀錄', to: 'tools/donation-records/' },
    { label: '店家資訊', to: 'store-info/business-info/', alias: true },
  ] },
  { id: 'way', label: '交通資訊', items: [
    { label: '地址與聯絡方式', to: 'store-info/business-info/' },
    { label: '停車資訊', to: 'store-info/parking/' },
    { label: '專車接送', to: 'transport/shuttle/' },
  ] },
  { id: 'shop', label: '商品專區', items: [
    { label: '鳥籠', to: 'shop/shop-cages/' },
    { label: '玩具', to: 'shop/shop-toys/' },
    { label: '睡袋', to: 'shop/shop-beds/' },
    { label: '鋼杯', to: 'shop/shop-bowls/' },
    { label: '飼料', to: 'shop/shop-food/' },
  ] },
];

/** 每一類裡真正的分頁（不含同頁錨點和重複入口） */
export const pagesOf = (g: MenuGroup) => g.items.filter((i) => !i.hash && !i.alias);

/** 網址屬於哪一類；常見問題的其他小分類都算「住宿服務」 */
export function groupOf(path: string): MenuGroup {
  const p = path.replace(/^\//, '');
  const hit = (f: (to: string) => boolean) => SITE_MENU.find((g) => pagesOf(g).some((i) => f(i.to)));
  return hit((to) => to === p) ?? hit((to) => p.startsWith(to)) ?? SITE_MENU[1];
}
