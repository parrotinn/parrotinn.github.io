// 選單列、選單、搜尋、私訊按鈕、首頁大圖的 HTML：首頁（產生首頁.mjs）和內頁（App.tsx）用同一份，兩邊才會一樣
import { SITE_MENU, TOUR, type MenuItem } from './siteMenu.ts';

const P: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  msg: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  tour: '<path d="M21 8.5 12 3.5l-9 5v7l9 5 9-5Z"/><path d="m3 8.5 9 5 9-5"/><path d="M12 13.5v7"/>',
};
export const icon = (n: string) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

/** 回到最上面：去背的圓圈箭頭；外圈淡色描邊，疊在照片或深色頁尾上也看得到 */
const UP = `<svg viewBox="0 0 48 48" aria-hidden="true">${['h', 'l'].map((c) => `<g class="${c}"><circle cx="24" cy="24" r="19"/><path d="m15.5 27.5 8.5-8.5 8.5 8.5"/></g>`).join('')}</svg>`;

export interface SiteOpts {
  /** 內頁網址前綴，例如 / */ base: string;
  /** 首頁網址 */ home: string;
  /** 這一頁是首頁 */ isHome: boolean;
  /** 首頁照片資料夾 */ img: string;
  logo: string;
  messenger: string;
  /** 首頁專用：這一頁的段落 */ onPage?: [string, string][];
}
const href = (o: SiteOpts, i: MenuItem) => o.base + i.to + (i.hash ? '#' + i.hash : '');
const a = (o: SiteOpts, i: MenuItem) =>
  `<a href="${href(o, i)}" data-in data-to="${i.to}">${i.label}${i.gift ? '<i data-until="2027-03-31" aria-hidden="true">🎁</i>' : ''}</a>`;

export function siteHtml(o: SiteOpts): string {
  const [tour, ...rest] = SITE_MENU;
  return `<header class="bar"><a class="brand" href="${o.isHome ? '#top' : o.home}" data-back title="回到首頁"><span><img src="${o.logo}" alt="" width="1400" height="900"></span>鸚鵡客棧</a>
<nav class="mn" aria-label="主要選單"><a class="mt" href="${o.base + TOUR}" data-in data-g="tour">${icon('tour')}${tour.label}</a>${rest.map((g) => `<div class="mg"><a href="${href(o, g.items[0])}" data-in data-g="${g.id}">${g.label}</a><div class="dd">${g.items.map((i) => a(o, i)).join('')}</div></div>`).join('')}</nav>
<button type="button" class="mbtn" id="open" aria-haspopup="dialog">選單</button><button type="button" class="rb" id="find" aria-haspopup="dialog" aria-label="搜尋網站內容" title="搜尋">${icon('search')}</button></header>
<div class="dock"><button type="button" class="up" aria-label="回到最上面" title="回到最上面">${UP}</button><a class="fab" href="${o.messenger}" target="_blank" rel="noreferrer">${icon('msg')}私訊預約</a></div>
<dialog id="menu" class="sd" aria-label="選單"><div class="mh"><b>選單</b><button type="button" class="rb" data-x aria-label="關閉選單">${icon('x')}</button></div>
<div class="tc"><a class="tb" href="${o.base + TOUR}" data-in><img src="${o.img}hero_day.webp" alt="" width="2000" height="1000" loading="lazy"><b>${icon('tour')}3D 線上參觀</b><span>不用出門，先走進客棧看看</span></a><div class="ts">${tour.items.slice(1).map((i) => a(o, i)).join('')}</div></div>
<div class="gs">${rest.map((g) => `<details data-g="${g.id}"><summary>${g.label}</summary><div>${g.items.map((i) => a(o, i)).join('')}</div></details>`).join('')}</div>${
    o.onPage ? `<div class="op"><b>首頁段落</b><div>${o.onPage.map(([h, l]) => `<a href="#${h}">${l}</a>`).join('')}</div></div>` : ''
  }${o.isHome ? '' : `<div class="op"><div><a href="${o.home}" data-home>回到首頁</a></div></div>`}</dialog>
<dialog id="search" class="sd" aria-label="搜尋網站內容"><form class="sf" role="search">${icon('search')}<input type="search" placeholder="想找什麼？例如：停車、餵藥" aria-label="搜尋網站內容" autocomplete="off" enterkeyhint="search"><button type="button" class="rb" data-x aria-label="關閉搜尋">${icon('x')}</button></form>
<div class="sk" role="group" aria-label="常用搜尋">${['住宿價格', '停車', '餵藥', '放風', '自備鳥籠', '過年'].map((k) => `<button type="button">${k}</button>`).join('')}</div><p class="sn" role="status"></p><ul class="sr"></ul></dialog>`;
}

export const HERO: [string, string, string][] = [
  ['hero_day', '早上', '早上的客棧住宿區，窗外有光，左邊的鳥籠上有陽光'],
  ['hero_nap', '午睡時間', '午睡時間的客棧住宿區，頂燈調暗'],
  ['hero_eve', '晚上', '晚上的客棧住宿區，窗外天黑，室內照明打開'],
  ['hero_solo', '獨立夜燈', '開著獨立夜燈的客棧住宿區，燈光偏暖'],
];
export const heroHtml = (img: string) => `<div class="car" role="region" aria-roledescription="輪播" aria-label="客棧住宿區，同一個角度的四個時段">
<div class="tk">${HERO.map(([n, l, t], i) => `<div class="sl${i ? '' : ' on'}" ${i ? 'aria-hidden="true"' : ''}><img ${i ? 'data-src' : 'src'}="${img}${n}.webp" alt="${t}" width="2000" height="1000" ${i ? '' : 'fetchpriority="high"'}></div>`).join('')}</div>
<button type="button" class="zm" aria-label="放大看照片" aria-haspopup="dialog"></button><div class="dots">${HERO.map(([, l], i) => `<button type="button" class="dt" aria-label="看${l}" aria-current="${!i}"><i>${l}</i></button>`).join('')}</div></div>
<dialog id="zoom" aria-label="放大看照片"><div class="zs"><img alt="" width="2000" height="1000"></div><div class="zb"><div class="sw" role="group" aria-label="切換時段">${HERO.map(([, l]) => `<button type="button">${l}</button>`).join('')}</div><button type="button" class="zx" aria-label="關閉">${icon('x')}</button></div></dialog>`;
