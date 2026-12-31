import { SITE_MENU, pagesOf } from '../site/siteMenu';
import type { PageRoute } from './routes';
import type { NavCategoryId } from '../types/inn';

/** 下一頁／上一頁：照選單的順序走（siteMenu.ts），最後一頁接回第一頁；常見問題的小分類不算一頁 */
export function stepRoute(route: PageRoute, delta: 1 | -1): PageRoute {
  const pages = SITE_MENU.flatMap(pagesOf)
    .map((i) => i.to.split('/').filter(Boolean))
    .filter((p) => p.length === 2)
    .map(([c, s]) => ({ categoryId: c as NavCategoryId, subItemId: s }));
  const i = pages.findIndex((p) => p.categoryId === route.categoryId && p.subItemId === route.subItemId);
  return pages[(Math.max(0, i) + delta + pages.length) % pages.length];
}
