import { NAV_CATEGORIES } from '../data/navCategories';
import type { PageRoute } from './routes';

/** 下一頁／上一頁：同分類依序走，最後一頁的下一頁是下一個分類的第一頁；全站頭尾相接 */
export function stepRoute(route: PageRoute, delta: 1 | -1): PageRoute {
  const pages = NAV_CATEGORIES.flatMap((c) =>
    c.subItems.filter((s) => !s.disabled).map((s) => ({ categoryId: c.id, subItemId: s.id })),
  );
  const i = pages.findIndex((p) => p.categoryId === route.categoryId && p.subItemId === route.subItemId);
  return pages[(Math.max(0, i) + delta + pages.length) % pages.length];
}
