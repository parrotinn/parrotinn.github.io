// 拍「官網新客見面禮」活動卡片的圖片，給卡片最下面「按這裡複製圖片」用，存到 public/assets/promotions/web_booking_card.png。
// 活動文字、日期或卡片外觀有改時重拍（網站要先開著）：npx tsx scripts/capture-promo-card.ts [優惠活動頁網址]
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const URL_PAGE = process.argv[2] ?? 'http://localhost:3123/tools/promotions/';
const OUT = join(import.meta.dirname, '..', 'public', 'assets', 'promotions', 'web_booking_card.png');
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 760, deviceScaleFactor: 3 });
  await page.goto(URL_PAGE, { waitUntil: 'networkidle2' });
  const card = await page.waitForSelector('[data-screenshot-card]');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // 固定在畫面上的頁首、懸浮按鈕和彈窗不要拍進去
  await page.addStyleTag({ content: 'header,.dock,dialog{visibility:hidden!important}[data-card-action]{display:none!important}' });
  await new Promise((r) => setTimeout(r, 1500));
  await card!.screenshot({ path: OUT });
  console.log('已存', OUT);
} finally {
  await browser.close();
}
