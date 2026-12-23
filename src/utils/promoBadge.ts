// 「資訊工具」標籤右側的🎁（官網預約優惠提醒）：
// 這台裝置第一次打開官網時顯示，點了跳到優惠活動介紹；之後再打開官網不再顯示（優惠在優惠活動頁隨時看得到）。
// 活動結束（WEB_PROMO_UNTIL 之後）自動不顯示。
import { WEB_PROMO_UNTIL } from '../data/promotions';

const STORAGE_KEY = 'parrotinn-promo-web2027-shown';

function todayTaipei(): string {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function shouldShowPromoBadge(): boolean {
  if (todayTaipei() > WEB_PROMO_UNTIL) return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== '1';
  } catch {
    return true;
  }
}

export function markPromoBadgeShown() {
  try {
    window.localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    /* 無痕模式等存不了，就只這次顯示 */
  }
}
