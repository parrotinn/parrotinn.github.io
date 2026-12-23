// 預先產生頁面（prerender）：在 postbuild 之後執行。
// 用無頭 Chrome 把每一頁打開一次，把畫出來的內容（文字、圖片、連結）存進那一頁的 index.html，
// 讓 Google、LINE／FB 預覽、AI 爬蟲等「不執行 JavaScript 的程式」也讀得到內容。
// 訪客打開網頁時，React 載入後會重新畫一次，畫面跟現在一樣。
//
// 需要電腦上有 Chrome：Mac 用 /Applications 的 Google Chrome；GitHub Actions 的 ubuntu 內建 google-chrome。
// 其他位置可用環境變數 CHROME_PATH 指定。找不到 Chrome 時只警告、不中斷打包（網站照常可用，只是沒有預先產生的內容）。
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import puppeteer from 'puppeteer-core';
import { allRoutes, routeToPath } from '../src/utils/routes';

const DIST = join(import.meta.dirname, '..', 'dist');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
].filter(Boolean) as string[];

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
};

// 簡易靜態伺服器（跟 GitHub Pages 一樣：/路徑/ → /路徑/index.html）
function serve(): Promise<{ port: number; close: () => void }> {
  const server = createServer((req, res) => {
    let p = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    const file = normalize(join(DIST, p));
    if (!file.startsWith(DIST) || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ port: typeof addr === 'object' && addr ? addr.port : 0, close: () => server.close() });
    });
  });
}

async function main() {
  const chrome = CHROME_CANDIDATES.find((p) => existsSync(p));
  if (!chrome) {
    console.warn('prerender：找不到 Chrome，略過預先產生頁面（網站照常可用）');
    return;
  }
  const { port, close } = await serve();
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
  });
  const paths = ['/', ...allRoutes().map(routeToPath)];
  let done = 0;
  try {
    const newPage = async () => {
      const page = await browser.newPage();
      await page.setViewport({ width: 1280, height: 900 });
      // 讓網站知道現在是 prerender：不送 GA、不載 3D 場景
      await page.evaluateOnNewDocument(() => {
        (window as unknown as { __PRERENDER__: boolean }).__PRERENDER__ = true;
      });
      // 3D 模型與導覽大圖不需要，擋掉加快速度
      await page.setRequestInterception(true);
      page.on('request', (r) => {
        const u = r.url();
        if (/\.(glb|gltf)$/.test(u) || u.includes('/tour/') || !u.startsWith(`http://127.0.0.1:${port}`)) r.abort();
        else r.continue();
      });
      return page;
    };
    let page = await newPage();
    const skipped: string[] = [];

    for (const path of paths) {
      try {
      await page.goto(`http://127.0.0.1:${port}${path}`, { waitUntil: 'domcontentloaded' });
      // 首頁等標頭出現；內頁等內容區塊出現
      await page.waitForFunction(
        (isHome: boolean) =>
          isHome
            ? !!document.querySelector('#root header')
            : !!document.querySelector('#root [data-mode="page"]') &&
              (document.querySelector('#root [data-mode="page"]')?.textContent?.length ?? 0) > 60,
        { timeout: 20000 },
        path === '/',
      );
      await new Promise((r) => setTimeout(r, 300));
      const html = await page.evaluate(() => {
        const root = document.getElementById('root')!.cloneNode(true) as HTMLElement;
        // 3D 畫布、載入中提示不存（沒有內容，React 載入後會重新畫）
        root.querySelectorAll('canvas, [role="status"]').forEach((el) => el.remove());
        return root.innerHTML;
      });
      const file = join(DIST, path, 'index.html');
      const src = readFileSync(file, 'utf-8');
      const marker = '<div id="root"></div>';
      if (!src.includes(marker)) throw new Error(`prerender：${path} 找不到 ${marker}`);
      writeFileSync(file, src.replace(marker, `<div id="root">${html}</div>`));
      done++;
      } catch (e) {
        // 單頁失敗（例如 GitHub 主機較慢，3D 導覽頁逾時）只警告、跳過：那頁照常可用，只是沒有預先產生的內容
        console.warn(`prerender：${path} 略過：${(e as Error).message}`);
        skipped.push(path);
        await page.close().catch(() => {});
        page = await newPage();
      }
    }
    if (skipped.length === paths.length) throw new Error('prerender：全部頁面都失敗');
    if (skipped.length) console.warn(`prerender：略過 ${skipped.length} 頁：${skipped.join('、')}`);
  } finally {
    await browser.close();
    close();
  }
  console.log(`prerender：預先產生 ${done} 頁`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
