// 記住這台裝置的選擇；瀏覽器不給存時當作沒選過，網站照常運作
const PROMO_KEY = 'parrot-promo-muted';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
const read = (store: () => Storage, key: string) => {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
};
const write = (store: () => Storage, key: string, value: string) => {
  try {
    store().setItem(key, value);
  } catch {
    // 不能存就算了
  }
};

/** 優惠彈窗：勾了「今日不再提示」，同一台裝置當天就不再跳；取消勾選就恢復 */
export const promoMutedToday = () => read(() => localStorage, PROMO_KEY) === today();
export const setPromoMuted = (muted: boolean) => write(() => localStorage, PROMO_KEY, muted ? today() : '');
