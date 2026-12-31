// 內頁網址：每個內頁有自己的網址，可以分享、收藏、重新整理不會跑回首頁。
// 網址格式：/分類/子頁/（常見問題再多一層：/tools/boarding-faq/first-time/）
// 這個檔案不能用 import.meta.env，因為打包後產生各頁 HTML 的腳本（scripts/postbuild.ts）也會用到。
import { NAV_CATEGORIES } from '../data/navCategories';
import { groupOf } from '../site/siteMenu.ts';
import type { FaqCategoryId, NavCategoryId } from '../types/inn';

declare const __PRE__: string;
/** 網址前綴：正式網站是空的；區域網預覽時由 vite.config.ts（環境變數 SITE_PRE）帶入 */
const PRE = typeof __PRE__ === 'string' ? __PRE__ : '';

export const SITE_URL = 'https://parrotinn.github.io';
export const SITE_NAME = '鸚鵡客棧 Parrot Inn';

export interface PageRoute {
  categoryId: NavCategoryId;
  subItemId: string;
  faqCategoryId?: FaqCategoryId | null;
}

export function routeToPath(route: PageRoute | null): string {
  if (!route) return PRE + '/';
  const parts = [route.categoryId, route.subItemId];
  if (route.faqCategoryId) parts.push(route.faqCategoryId);
  return PRE + '/' + parts.join('/') + '/';
}

/** 網址轉回內頁；對不到任何內頁（含首頁 /）就回傳 null */
export function pathToRoute(pathname: string): PageRoute | null {
  const parts = decodeURIComponent(pathname).slice(PRE.length).split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const cat = NAV_CATEGORIES.find((c) => c.id === parts[0]);
  const sub = cat?.subItems.find((s) => s.id === parts[1] && !s.disabled);
  if (!cat || !sub) return null;
  const faq = parts[2] ? sub.children?.find((c) => c.id === parts[2]) : undefined;
  return { categoryId: cat.id, subItemId: sub.id, faqCategoryId: faq?.id ?? null };
}

/** 內頁名稱（瀏覽器分頁標題、Google 搜尋結果標題用） */
export function routeTitle(route: PageRoute | null): string {
  const home = `${SITE_NAME}｜桃園蘆竹鸚鵡住宿・互動式 3D 空間導覽`;
  if (!route) return home;
  const cat = NAV_CATEGORIES.find((c) => c.id === route.categoryId);
  const sub = cat?.subItems.find((s) => s.id === route.subItemId);
  if (!cat || !sub) return home;
  // 分類和頁名都是「住宿服務」，直接組合會重複
  if (sub.id === 'boarding-service') return `服務與價格｜${SITE_NAME}`;
  const faq = route.faqCategoryId
    ? sub.children?.find((c) => c.id === route.faqCategoryId)
    : undefined;
  const name = faq ? `${faq.label.replace(/？$/, '')}｜${sub.label}` : sub.label;
  return `${name}｜${groupOf(routeToPath(route).slice(PRE.length)).label}｜${SITE_NAME}`;
}

/** 選單的分類（siteMenu.ts）；和網址裡的分類不一定相同 */
export const menuGroupOf = (route: PageRoute) => groupOf(routeToPath(route).slice(PRE.length));

/** 所有內頁（產生各頁 HTML 與 sitemap 用） */
export function allRoutes(): PageRoute[] {
  const out: PageRoute[] = [];
  for (const cat of NAV_CATEGORIES) {
    for (const sub of cat.subItems) {
      if (sub.disabled) continue;
      out.push({ categoryId: cat.id, subItemId: sub.id });
      for (const faq of sub.children ?? []) {
        out.push({ categoryId: cat.id, subItemId: sub.id, faqCategoryId: faq.id });
      }
    }
  }
  return out;
}

export function routeDescription(route: PageRoute): string {
  const cat = NAV_CATEGORIES.find((c) => c.id === route.categoryId);
  return cat ? `鸚鵡客棧 Parrot Inn（桃園蘆竹）— ${cat.description}` : '';
}
