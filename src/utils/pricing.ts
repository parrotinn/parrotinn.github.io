/**
 * 鸚鵡客棧住宿報價計算（忠實移植自 鸚鵡計算機/calc.py，規則見 SKILL.md）。
 *
 * 金額全部以整數運算避免浮點誤差：住宿金額以「1/200 元」為單位
 * （單價 × 折扣百分比 × 2，人工接待 0.5 天也能維持整數），
 * 最後整筆訂單只四捨五入一次到十位數。
 */

// ── 過年設定（每年更新這裡，與 calc.py 相同）────────────────
export const CNY_NIGHTS_START = '2027-02-05'; // 過年中第一晚
export const CNY_NIGHTS_END = '2027-02-09'; // 過年中最後一晚（含當晚）
export const CNY_LATEST_CHECKIN = '2027-02-04'; // 店內鳥籠最晚入住日
export const CNY_EARLIEST_CHECKOUT = '2027-02-10'; // 店內鳥籠最早離宿日
export const CNY_SURCHARGE = 50; // 過年中每隻每晚加價
export const MAX_DISCOUNT = 25; // 每隻鳥最多折 25%（75 折封頂）

// ── 2027 官網預約優惠（首次住宿，出示活動截圖享 9 折）──────────
// 按活動任務計算：折扣加進任務折扣（與條件、活動優惠並用，仍受 75 折封頂），
// 過年中不適用、同籠優惠的鳥不再加折；只折住宿費，客製化服務不打折。
export const WEB_PROMO_PCT = 10;
export const WEB_PROMO_START = '2026-12-01'; // 入住日在這段期間內才適用
export const WEB_PROMO_END = '2027-03-31';
export const WEB_PROMO_MAX_NIGHTS = 30; // 住宿一個月（含）以內
export const WEB_PROMO_LABEL = '官網預約優惠9折';

export interface QuoteBird {
  name: string;
  price: number;
  /** 同籠代號；分籠留空 */
  cage?: string;
}

export interface QuoteService {
  name: string;
  unitPrice: number;
  /** 隻數、籠數或台數 */
  count: number;
  /** 每天執行（次數＝晚數＋1） */
  daily?: boolean;
  /** 非每天的服務次數 */
  times?: number;
}

export interface ManualReception {
  date: string; // YYYY-MM-DD
  fraction: 0.5 | 1;
}

export interface QuoteInput {
  checkin: string;
  checkout: string;
  selfCage?: boolean;
  tasks?: number;
  /** 2027 官網預約優惠（首次住宿 9 折） */
  webPromo?: boolean;
  earlyBirdPaid?: boolean;
  birds: QuoteBird[];
  services?: QuoteService[];
  /** 其他優惠（自訂名稱、單價、數量、次數），從總金額扣除 */
  discounts?: QuoteService[];
  manualReception?: ManualReception[];
  /** 28 晚以上是否給予全單 75 折；官網不自動給予，預設 false */
  longStay75?: boolean;
}

export type BirdRoleKind = 'solo' | 'pair-half' | 'pair-full' | 'pair-equal' | 'odd' | 'flat75';

export interface BirdRole {
  index: number;
  name: string;
  price: number;
  kind: BirdRoleKind;
  /** 非過年晚的折扣百分比 */
  discountPct: number;
  multi: boolean;
  /** 同籠一組時的另一隻鳥序號 */
  partner?: number;
  label: string;
}

export interface QuoteTerm {
  start: string;
  name: string;
  rate: number;
  /** 晚數（整數）或人工接待天數（0.5 / 1） */
  count: number;
  isNightRun: boolean;
  factorPct: number;
  birds: number;
  expr: string;
}

export interface QuoteServiceLine {
  name: string;
  expr: string;
  amount: number;
}

export interface QuoteSuccess {
  ok: true;
  nights: number;
  serviceDays: number;
  includesCny: boolean;
  coversCny: boolean;
  cnyNights: number;
  earlyBirdPct: number;
  stayTierPct: number;
  taskPct: number;
  /** 官網預約優惠是否有算進去（有勾但不符資格時為 false，原因寫在 notes） */
  webPromoApplied: boolean;
  cnyFactorPct: number;
  longStay75: boolean;
  /** 28 晚以上（可洽詢長住 75 折） */
  longStayEligible: boolean;
  roles: BirdRole[];
  terms: QuoteTerm[];
  /** 住宿晚數依月份拆開的算式，例如 (32-25)+(5-1) */
  nightsExpr: string;
  lodgingFormula: string;
  fullFormula: string;
  serviceLines: QuoteServiceLine[];
  /** 其他優惠，amount 為折抵金額（正數） */
  discountLines: QuoteServiceLine[];
  discountsTotal: number;
  lodgingOriginal: number;
  lodging: number;
  servicesTotal: number;
  totalBeforeRounding: number;
  listPrice: number;
  discount: number;
  final: number;
  /** 以下為已格式化的字串（與 calc.py 輸出一致） */
  fmt: {
    lodging: string;
    totalBeforeRounding: string;
    listPrice: string;
    discount: string;
    final: string;
  };
  notes: string[];
}

export interface QuoteFailure {
  ok: false;
  error: string;
}

export type QuoteResult = QuoteSuccess | QuoteFailure;

// ── 日期工具（UTC，避免時區誤差）────────────────────
const DAY_MS = 86_400_000;

function parseIso(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso ?? '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ts = Date.UTC(y, mo - 1, d);
  const check = new Date(ts);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return ts;
}

function tsToIso(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const ts = parseIso(isoDate);
  if (ts == null) return isoDate;
  return tsToIso(ts + days * DAY_MS);
}

function monthOf(iso: string): number {
  return Number(iso.slice(5, 7));
}

function dayOf(iso: string): number {
  return Number(iso.slice(8, 10));
}

/** 'M/D'，例如 12/24 */
export function shortDate(iso: string): string {
  return `${monthOf(iso)}/${dayOf(iso)}`;
}

/** 住宿晚數；當日入住當日離宿算 1 晚，離宿早於入住回傳 0 */
export function countNights(checkin: string, checkout: string): number {
  const a = parseIso(checkin);
  const b = parseIso(checkout);
  if (a == null || b == null || b < a) return 0;
  return Math.max(Math.round((b - a) / DAY_MS), 1);
}

/** 住宿的每一晚（ISO 日期） */
export function getStayNightDates(checkin: string, checkout: string): string[] {
  const n = countNights(checkin, checkout);
  return Array.from({ length: n }, (_, i) => addDaysToIsoDate(checkin, i));
}

export function isCnyNight(iso: string): boolean {
  return iso >= CNY_NIGHTS_START && iso <= CNY_NIGHTS_END;
}

export function stayTierPct(nights: number, cny: boolean): number {
  if (nights >= 28) return 15;
  if (nights >= 14) return 10;
  if (nights >= (cny ? 8 : 7)) return 5;
  return 0;
}

/** 四捨五入到十位數（half-up） */
export function roundToNearestTen(amount: number): number {
  return Math.floor(amount / 10 + 0.5) * 10;
}

// ── 數字格式（與 calc.py 的 num / plain 相同）────────────
/** 以 1/200 元為單位的整數轉成字串，可選千分位 */
function formatUnits200(units: number, commas: boolean): string {
  const neg = units < 0;
  const abs = Math.abs(units);
  const intPart = Math.floor(abs / 200);
  const rem = abs % 200; // 0..199 → 小數 rem/200 = rem*5/1000
  const intStr = commas ? intPart.toLocaleString('en-US') : String(intPart);
  let s = intStr;
  if (rem !== 0) {
    s += '.' + String(rem * 5).padStart(3, '0').replace(/0+$/, '');
  }
  return (neg ? '-' : '') + s;
}

/** 千分位數字，例如 6352.5 → "6,352.5" */
export function formatNum(value: number): string {
  return formatUnits200(Math.round(value * 200), true);
}

function pctToFactor(pct: number): string {
  // 75 → "0.75"、50 → "0.5"、90 → "0.9"
  return formatUnits200(pct * 2, false);
}

/** 折扣百分比轉成「X折」，例如 15 → 85折、10 → 9折 */
export function pctToZhe(discountPct: number): string {
  const f = 100 - discountPct;
  if (f >= 100) return '原價';
  return `${f % 10 === 0 ? f / 10 : f}折`;
}

/** 連續晚數的 (結束日-開始日)；住到月底時結束日寫成「該月天數+1」 */
function endDayExpr(start: string, cnt: number): string {
  const end = addDaysToIsoDate(start, cnt);
  const endDay = monthOf(end) === monthOf(start) ? dayOf(end) : dayOf(addDaysToIsoDate(end, -1)) + 1;
  return `${endDay}-${dayOf(start)}`;
}

/**
 * 計算報價（calc.py 的 TypeScript 版本）。
 */
export function calculateQuote(input: QuoteInput): QuoteResult {
  const cinTs = parseIso(input.checkin);
  const coutTs = parseIso(input.checkout);
  if (cinTs == null || coutTs == null) {
    return { ok: false, error: '請選擇入住日與離宿日。' };
  }
  const cin = input.checkin;
  const cout = input.checkout;
  if (coutTs < cinTs) {
    return { ok: false, error: '檢測到錯誤，離宿日早於入住日。' };
  }
  const birds = input.birds;
  if (birds.length === 0) {
    return { ok: false, error: '請至少新增 1 隻住宿鳥寶。' };
  }

  const selfCage = Boolean(input.selfCage);
  const tasks = Math.max(0, Math.floor(input.tasks ?? 0));
  const earlyPaid = input.earlyBirdPaid ?? true;
  const notes: string[] = [];

  const nights = countNights(cin, cout);
  const nightDates = getStayNightDates(cin, cout);
  const touches = nightDates.some(isCnyNight);
  const covers = cin <= CNY_LATEST_CHECKIN && cout >= CNY_EARLIEST_CHECKOUT;

  // 自備鳥籠不受過年入住／離宿日期限制
  if (!selfCage) {
    let reason: string | null = null;
    if (isCnyNight(cin)) {
      reason = `入住日 ${shortDate(cin)} 落在過年店休期間（2/5–2/9 不可入住）`;
    } else if (isCnyNight(cout)) {
      reason = `離宿日 ${shortDate(cout)} 落在過年店休期間（2/5–2/9 不可離宿）`;
    } else if (touches && !covers) {
      reason = '住宿包含過年中，但沒有 2/4（含）以前入住、2/10（含）以後離宿';
    }
    if (reason) {
      return { ok: false, error: `店內鳥籠不可接受此訂單：${reason}。除非顧客自備鳥籠。` };
    }
  }

  const longStayEligible = nights >= 28;
  const flat75 = longStayEligible && Boolean(input.longStay75);

  const early = touches && covers && earlyPaid ? 5 : 0;
  const stay = stayTierPct(nights, touches);
  let webPromoApplied = false;
  if (input.webPromo) {
    if (cin < WEB_PROMO_START || cin > WEB_PROMO_END) {
      notes.push(`官網預約優惠只適用 ${shortDate(WEB_PROMO_START)}–${shortDate(WEB_PROMO_END)} 入住，這筆訂單不適用。`);
    } else if (nights > WEB_PROMO_MAX_NIGHTS) {
      notes.push(`官網預約優惠限住宿一個月（${WEB_PROMO_MAX_NIGHTS} 晚）以內，這筆訂單 ${nights} 晚不適用。`);
    } else {
      webPromoApplied = true;
    }
  }
  const taskPct = 5 * tasks + (webPromoApplied ? WEB_PROMO_PCT : 0);

  // ── 分籠 / 同籠 ──
  const cages = new Map<string, number[]>();
  birds.forEach((b, i) => {
    const key = b.cage ? `cage:${b.cage}` : `_solo${i}`;
    const list = cages.get(key) ?? [];
    list.push(i);
    cages.set(key, list);
  });

  const normalFactor: number[] = new Array(birds.length).fill(100);
  const roles: BirdRole[] = birds.map((b, i) => ({
    index: i,
    name: b.name,
    price: b.price,
    kind: 'solo',
    discountPct: 0,
    multi: false,
    label: '',
  }));
  const solo: number[] = [];

  for (const idx of cages.values()) {
    if (idx.length === 1) {
      solo.push(idx[0]);
      continue;
    }
    const ordered = [...idx].sort((a, b) => birds[a].price - birds[b].price);
    const k = Math.floor(idx.length / 2);
    const halves = ordered.slice(0, k);
    const partners = ordered.slice(k, 2 * k);
    const odds = ordered.slice(2 * k);
    halves.forEach((h, j) => {
      const p = partners[j];
      if (birds[h].price === birds[p].price) {
        normalFactor[h] = normalFactor[p] = 75;
        Object.assign(roles[h], { kind: 'pair-equal', discountPct: 25, partner: p, label: '同籠一組合併75折' });
        Object.assign(roles[p], { kind: 'pair-equal', discountPct: 25, partner: h, label: '同籠一組合併75折' });
      } else {
        normalFactor[h] = 50;
        normalFactor[p] = 100;
        Object.assign(roles[h], { kind: 'pair-half', discountPct: 50, partner: p, label: '同籠半價' });
        Object.assign(roles[p], {
          kind: 'pair-full',
          discountPct: 0,
          partner: h,
          label: '同籠原價（與半價鳥一組）',
        });
      }
    });
    for (const o of odds) {
      normalFactor[o] = 100;
      Object.assign(roles[o], {
        kind: 'odd',
        discountPct: 0,
        label: '同籠單數，過年前後原價不打折（過年中享早鳥＋天數）',
      });
    }
  }

  // 非同籠多鳥：每滿 3 隻 95 折，尾數（價格最低者）不適用
  const soloSorted = [...solo].sort((a, b) => birds[b].price - birds[a].price);
  const multiOk = new Set(soloSorted.slice(0, Math.floor(solo.length / 3) * 3));
  for (const i of solo) {
    const multi = multiOk.has(i) ? 5 : 0;
    const pct = Math.min(MAX_DISCOUNT, early + stay + taskPct + multi);
    normalFactor[i] = 100 - pct;
    Object.assign(roles[i], {
      kind: 'solo',
      discountPct: pct,
      multi: multi > 0,
      label: `分籠，折扣${pct}%` + (multi ? '（含多鳥95折）' : ''),
    });
  }

  let cnyFactor = 100 - Math.min(MAX_DISCOUNT, early + stay);

  if (flat75) {
    cnyFactor = 75;
    for (let i = 0; i < birds.length; i++) {
      normalFactor[i] = 75;
      Object.assign(roles[i], { kind: 'flat75', discountPct: 25, label: '長住28晚以上，全單75折' });
    }
    notes.push('長住 75 折：所有鳥寶每晚一律 75 折（過年中為加價後 75 折），客製化服務不打折。');
  }

  const rateFactor = (i: number, n: string): [number, number] => {
    const base = birds[i].price;
    if (isCnyNight(n)) {
      // 過年中同籠優惠不適用，所有鳥（含同籠單數）都以一般方式計費
      return [base + CNY_SURCHARGE, cnyFactor];
    }
    return [base, normalFactor[i]];
  };

  // ── 逐晚計算，連續相同條件合併成一段 ──
  interface RawTerm {
    start: string;
    bird: number;
    rate: number;
    count: number;
    isNightRun: boolean;
    factor: number;
  }
  const terms: RawTerm[] = [];
  let original2 = 0; // 1/2 元
  let lodging200 = 0; // 1/200 元
  for (let i = 0; i < birds.length; i++) {
    let run: RawTerm | null = null;
    for (const n of nightDates) {
      const [r, fct] = rateFactor(i, n);
      original2 += r * 2;
      lodging200 += r * fct * 2;
      if (run && run.rate === r && run.factor === fct && monthOf(n) === monthOf(run.start)) {
        run.count += 1;
      } else {
        run = { start: n, bird: i, rate: r, count: 1, isNightRun: true, factor: fct };
        terms.push(run);
      }
    }
  }

  // 人工接待：加 0.5 或 1 天，依當天條件計價、可打折
  for (const mr of input.manualReception ?? []) {
    if (parseIso(mr.date) == null) continue;
    const frac2 = mr.fraction === 0.5 ? 1 : 2; // 以 0.5 天為單位
    for (let i = 0; i < birds.length; i++) {
      const [r, fct] = rateFactor(i, mr.date);
      original2 += r * frac2;
      lodging200 += r * frac2 * fct;
      terms.push({ start: mr.date, bird: i, rate: r, count: mr.fraction, isNightRun: false, factor: fct });
    }
  }

  // 合併相同條件的鳥（例如兩隻小太陽）
  const merged = new Map<string, { term: RawTerm; k: number }>();
  for (const t of terms) {
    const key = `${t.start}|${birds[t.bird].name}|${t.rate}|${t.count}|${t.factor}`;
    const hit = merged.get(key);
    if (hit) hit.k += 1;
    else merged.set(key, { term: t, k: 1 });
  }
  const mergedList = [...merged.values()].sort((a, b) =>
    a.term.start < b.term.start ? -1 : a.term.start > b.term.start ? 1 : 0,
  );
  const outTerms: QuoteTerm[] = mergedList.map(({ term, k }) => {
    let s = String(term.rate);
    if (k > 1) s += `*${k}`;
    if (term.isNightRun) s += `*(${endDayExpr(term.start, term.count)})`;
    else s += `*${term.count}`;
    if (term.factor !== 100) s += `*${pctToFactor(term.factor)}`;
    return {
      start: term.start,
      name: birds[term.bird].name,
      rate: term.rate,
      count: term.count,
      isNightRun: term.isNightRun,
      factorPct: term.factor,
      birds: k,
      expr: s,
    };
  });
  const parts = outTerms.map((t) => t.expr);

  // 住宿晚數的純算式，依月份拆開
  const monthPieces: { start: string; cnt: number }[] = [];
  for (const n of nightDates) {
    const last = monthPieces[monthPieces.length - 1];
    if (last && monthOf(last.start) === monthOf(n)) last.cnt += 1;
    else monthPieces.push({ start: n, cnt: 1 });
  }
  const nightsExpr = monthPieces.map((p) => endDayExpr(p.start, p.cnt)).join('+');

  // 客製化服務與其他優惠：只產生純算式，一律不打折
  const itemize = (list: QuoteService[] | undefined) => {
    let total = 0;
    const lines: QuoteServiceLine[] = [];
    for (const sv of list ?? []) {
      const cnt = sv.count ?? 1;
      let times: number;
      let timesExpr: string;
      if (sv.daily) {
        times = nights + 1;
        timesExpr = `(${nightsExpr}+1)`;
      } else {
        times = sv.times ?? 1;
        timesExpr = times !== 1 ? String(times) : '';
      }
      const amt = sv.unitPrice * cnt * times;
      total += amt;
      let expr = String(sv.unitPrice);
      if (cnt !== 1) expr += `*${cnt}`;
      if (timesExpr) expr += `*${timesExpr}`;
      lines.push({ name: sv.name, expr, amount: amt });
    }
    return { total, lines };
  };
  const svc = itemize(input.services);
  const dsc = itemize(input.discounts);
  const servicesTotal = svc.total;
  const serviceLines = svc.lines;
  const serviceExprs = serviceLines.map((l) => l.expr);
  const discountsTotal = dsc.total;
  const discountLines = dsc.lines;

  const total200 = lodging200 + (servicesTotal - discountsTotal) * 200;
  const final = Math.max(0, Math.floor((total200 + 1000) / 2000) * 10); // 整筆一次四捨五入到十位
  const listPrice2 = original2 + servicesTotal * 2;
  const discount2 = listPrice2 - final * 2;

  if (touches) {
    notes.push('此訂單包含過年，過年中（2/5–2/9 晚）不適用同籠半價、多鳥及任務優惠。');
    if (selfCage && !covers) {
      notes.push('自備鳥籠且未涵蓋整個過年期間，不適用早鳥優惠。');
    }
  }
  if (longStayEligible && !flat75) {
    notes.push('住宿 28 晚以上可洽詢我們長住 75 折優惠（此處依一般規則試算）。');
  }

  return {
    ok: true,
    nights,
    serviceDays: nights + 1,
    includesCny: touches,
    coversCny: covers,
    cnyNights: nightDates.filter(isCnyNight).length,
    earlyBirdPct: early,
    stayTierPct: stay,
    taskPct,
    webPromoApplied,
    cnyFactorPct: cnyFactor,
    longStay75: flat75,
    longStayEligible,
    roles,
    terms: outTerms,
    nightsExpr,
    lodgingFormula: parts.join('+') + `=${formatUnits200(lodging200, true)}`,
    fullFormula:
      [...parts, ...serviceExprs].join('+') +
      discountLines.map((l) => `-${l.expr}`).join('') +
      `=${formatUnits200(total200, true)}`,
    serviceLines,
    discountLines,
    discountsTotal,
    lodgingOriginal: original2 / 2,
    lodging: lodging200 / 200,
    servicesTotal,
    totalBeforeRounding: total200 / 200,
    listPrice: listPrice2 / 2,
    discount: discount2 / 2,
    final,
    fmt: {
      lodging: formatUnits200(lodging200, true),
      totalBeforeRounding: formatUnits200(total200, true),
      listPrice: formatUnits200(listPrice2 * 100, true),
      discount: formatUnits200(discount2 * 100, true),
      final: formatUnits200(final * 200, true),
    },
    notes,
  };
}

// ── 報價單（純文字，照 SKILL.md「報價單格式」）────────────
export interface QuoteCustomer {
  name?: string;
  phone?: string;
  area?: string;
  reason?: string;
}

export interface QuoteTextOptions {
  customer?: QuoteCustomer;
  /** 已完成任務的報價寫法，例如「臉書打卡95折」 */
  taskLabels?: string[];
  /** 報價單註明「預設分籠」 */
  defaultSolo?: boolean;
}

const orBlank = (v?: string) => (v && v.trim() ? v.trim() : '未填入');

/** 電話只保留數字 */
function normalizePhone(v?: string): string {
  if (!v || !v.trim()) return '未填入';
  const digits = v.replace(/[^\d]/g, '');
  return digits || v.trim();
}

function birdListText(input: QuoteInput): string {
  const cageCounts = new Map<string, number>();
  input.birds.forEach((b) => {
    if (b.cage) cageCounts.set(b.cage, (cageCounts.get(b.cage) ?? 0) + 1);
  });
  const realCages = [...cageCounts.entries()].filter(([, n]) => n > 1).map(([c]) => c);
  const groups = new Map<string, { name: string; price: number; cage: string | null; n: number }>();
  input.birds.forEach((b) => {
    const cage = b.cage && realCages.includes(b.cage) ? b.cage : null;
    const key = `${b.name}|${b.price}|${cage ?? ''}`;
    const g = groups.get(key);
    if (g) g.n += 1;
    else groups.set(key, { name: b.name, price: b.price, cage, n: 1 });
  });
  return [...groups.values()]
    .map((g) => {
      let s = `${g.name}${g.price}*${g.n}`;
      if (g.cage) s += realCages.length > 1 ? `（同籠${g.cage}籠）` : '（同籠）';
      return s;
    })
    .join('、');
}

function receptionText(input: QuoteInput): string {
  const list = (input.manualReception ?? []).filter((m) => parseIso(m.date) != null);
  if (!list.length) return '';
  return (
    '＋人工接待' +
    list
      .map((m) => `${shortDate(m.date)}（${m.fraction === 0.5 ? '2小時內，0.5天' : '2-4小時，1天'}）`)
      .join('、')
  );
}

/** 條件優惠、優惠條件兩行的文字說明 */
export function describeDiscounts(r: QuoteSuccess): { conditions: string[]; summary: string } {
  const conditions: string[] = [];
  const zhe = (pct: number) => pctToZhe(pct);

  if (r.longStay75) {
    conditions.push('長住28晚以上全單75折');
  } else if (r.includesCny) {
    if (r.earlyBirdPct) conditions.push('過年早鳥95折');
    if (r.stayTierPct) conditions.push(`過年住宿滿${r.stayTierPct === 5 ? 8 : r.stayTierPct === 10 ? 14 : 28}天${zhe(r.stayTierPct)}`);
    conditions.push(`過年中（2/5-2/9）每晚加價${CNY_SURCHARGE}元`);
  } else if (r.stayTierPct) {
    conditions.push(`住宿滿${r.stayTierPct === 5 ? 7 : r.stayTierPct === 10 ? 14 : 28}天${zhe(r.stayTierPct)}`);
  }

  const pairDescs: string[] = [];
  const summaryParts: string[] = [];
  const seenPair = new Set<number>();
  if (!r.longStay75) {
    for (const role of r.roles) {
      if (role.partner == null || seenPair.has(role.index)) continue;
      const other = r.roles[role.partner];
      seenPair.add(role.index);
      seenPair.add(other.index);
      if (role.kind === 'pair-equal') {
        pairDescs.push(`${role.name}第二隻半價`);
        summaryParts.push(
          role.name === other.name ? `兩隻${role.name}合併75折` : `${role.name}與${other.name}合併75折`,
        );
      } else {
        const half = role.kind === 'pair-half' ? role : other;
        const full = role.kind === 'pair-half' ? other : role;
        pairDescs.push(`${half.name}半價`);
        summaryParts.push(`${full.name}與${half.name}同籠（${half.name}半價）`);
      }
    }
    if (pairDescs.length) conditions.push(`同籠第二隻半價（${pairDescs.join('、')}）`);
    const multiBirds = r.roles.filter((x) => x.kind === 'solo' && x.multi);
    if (multiBirds.length) conditions.push(`非同籠多鳥95折（${multiBirds.map((x) => x.name).join('、')}）`);
    const odds = r.roles.filter((x) => x.kind === 'odd');
    if (odds.length) summaryParts.push(`同籠單數的${odds.map((x) => x.name).join('、')}原價計算`);
  }

  // 分籠的鳥依折扣分組
  const solos = r.roles.filter((x) => x.kind === 'solo');
  const byPct = new Map<number, string[]>();
  for (const s of solos) {
    const list = byPct.get(s.discountPct) ?? [];
    list.push(s.name);
    byPct.set(s.discountPct, list);
  }
  const soloParts = [...byPct.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([pct, names]) => {
      const who = byPct.size === 1 && summaryParts.length ? '其他鸚鵡' : names.join('、');
      return pct > 0 ? `${who}享有${zhe(pct)}優惠` : `${who}原價計算`;
    });

  let summary: string;
  if (r.longStay75) {
    summary = '所有鳥寶每晚一律75折（過年中為加價後75折），客製化服務不打折';
  } else if (summaryParts.length && soloParts.length) {
    summary = `除${summaryParts.join('、')}外，${soloParts.join('、')}`;
  } else {
    summary = [...summaryParts, ...soloParts].join('、');
  }
  if (r.includesCny && !r.longStay75) {
    summary += `；過年中（2/5-2/9晚）所有鳥寶每晚加價${CNY_SURCHARGE}元後${
      r.cnyFactorPct < 100 ? `享${zhe(100 - r.cnyFactorPct)}（早鳥＋過年天數優惠）` : '原價計算'
    }，不適用同籠、多鳥及任務優惠`;
  }
  summary += '（優惠採用加法計算）';
  return { conditions, summary };
}

export function formatQuoteText(input: QuoteInput, r: QuoteSuccess, opts: QuoteTextOptions = {}): string {
  const c = opts.customer ?? {};
  const { conditions, summary } = describeDiscounts(r);
  const tasks = [...(opts.taskLabels ?? []), ...r.discountLines.map((l) => `${l.name}折抵${l.amount}元`)];
  const lines: string[] = [
    '【鸚鵡客棧 Parrot Inn 住宿報價明細】',
    `顧客姓名：${orBlank(c.name)}`,
    `顧客電話：${normalizePhone(c.phone)}`,
    `居住地區：${orBlank(c.area)}`,
    `住宿原因：${orBlank(c.reason)}`,
    '---',
    `住宿時間：${shortDate(input.checkin)}-${shortDate(input.checkout)}（共 ${r.nights} 晚）${receptionText(input)}`,
    `鳥寶品種及數量：${birdListText(input)}${opts.defaultSolo && input.birds.some((b) => !b.cage) ? '（未說明同籠，預設分籠）' : ''}${input.selfCage ? '（自備鳥籠）' : ''}`,
    '---',
    `條件優惠：${conditions.length ? conditions.join('、') : '無'}`,
    `活動優惠：${tasks.length ? tasks.join('、') : '無'}`,
    `優惠條件：${summary}`,
    '---',
    r.fullFormula,
    `四捨五入後${r.serviceLines.length || r.discountLines.length ? '總' : '住宿'}費用為${r.final}元`,
    '---',
  ];
  if (r.serviceLines.length) {
    lines.push('客製化服務');
    for (const s of r.serviceLines) lines.push(`${s.name}：${s.expr}=${formatNum(s.amount)}`);
    lines.push('---');
  }
  if (r.discountLines.length) {
    lines.push('其他優惠');
    for (const s of r.discountLines) lines.push(`${s.name}：-${s.expr}=-${formatNum(s.amount)}`);
    lines.push('---');
  }
  lines.push(
    `住宿原價：${formatNum(r.listPrice).replace(/,/g, '')}`,
    `優惠折抵：${formatNum(r.discount).replace(/,/g, '')}`,
    `最終金額：${r.final}`,
    '（實際金額與活動優惠以官方確認為準）',
  );
  return lines.join('\n');
}

// ── 其他頁面共用的小工具 ──────────────────────────
export function getCircularObjectIndex(
  currentIndex: number,
  delta: number,
  total: number = 8,
): number {
  if (total <= 0) return 0;
  return ((currentIndex + delta) % total + total) % total;
}

export function classifySwipeGesture(
  dx: number,
  dy: number,
  thresholdPx: number = 56,
): 'next' | 'prev' | 'none' {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < thresholdPx) return 'none';
  if (absX < absY * 1.4) return 'none';
  return dx < 0 ? 'next' : 'prev';
}
