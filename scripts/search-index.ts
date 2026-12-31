// 產生搜尋資料 search.json：npx tsx scripts/search-index.ts [輸出位置]。內容直接取自 initialData.ts、promotions.ts，改了資料重新打包就會更新
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runnerImport } from 'vite';
import { SITE_MENU, groupOf } from '../src/site/siteMenu';
import { allRoutes } from '../src/utils/routes';

// 資料檔用到 import.meta.env，交給 vite 載入
const mod = async <T,>(f: string) => (await runnerImport<T>(join(import.meta.dirname, '../src/data', f), { configFile: false })).module;
const { INITIAL_DATA_STORE: D } = await mod<typeof import('../src/data/initialData')>('initialData.ts');
const { PROMOTIONS } = await mod<typeof import('../src/data/promotions')>('promotions.ts');
const { TRANSIT_GUIDE } = await mod<typeof import('../src/data/transitGuide')>('transitGuide.ts');

interface Row { t: string; g: string; u: string; x: string; w?: number; k?: string }
const rows: Row[] = [];
const clean = (s: string) => s.replace(/\*\*/g, '').replace(/\s*\n+\s*/g, ' ').trim();
const text = (v: unknown): string => (typeof v === 'string' ? (/^(https?:|\/|#)|^[a-z_]+$/.test(v) ? '' : v) : Array.isArray(v) ? v.map(text).filter(Boolean).join(' ') : v && typeof v === 'object' ? Object.entries(v).filter(([k]) => !/id$|ids$|url|image|key|icon|status|tone|widget|slug/i.test(k)).map(([, x]) => text(x)).filter(Boolean).join(' ') : '');
const add = (t: string, u: string, x: string, w = 0, g = groupOf(u).label, k = '') => rows.push({ t: clean(t), g, u, x: clean(x), ...(w ? { w } : {}), ...(k ? { k } : {}) });

const extra: Record<string, string> = {
  'environment/env-3d-tour/': '線上走進客棧住宿區，看早上、午睡、晚上、小夜燈和獨立夜燈的樣子；也可以看鳥籠裡面、陽台放風包廂和 3D 模型。陽台導覽、實景導覽、實景照片 360 度',
  'boarding/boarding-calculator/': '試算住宿費用 報價 晚數 優惠 任務',
  'store-info/business-info/': [D.brand.address, ...D.brand.phones, D.brand.businessHours, '營業時間 聯絡 電話 地圖 Facebook Instagram 統一編號', text(TRANSIT_GUIDE)].join(' '),
  'tools/google-reviews/': 'Google 五星評價 顧客評論 心得',
  'boarding/boarding-notes/': text(D.boardingNotices), 'transport/shuttle/': text(D.shuttleRates), 'custom/custom-paid/': text(D.customServices),
  'shop/shop-toys/': '玩具 站棍 棲木', 'shop/shop-beds/': '睡袋 睡床 日租', 'shop/shop-food/': '綜合飼料 有殼 無殼 滋養丸', 'tools/boarding-faq/': '第一次住宿、住宿常見問題、服務及流程、鳥籠尺寸、提供的飼料、照顧鸚鵡的問題',
  'custom/overtime-reception/': '營業時間以外的接待 提早 延後 接送 自助接待 人工接待',
};
for (const r of allRoutes()) {
  if (r.faqCategoryId) continue;
  const u = `${r.categoryId}/${r.subItemId}/`, b = D.contentBlocks.find((c) => c.subItemId === r.subItemId)!;
  const item = SITE_MENU.flatMap((g) => g.items).find((i) => i.to === u && !i.hash && !i.alias);
  add(item && item.label !== b.title ? item.label + (b.title.includes(item.label) ? '' : `（${b.title}）`) : b.title, u, [extra[u] ?? '', text({ a: b.highlights, b: b.callout?.items, c: b.paragraphs, d: b.cards, e: b.afterMediaText, f: b.afterMediaSections })].join(' '), 10);
}
add('住宿價格', 'boarding/boarding-service/#price', D.priceTiers.map((t) => `${t.label} ${t.nightlyRate} 元／隻／晚 ${t.description}`).join('；') + ' 純住宿方案', 12);
add('每日照顧', 'boarding/boarding-service/#daily', D.dailySchedule.map((d) => `${d.time} ${d.title} ${d.description}`).join(' '), 12);
for (const f of D.faqs) add(f.question.replace(/^[\d-]+[.\s]\s*/, ''), `tools/boarding-faq/${f.categoryId}/#${f.id}`, f.answer, 4, '常見問題');
for (const p of PROMOTIONS) add(p.title.replace('🎁 ', ''), `tools/promotions/#${p.id}`, [p.period, p.body, ...(p.terms ?? []), ...(p.images ?? []).map((i) => i.alt)].join(' '), 6, '優惠活動');
for (const c of D.customServices) add(c.name.replace(/^\d+\.\s*/, ''), 'custom/custom-paid/', `${c.price} 元／${c.unitLabel}。${c.description}`, 12, '加價客製化服務', '價格 加價' + (/藥品/.test(c.name) ? ' 餵藥 餵奶 吃藥 奶粉' : '') + (/保溫箱/.test(c.name) ? ' 保溫 加溫' : ''));
const shop: Record<string, string> = { 鳥籠小舖: 'shop-cages', 玩具小舖: 'shop-toys', 睡袋小舖: 'shop-beds', 鋼杯小舖: 'shop-bowls', 飼料小舖: 'shop-food' };
for (const p of D.products) add(p.name, `shop/${shop[p.category]}/`, [p.priceText ?? `${p.price} 元`, p.priceNote, p.dimensions, p.description].filter(Boolean).join(' '), 0, '商品專區');
const out = process.argv[2] ?? join(import.meta.dirname, '..', 'public', 'search.json');
writeFileSync(out, JSON.stringify(rows));
console.log(`search-index：${rows.length} 筆 → ${out}`);
