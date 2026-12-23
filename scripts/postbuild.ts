// 打包完（vite build）之後執行：
//   1. 每個內頁產生自己的 HTML（dist/boarding/boarding-calculator/index.html …），
//      標題、說明、canonical、分享網址都換成那一頁的。
//      GitHub Pages 是靜態主機，沒有這些檔案的話，直接打開內頁網址會是 404。
//   2. 404.html：打錯網址時還是打開網站（回到首頁）。
//   3. sitemap.xml、robots.txt：告訴 Google 網站有哪些頁面。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  SITE_URL,
  allRoutes,
  routeDescription,
  routeTitle,
  routeToPath,
} from '../src/utils/routes';

const DIST = join(import.meta.dirname, '..', 'dist');
const template = readFileSync(join(DIST, 'index.html'), 'utf-8');

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function replaceOnce(html: string, re: RegExp, value: string, label: string): string {
  if (!re.test(html)) throw new Error(`postbuild：index.html 找不到 ${label}`);
  return html.replace(re, value);
}

function pageHtml(path: string, title: string, description: string): string {
  let html = template;
  html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`, '<title>');
  html = replaceOnce(
    html,
    /<meta name="description" content="[^"]*" \/>/,
    `<meta name="description" content="${esc(description)}" />`,
    'description',
  );
  html = replaceOnce(
    html,
    /<meta property="og:title" content="[^"]*" \/>/,
    `<meta property="og:title" content="${esc(title)}" />`,
    'og:title',
  );
  html = replaceOnce(
    html,
    /<meta property="og:description" content="[^"]*" \/>/,
    `<meta property="og:description" content="${esc(description)}" />`,
    'og:description',
  );
  html = replaceOnce(
    html,
    /<meta property="og:url" content="[^"]*" \/>/,
    `<meta property="og:url" content="${SITE_URL}${path}" />`,
    'og:url',
  );
  html = replaceOnce(
    html,
    /<link rel="canonical" href="[^"]*" \/>/,
    `<link rel="canonical" href="${SITE_URL}${path}" />`,
    'canonical',
  );
  return html;
}

const routes = allRoutes();
for (const r of routes) {
  const path = routeToPath(r);
  const file = join(DIST, path, 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, pageHtml(path, routeTitle(r), routeDescription(r)));
}

// 打錯的網址：照樣打開網站，但叫 Google 不要收錄這一頁
writeFileSync(
  join(DIST, '404.html'),
  template.replace('<meta charset="UTF-8" />', '<meta charset="UTF-8" />\n    <meta name="robots" content="noindex" />'),
);

const today = new Date().toISOString().slice(0, 10);
const urls = ['/', ...routes.map(routeToPath)];
writeFileSync(
  join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE_URL}${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`,
);
writeFileSync(join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);

console.log(`postbuild：產生 ${routes.length} 個內頁、404.html、sitemap.xml、robots.txt`);
