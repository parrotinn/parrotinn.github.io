// 🎁 官網預約優惠提醒：活動期間常駐顯示在選單的「資訊工具」「優惠活動介紹」旁，
// 活動結束（WEB_PROMO_UNTIL 之後）自動不顯示。
import { WEB_PROMO_UNTIL } from '../data/promotions';

export function isWebPromoActive(): boolean {
  const todayTaipei = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  return todayTaipei <= WEB_PROMO_UNTIL;
}
