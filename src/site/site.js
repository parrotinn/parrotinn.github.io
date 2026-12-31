// 首頁和內頁共用的互動。首頁由 產生首頁.mjs 內嵌（拿掉 export），內頁由 App.tsx 呼叫
/** @param {{base:string,home:string,go?:(href:string)=>void,back?:(top:boolean)=>void}} o */
export function initSite(o) {
  const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
  const off = new AbortController(), on = { signal: off.signal }, head = q('.bar'), menu = q('#menu'), find = q('#search');
  const today = new Date(Date.now() + 288e5).toISOString().slice(0, 10);
  qa('[data-until]').forEach((x) => { if (today > x.dataset.until) x.remove(); });

  // 往下滑收起來，往上滑馬上出現
  let y0 = scrollY, acc = 0;
  const bar = () => {
    const y = Math.max(0, scrollY), d = y - y0; y0 = y;
    acc = Math.sign(d) === Math.sign(acc) ? acc + d : d;
    head.classList.toggle('solid', y > 8);
    if (y < 80 || acc < -8) head.classList.remove('hide'); else if (acc > 14) head.classList.add('hide');
  };
  addEventListener('scroll', bar, { passive: true, ...on }); bar();

  // 回到最上面：滑下去一個畫面後才出現；私訊按鈕載入後搖一下
  const up = q('.up'), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const far = () => up.classList.toggle('on', scrollY > innerHeight * 0.8);
  addEventListener('scroll', far, { passive: true, ...on }); far();
  up.addEventListener('click', () => scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }), on);
  const wig = setTimeout(() => q('.fab')?.classList.add('wig'), 1500);

  // 選單
  const wide = matchMedia('(min-width:700px)');
  const openMenu = () => { const g = document.documentElement.dataset.g || 'stay'; qa('.gs details').forEach((d) => (d.open = wide.matches || d.dataset.g === g)); menu.showModal(); menu.scrollTop = 0; };
  q('#open').addEventListener('click', openMenu, on);
  wide.addEventListener('change', () => menu.open && qa('.gs details').forEach((d) => (d.open = wide.matches || d.open)), on);
  for (const d of [menu, find]) d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-x]') || e.target.closest('a')) d.close(); }, on);
  // 下拉選單：點了就收起來；按 Esc 也收
  qa('.mg').forEach((g) => { const shut = () => { g.classList.add('shut'); document.activeElement?.blur?.(); }; g.addEventListener('click', (e) => e.target.closest('a') && shut(), on); g.addEventListener('keydown', (e) => e.key === 'Escape' && shut(), on); g.addEventListener('mouseenter', () => g.classList.remove('shut'), on); g.addEventListener('focusin', () => g.classList.remove('shut'), on); });

  // 搜尋：打開時才下載資料。先找全部字都有的；沒有的話，用兩個字兩個字比對找最接近的
  const input = q('input', find), list = q('.sr', find), note = q('.sn', find); let data = null;
  const same = { 價錢: '價格', 費用: '價格', 收費: '價格', 多少錢: '價格', 折扣: '優惠', 吃藥: '餵藥', 春節: '過年', 冷氣: '空調', 籠子: '鳥籠', 接鳥: '接送', 監視器: '攝影機', 電話: '聯絡', 門市: '店家', 星期: '營業', 幾點: '營業時間', 夏天: '夏季', 冬天: '冬季', 毛巾: '布料', 停車場: '停車', 地鐵: '捷運', 匯款: '轉帳', 訂金: '付款' };
  const fill = /請問|可不可以|有沒有|可以|怎麼樣|怎麼|如何|什麼|需要|想要|多久|嗎|呢|的|要|我|能|有|帶/g;
  const low = (s) => s.toLowerCase().normalize('NFKC'), esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;'), nice = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const load = () => (data ??= fetch(o.base + 'search.json').then((r) => { if (!r.ok) throw 0; return r.json(); }).then((a) => a.map((x) => ({ ...x, lt: low(x.t), lx: low(x.x) }))).catch((e) => { data = null; throw e; }));
  const search = async () => {
    const v = low(input.value.trim()); if (!v) { list.innerHTML = ''; note.textContent = ''; return; }
    let all; try { all = await load(); } catch { note.textContent = '搜尋資料沒有載入成功，請再試一次。'; return; }
    if (low(input.value.trim()) !== v) return;
    const words = v.split(/[\s,，、]+/).filter(Boolean).map((w) => [w, ...Object.entries(same).filter(([k]) => w.includes(k)).map(([k, r]) => w.replace(k, r))]);
    const score = (x, ws) => { let n = 0; for (const alt of ws) { const s = Math.max(...alt.map((w, i) => (x.lt === w ? 60 : x.lt.includes(w) ? 30 : x.k?.includes(w) ? 12 : x.lx.includes(w) ? 8 : 0) - (i ? 1 : 0))); if (s <= 0) return 0; n += s; } return n + (x.w || 0); };
    let hit = all.map((x) => [score(x, words), x]).filter(([n]) => n > 0), marks = words.flat(), near = false;
    if (!hit.length) { // 拿掉「請問、可以、嗎」這類字，再找符合最多個詞的
      const cut = v.replace(fill, ' ').split(/[\s?？,，、]+/).filter((w) => w.length > 1).map((w) => [w, ...Object.entries(same).filter(([k]) => w.includes(k)).map(([k, r]) => w.replace(k, r))]);
      const c = all.map((x) => { const a = cut.map((w) => score(x, [w])).filter((n) => n > 0); return [a.length * 1000 + a.reduce((s, n) => s + n, 0), x]; }).filter(([n]) => n > 0), best = Math.max(0, ...c.map(([n]) => Math.floor(n / 1000)));
      hit = c.filter(([n]) => Math.floor(n / 1000) === best); if (hit.length) { near = true; marks = cut.flat(); } }
    if (!hit.length) { const z = v.replace(/\s/g, ''), bi = [...new Set([...z].slice(1).map((c, i) => z[i] + c))]; const need = Math.max(1, Math.ceil(bi.length * 0.4)); near = true; marks = bi;
      hit = all.map((x) => { const n = bi.reduce((s, b) => s + (x.lt.includes(b) ? 3 : x.lx.includes(b) ? 1 : 0), 0), c = bi.filter((b) => x.lt.includes(b) || x.lx.includes(b)).length; return [c >= need ? n : 0, x]; }).filter(([n]) => n > 0); }
    hit.sort((a, b) => b[0] - a[0]); const top = hit.slice(0, 20), re = new RegExp(marks.map(nice).sort((a, b) => b.length - a.length).join('|'), 'gi'), mk = (s) => esc(s).replace(re, '<mark>$&</mark>');
    note.textContent = !top.length ? '找不到相關內容，換個說法試試，或直接私訊問我們。' : near ? '沒有完全符合的，這些比較接近：' : `找到 ${hit.length} 筆${hit.length > 20 ? '，先列出最相關的 20 筆' : ''}`;
    list.innerHTML = top.map(([, x]) => { const i = Math.max(0, ...marks.slice(0, 6).map((m) => x.lx.indexOf(m))), s = Math.max(0, i - 18), t = (s ? '…' : '') + x.x.slice(s, s + 76) + (x.x.length > s + 76 ? '…' : ''); return `<li><a href="${x.u[0] === '#' ? o.home + x.u : o.base + x.u}" ${x.u[0] === '#' ? '' : 'data-in'}><small>${esc(x.g)}</small><b>${mk(x.t)}</b><p>${mk(t)}</p></a></li>`; }).join('');
  };
  q('#find').addEventListener('click', () => { find.showModal(); input.focus(); input.select(); load().catch(() => {}); }, on);
  let wait = 0; input.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(search, 120); }, on);
  q('form', find).addEventListener('submit', (e) => { e.preventDefault(); search(); input.blur(); }, on);
  qa('.sk button', find).forEach((b) => b.addEventListener('click', () => { input.value = b.textContent; search(); }, on));

  // 內頁之間換頁不重新載入；Logo 回首頁上次看的位置，選單裡的「回到首頁」回最上面
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    const a = e.target.closest('a'); if (!a) return;
    if (a.closest('.bar,.sd') === null) return;
    if (o.back && (a.hasAttribute('data-back') || a.hasAttribute('data-home'))) { e.preventDefault(); o.back(a.hasAttribute('data-home')); }
    else if (o.go && a.hasAttribute('data-in')) { e.preventDefault(); o.go(a.getAttribute('href')); }
  }, on);
  return {
    openMenu, stop: () => { clearTimeout(wig); off.abort(); },
    /** 標出目前這一頁 @param {string} g @param {string} to */
    active: (g, to) => { document.documentElement.dataset.g = g; qa('.mn [data-g]').forEach((x) => x.classList.toggle('now', x.dataset.g === g)); qa('.dd a,.gs a').forEach((x) => x.classList.toggle('now', x.dataset.to === to && !x.hash)); },
  };
}

/** 首頁大圖輪播：6 秒往左滑一張；滑鼠停在上面、離開畫面、切到別的分頁時先停；可以點圓點、用手指滑，點照片放大 */
export function initHero() {
  const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const car = q('.car'), sl = qa('.sl', car), dt = qa('.dt', car), n = sl.length; let k = 0, busy = false, vis = true, hov = false, tm = 0, dead = false;
  const get = (i) => { const im = q('img', sl[i]); if (im.dataset.src) { im.src = im.dataset.src; delete im.dataset.src; } return im.decode().catch(() => {}); };
  const arm = () => { clearTimeout(tm); if (!dead && !calm && vis && !hov && !document.hidden) tm = setTimeout(() => go(k + 1, 1), 6000); };
  const go = async (i, d) => {
    i = (i + n) % n; if (busy || i === k) return arm(); busy = true; clearTimeout(tm); await get(i);
    const a = sl[k], b = sl[i], op = { duration: calm ? 0 : 900, easing: 'cubic-bezier(.65,0,.35,1)' }; b.classList.add('on');
    a.animate([{ transform: 'none' }, { transform: `translateX(${-100 * d}%)` }], op); await b.animate([{ transform: `translateX(${100 * d}%)` }, { transform: 'none' }], op).finished.catch(() => {});
    a.classList.remove('on'); a.setAttribute('aria-hidden', 'true'); b.removeAttribute('aria-hidden'); k = i; dt.forEach((x, j) => x.setAttribute('aria-current', String(j === k))); busy = false; get((k + 1) % n); arm();
  };
  dt.forEach((b, i) => (b.onclick = () => go(i, i > k ? 1 : -1)));
  if (matchMedia('(hover:hover)').matches) { car.onmouseenter = () => { hov = true; clearTimeout(tm); }; car.onmouseleave = () => { hov = false; arm(); }; }
  let x0 = null; car.addEventListener('touchstart', (e) => (x0 = e.touches[0].clientX), { passive: true });
  car.addEventListener('touchend', (e) => { if (x0 === null) return; const d = x0 - e.changedTouches[0].clientX; x0 = null; if (Math.abs(d) > 40) go(k + Math.sign(d), Math.sign(d)); }, { passive: true });
  document.addEventListener('visibilitychange', arm); const io = new IntersectionObserver((e) => { vis = e[0].isIntersecting; arm(); }); io.observe(car);
  const first = setTimeout(() => get(1), 1500);
  // 點照片放大：手機直拿可以左右滑著看，下面切換四個時段
  let mid = true; const zd = q('#zoom'), zi = q('img', zd), zs = q('.zs', zd), zb = qa('.sw button', zd);
  const put = async (i) => { await get(i); const s = q('img', sl[i]), r = zi.src && !mid ? zs.scrollLeft / Math.max(1, zs.scrollWidth - zs.clientWidth) : 0.5; mid = false; zi.src = s.src; zi.alt = s.alt; zb.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j))); await zi.decode().catch(() => {}); zs.scrollLeft = r * (zs.scrollWidth - zs.clientWidth); };
  q('.zm', car).onclick = () => { hov = true; clearTimeout(tm); zd.showModal(); mid = true; put(k); }; zb.forEach((b, i) => (b.onclick = () => put(i))); q('.zx', zd).onclick = () => zd.close(); zs.onclick = () => zd.close(); zd.addEventListener('close', () => { hov = false; arm(); });
  return () => { dead = true; clearTimeout(tm); clearTimeout(first); io.disconnect(); document.removeEventListener('visibilitychange', arm); };
}
