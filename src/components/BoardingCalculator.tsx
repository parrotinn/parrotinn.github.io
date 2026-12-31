import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, MessageCircle, Minus, Plus, X } from 'lucide-react';
import { INITIAL_DATA_STORE } from '../data/initialData';
import type { InnDataStore } from '../types/inn';
import {
  calculateQuote,
  CNY_EARLIEST_CHECKOUT,
  CNY_LATEST_CHECKIN,
  countNights,
  formatNum,
  formatQuoteText,
  getStayNightDates,
  isCnyNight,
  stayTierPct,
  WEB_PROMO_END,
  WEB_PROMO_LABEL,
  WEB_PROMO_MAX_NIGHTS,
  WEB_PROMO_START,
  shortDate,
  type ManualReception,
  type QuoteInput,
  type QuoteService,
  SIMPLE_STAY_NAME,
  SIMPLE_STAY_OFF,
  simpleStayDiscount,
} from '../utils/pricing';
import {
  CAGE_CODES,
  QUOTE_SERVICES,
  QUOTE_TASKS,
  SPECIES_BY_ID,
  SPECIES_GROUPS,
} from '../utils/quoteData';
import { trackEvent } from '../analytics';
import { ConflictDialog, type Conflict } from './ConflictDialog';

interface BoardingCalculatorProps {
  /** 保留介面相容；報價規則以 utils/quoteData.ts（店家報價 Skill）為準 */
  dataStore?: InnDataStore;
}

interface BirdRow {
  id: string;
  speciesId: string;
  count: number;
  /** '' = 分籠，其他為同籠代號 */
  cage: string;
  /** speciesId 為 CUSTOM_SPECIES 時，自填的品種名稱與每晚價格 */
  customName?: string;
  customPrice?: number;
}

const CUSTOM_SPECIES = '__custom';

interface ServiceState {
  count: number;
  daily: boolean;
  times: number;
}

type ReceptionChoice = 'none' | '0.5' | '1';

const inputCls =
  'block w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent';
const smallSelectCls =
  'block w-full min-w-0 rounded-lg border border-line-strong bg-surface px-2.5 py-2 text-sm text-ink outline-none focus:border-accent';
// 日期欄位：手機（iOS Safari）預設沒有底色，強制白底與一致高度
// 入住日、離宿日：與「住宿鳥寶」卡片同樣的底色與邊框
const dateCls = `${inputCls.replace('bg-surface', 'bg-surface-soft').replace('border-line-strong', 'border-line')} appearance-none min-h-[42px] [color-scheme:light]`;
const labelCls = 'mb-1.5 block text-xs font-semibold text-ink-body';
const sectionTitle = 'text-sm font-bold text-ink';

function Stepper({
  value,
  onChange,
  min = 0,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  label: string;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        aria-label={`減少${label}`}
        onClick={() => onChange(Math.max(min, value - 1))}
        className="ui-hit ui-hit-step relative inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink disabled:opacity-30"
        disabled={value <= min}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="w-6 text-center text-xs font-semibold text-ink">{value}</span>
      <button
        type="button"
        aria-label={`增加${label}`}
        onClick={() => onChange(value + 1)}
        className="ui-hit ui-hit-step relative inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

// 可翻折展開的區塊：預設收合，標題列顯示目前選擇的摘要
function FoldSection({
  id,
  title,
  hint,
  summary,
  pop = false,
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  summary?: string;
  pop?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-xl border border-line bg-surface">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={`fold-${id}`}
        className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left hover:bg-surface-soft"
      >
        <span className="min-w-0">
          <span className={`block ${sectionTitle}`}>{title}</span>
          {hint && <span className="mt-0.5 block text-xs text-ink-muted">{hint}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {summary && (
            // 只有優惠的標籤：選的優惠改變時彈一下（key 跟著內容變）
            <span key={pop ? summary : undefined} className={`${pop ? 'fx-pop ' : ''}inline-block rounded-md bg-accent-soft px-2 py-0.5 text-xs font-semibold text-brown`}>
              {summary}
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-brown transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>
      <div
        className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        }`}
      >
        <div className="min-h-0 overflow-hidden" inert={!open}>
          <div id={`fold-${id}`} className="space-y-2.5 border-t border-line px-4 pb-4 pt-3">
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}

// 同步複製（在點擊事件內完成，之後立刻開新分頁也不會失敗）；不支援時改用 Clipboard API
function copyTextSync(text: string): boolean {
  let ok = false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.opacity = '0';
    ta.style.fontSize = '16px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    ok = document.execCommand('copy');
    document.body.removeChild(ta);
  } catch {
    ok = false;
  }
  if (!ok) navigator.clipboard?.writeText(text).catch(() => {});
  return true;
}

/** 依使用者當地時間，回傳「今天加 offsetDays 天」的 YYYY-MM-DD（不用 toISOString，避免台灣早上 8 點前變成前一天） */
function localDateString(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function BoardingCalculator({ dataStore }: BoardingCalculatorProps) {
  const messengerUrl = (dataStore ?? INITIAL_DATA_STORE).brand.messengerUrl;
  const [customer, setCustomer] = useState({ name: '', phone: '', area: '', reason: '' });
  // 預設入住日＝今天，退房日＝5 天後（住 5 晚），每天打開都會跟著日期變
  const [checkin, setCheckin] = useState(() => localDateString(0));
  const [checkout, setCheckout] = useState(() => localDateString(5));
  const stayDays = useMemo(() => {
    const a = Date.parse(checkin);
    const b = Date.parse(checkout);
    if (Number.isNaN(a) || Number.isNaN(b) || b < a) return null;
    const diff = Math.round((b - a) / 86400000);
    return { nights: Math.max(1, diff), days: diff + 1 };
  }, [checkin, checkout]);
  const [selfCage, setSelfCage] = useState(false);
  // 早鳥優惠預設關閉，顧客確認已在 1/4 前預約並付清才勾選
  const [earlyBird, setEarlyBird] = useState(false);
  const [defaultSolo, setDefaultSolo] = useState(false);
  const [birds, setBirds] = useState<BirdRow[]>([{ id: 'bird-1', speciesId: 'quaker', count: 1, cage: '' }]);
  const [taskIds, setTaskIds] = useState<string[]>([]);
  // 官網新客優惠（首次住宿 9 折）：從網址 ?promo=web 進來（例如首頁優惠小卡）就預先勾選
  const [webPromo, setWebPromo] = useState(() => /[?&]promo=web\b/.test(window.location.search));
  // 純住宿方案：不餵水果、不拍照片影片，每隻每晚減 50 元；不能和任何優惠合併，和其他優惠互斥
  const [simpleStay, setSimpleStay] = useState(false);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [services, setServices] = useState<Record<string, ServiceState>>({});
  const [nail, setNail] = useState({ count: 0, amount: 350 });
  const [other, setOther] = useState({ count: 0, name: '', price: 0, daily: false, times: 1 });
  const emptyDisc = { count: 0, name: '', price: 0, daily: false, times: 1 };
  const [disc, setDisc] = useState(emptyDisc);
  const [reception, setReception] = useState<{ checkin: ReceptionChoice; checkout: ReceptionChoice }>({
    checkin: 'none',
    checkout: 'none',
  });
  const [showQuote, setShowQuote] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedBook, setCopiedBook] = useState(false);

  const quoteInput: QuoteInput = useMemo(() => {
    const svc: QuoteService[] = [];
    for (const opt of QUOTE_SERVICES) {
      const st = services[opt.id];
      if (!st || st.count <= 0) continue;
      const daily = opt.frequency === 'daily' || (opt.frequency === 'either' && st.daily);
      svc.push({
        name: opt.name,
        unitPrice: opt.unitPrice,
        count: st.count,
        ...(daily ? { daily: true } : { times: Math.max(1, st.times) }),
      });
    }
    if (nail.count > 0 && nail.amount > 0) {
      svc.push({ name: '指甲修剪', unitPrice: Math.round(nail.amount), count: nail.count, times: 1 });
    }
    if (other.count > 0) {
      svc.push({
        name: other.name.trim() || '其他服務',
        unitPrice: Math.round(other.price),
        count: other.count,
        ...(other.daily ? { daily: true } : { times: Math.max(1, other.times) }),
      });
    }
    const manual: ManualReception[] = [];
    if (reception.checkin !== 'none') {
      manual.push({ date: checkin, fraction: reception.checkin === '0.5' ? 0.5 : 1 });
    }
    if (reception.checkout !== 'none') {
      manual.push({ date: checkout, fraction: reception.checkout === '0.5' ? 0.5 : 1 });
    }
    const simple = simpleStay
      ? simpleStayDiscount(checkin, checkout, birds.reduce((n, b) => n + Math.max(1, b.count || 1), 0))
      : null;
    return {
      checkin,
      checkout,
      selfCage,
      tasks: taskIds.length,
      webPromo,
      earlyBirdPaid: earlyBird,
      noDiscount: simple !== null,
      birds: birds.flatMap((b) => {
        const custom = b.speciesId === CUSTOM_SPECIES;
        const s = SPECIES_BY_ID[b.speciesId];
        return Array.from({ length: Math.max(1, b.count || 1) }, () => ({
          name: custom ? b.customName?.trim() || '其他品種' : s.name,
          price: custom ? Math.round(b.customPrice ?? 0) : s.price,
          ...(b.cage ? { cage: b.cage } : {}),
        }));
      }),
      services: svc,
      discounts: [
        ...(simple ? [simple] : []),
        ...(disc.count > 0
          ? [
              {
                name: disc.name.trim() || '其他優惠',
                unitPrice: Math.round(disc.price),
                count: disc.count,
                ...(disc.daily ? { daily: true } : { times: Math.max(1, disc.times) }),
              },
            ]
          : []),
      ],
      manualReception: manual,
    };
  }, [checkin, checkout, selfCage, earlyBird, birds, taskIds, webPromo, simpleStay, services, nail, other, disc, reception]);

  const missingPrice = birds.some((b) => b.speciesId === CUSTOM_SPECIES && !((b.customPrice ?? 0) > 0));
  const missingDisc = disc.count > 0 && !(disc.price > 0);
  const result = useMemo(
    () =>
      missingPrice
        ? ({ ok: false, error: '其他品種請填每晚價格。' } as ReturnType<typeof calculateQuote>)
        : missingDisc
          ? ({ ok: false, error: '其他優惠請填單價。' } as ReturnType<typeof calculateQuote>)
          : calculateQuote(quoteInput),
    [quoteInput, missingPrice, missingDisc],
  );

  const quoteText = useMemo(() => {
    if (!result.ok) return '';
    return formatQuoteText(quoteInput, result, {
      customer,
      taskLabels: [
        ...(result.webPromoApplied ? [WEB_PROMO_LABEL] : []),
        ...QUOTE_TASKS.filter((t) => taskIds.includes(t.id)).map((t) => t.quoteLabel),
      ],
      defaultSolo,
    });
  }, [quoteInput, result, customer, taskIds, defaultSolo]);

  const lonelyCages = useMemo(() => {
    const counts = new Map<string, number>();
    birds.forEach((b) => b.cage && counts.set(b.cage, (counts.get(b.cage) ?? 0) + Math.max(1, b.count || 1)));
    return [...counts.entries()].filter(([, n]) => n === 1).map(([c]) => c);
  }, [birds]);

  const addBird = () =>
    setBirds((prev) => [
      ...prev,
      { id: `bird-${Date.now()}-${prev.length}`, speciesId: prev[prev.length - 1]?.speciesId ?? 'quaker', count: 1, cage: '' },
    ]);
  const removeBird = (id: string) => setBirds((prev) => (prev.length <= 1 ? prev : prev.filter((b) => b.id !== id)));
  const updateBird = (id: string, patch: Partial<BirdRow>) =>
    setBirds((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  // ── 優惠衝突：先跳彈窗，客人確認後才改 ──
  const applySimpleStay = () => {
    setSimpleStay(true);
    setTaskIds([]);
    setWebPromo(false);
    setEarlyBird(false);
    setDisc(emptyDisc);
  };
  /** 改用純住宿會失去的優惠（包含自動計算的天數、同籠、多鳥） */
  const lostDiscounts = (): string[] => {
    const nights = countNights(checkin, checkout);
    const includesCny = getStayNightDates(checkin, checkout).some(isCnyNight);
    const cages = new Map<string, number>();
    let solo = 0;
    for (const b of birds) {
      const n = Math.max(1, b.count || 1);
      if (b.cage) cages.set(b.cage, (cages.get(b.cage) ?? 0) + n);
      else solo += n;
    }
    const sizes = [...cages.values()];
    solo += sizes.filter((n) => n === 1).length;
    return [
      taskIds.length ? `活動任務 ${taskIds.length} 項` : '',
      earlyBird ? '過年早鳥優惠' : '',
      webPromo ? '官網新客 9 折' : '',
      disc.count > 0 ? '其他自選' : '',
      stayTierPct(nights, includesCny) ? '住宿天數優惠' : '',
      sizes.some((n) => n >= 2) ? '同籠第二隻半價' : '',
      solo >= 3 ? '多鳥 95 折' : '',
    ].filter(Boolean);
  };
  const notApplicable = (message: string) =>
    setConflict({ title: '這筆訂單不適用', message, cancelLabel: '知道了' });
  const toggleSimpleStay = (on: boolean) => {
    if (!on) return setSimpleStay(false);
    if (!simpleStayDiscount(checkin, checkout, 1))
      return notApplicable(`${SIMPLE_STAY_NAME}在過年期間（2/5–2/9）不適用，請確認住宿日期。`);
    const items = lostDiscounts();
    if (!items.length) return applySimpleStay();
    setConflict({
      title: '純住宿不能與優惠合併',
      message: `改用${SIMPLE_STAY_NAME}，下面的優惠就不能使用：`,
      items,
      confirmLabel: '改用純住宿',
      cancelLabel: '保留優惠',
      onConfirm: applySimpleStay,
    });
  };
  /** 選了純住宿又要選其他優惠時，先問要不要改 */
  const withoutSimple = (name: string, apply: () => void) => {
    if (!simpleStay) return apply();
    setConflict({
      title: '純住宿不能與優惠合併',
      message: `改用「${name}」，${SIMPLE_STAY_NAME}每隻每晚減 ${SIMPLE_STAY_OFF} 元就會取消。`,
      confirmLabel: '改用優惠',
      cancelLabel: '保留純住宿',
      onConfirm: () => {
        setSimpleStay(false);
        apply();
      },
    });
  };
  const toggleTask = (id: string) =>
    withoutSimple(QUOTE_TASKS.find((t) => t.id === id)?.label ?? '活動任務', () =>
      setTaskIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])),
    );
  const toggleEarlyBird = (on: boolean) => {
    if (!on) return setEarlyBird(false);
    if (!(checkin <= CNY_LATEST_CHECKIN && checkout >= CNY_EARLIEST_CHECKOUT))
      return notApplicable('過年早鳥優惠要 2/4（含）以前入住、2/10（含）以後離宿才適用，請確認住宿日期。');
    withoutSimple('過年早鳥優惠', () => setEarlyBird(true));
  };
  const toggleWebPromo = (on: boolean) => {
    if (!on) return setWebPromo(false);
    if (checkin < WEB_PROMO_START || checkin > WEB_PROMO_END || countNights(checkin, checkout) > WEB_PROMO_MAX_NIGHTS)
      return notApplicable(`官網新客 9 折限 12/1–3/31 入住、住宿 ${WEB_PROMO_MAX_NIGHTS} 晚以內，請確認住宿日期。`);
    withoutSimple('官網新客 9 折', () => setWebPromo(true));
  };

  const getService = (id: string): ServiceState => services[id] ?? { count: 0, daily: true, times: 1 };
  const patchService = (id: string, patch: Partial<ServiceState>) =>
    setServices((prev) => {
      const next = { ...getService(id), ...patch };
      if (next.count > 0) return { ...prev, [id]: next };
      const rest = { ...prev };
      delete rest[id]; // 歸零就回到預設（每天／次數 1）
      return rest;
    });

  const handleCopyQuote = async () => {
    if (!quoteText) return;
    try {
      await navigator.clipboard.writeText(quoteText);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = quoteText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    trackEvent('quote_copy');
    window.setTimeout(() => setCopied(false), 2200);
  };

  const handleCopyAndBook = () => {
    if (!quoteText) return;
    copyTextSync(quoteText);
    trackEvent('quote_copy_and_book');
    window.open(messengerUrl, '_blank', 'noopener,noreferrer');
    setCopiedBook(true);
    window.setTimeout(() => setCopiedBook(false), 4000);
  };

  const customerFields: { key: keyof typeof customer; label: string; placeholder: string; type?: string }[] = [
    { key: 'name', label: '顧客姓名', placeholder: '例如：劉先生' },
    { key: 'phone', label: '顧客電話', placeholder: '例如：0912345678', type: 'tel' },
    { key: 'area', label: '居住地區', placeholder: '例如：桃園市桃園區' },
    { key: 'reason', label: '住宿原因', placeholder: '例如：出國旅遊' },
  ];

  const customerFilled = Object.values(customer).filter((v) => v.trim()).length;
  const serviceCount =
    QUOTE_SERVICES.filter((o) => getService(o.id).count > 0).length + (nail.count > 0 ? 1 : 0) + (other.count > 0 ? 1 : 0);
  const receptionLabel = (c: ReceptionChoice) => (c === '0.5' ? '+0.5天' : c === '1' ? '+1天' : '');
  const receptionSummary = [
    reception.checkin !== 'none' ? `入住${receptionLabel(reception.checkin)}` : '',
    reception.checkout !== 'none' ? `離宿${receptionLabel(reception.checkout)}` : '',
  ]
    .filter(Boolean)
    .join('・');

  return (
    <div className="min-w-0 space-y-6 rounded-2xl border border-line bg-surface p-4 sm:p-6">
      {conflict && <ConflictDialog conflict={conflict} onClose={() => setConflict(null)} />}
      {/* 1. 顧客資料 */}
      <FoldSection
        id="customer"
        title="顧客資料"
        hint="選填，空白會寫「未填入」"
        summary={customerFilled > 0 ? `已填 ${customerFilled} 項` : undefined}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {customerFields.map((f) => (
            <div key={f.key} className="min-w-0">
              <label className={labelCls} htmlFor={`cust-${f.key}`}>
                {f.label}
              </label>
              <input
                id={`cust-${f.key}`}
                type={f.type ?? 'text'}
                value={customer[f.key]}
                placeholder={f.placeholder}
                onChange={(e) => setCustomer((c) => ({ ...c, [f.key]: e.target.value }))}
                className={inputCls}
              />
            </div>
          ))}
        </div>
      </FoldSection>

      {/* 2. 日期 */}
      <section className="space-y-2.5">
        <h4 className={sectionTitle}>住宿日期</h4>
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className={labelCls} htmlFor="calc-checkin">
              入住日
            </label>
            <input
              id="calc-checkin"
              type="date"
              value={checkin}
              onChange={(e) => setCheckin(e.target.value)}
              className={dateCls}
            />
          </div>
          <div className="min-w-0">
            <label className={labelCls} htmlFor="calc-checkout">
              離宿日
            </label>
            <input
              id="calc-checkout"
              type="date"
              value={checkout}
              onChange={(e) => setCheckout(e.target.value)}
              className={dateCls}
            />
          </div>
        </div>
        {stayDays && (
          <p className="text-xs leading-relaxed text-ink-muted">
            共 {stayDays.nights} 晚，日曆天 {stayDays.days} 天
          </p>
        )}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-2.5">
          <label
            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${
              selfCage ? 'border-accent bg-surface-soft' : 'border-line bg-surface'
            }`}
          >
            <input
              type="checkbox"
              checked={selfCage}
              onChange={(e) => setSelfCage(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
            />
            <span className="min-w-0">
              <span className={`block ${sectionTitle}`}>自備鳥籠</span>
              <span className="mt-0.5 block text-xs text-ink-muted">
                不受過年入住／離宿日期限制，沒有額外折扣，過年中一樣加 50 元。
              </span>
            </span>
          </label>
          <label
            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${
              defaultSolo ? 'border-accent bg-surface-soft' : 'border-line bg-surface'
            }`}
          >
            <input
              type="checkbox"
              checked={defaultSolo}
              onChange={(e) => setDefaultSolo(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
            />
            <span className={`min-w-0 ${sectionTitle}`}>報價單註明「預設分籠」</span>
          </label>
        </div>
      </section>

      {/* 3. 鳥寶清單 */}
      <section className="space-y-2.5">
        <h4 className={sectionTitle}>住宿鳥寶</h4>

        <div className="space-y-2.5">
          {birds.map((bird, idx) => (
            <div key={bird.id} className="min-w-0 space-y-2.5 rounded-xl border border-line bg-surface-soft p-3">
              <div className="flex min-w-0 items-end gap-2">
                <div className="min-w-0 flex-1">
                  <label className="mb-1 block text-xs font-semibold text-ink-body">品種</label>
                  <select
                    value={bird.speciesId}
                    onChange={(e) => updateBird(bird.id, { speciesId: e.target.value })}
                    className={smallSelectCls}
                    aria-label={`鳥寶 ${idx + 1} 品種`}
                  >
                    {SPECIES_GROUPS.map((g) => (
                      <optgroup key={g.price} label={g.label}>
                        {g.species.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                            {s.hint ? `（${s.hint}）` : ''}　{s.price}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    <option value={CUSTOM_SPECIES}>其他（自填名稱與價格）</option>
                  </select>
                </div>
                {birds.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeBird(bird.id)}
                    aria-label={`移除鳥寶 ${idx + 1}`}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-accent"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              {bird.speciesId === CUSTOM_SPECIES && (
                <div className="grid min-w-0 grid-cols-2 gap-2.5">
                  <div className="min-w-0">
                    <label className="mb-1 block text-xs font-semibold text-ink-body">品種名稱</label>
                    <input
                      type="text"
                      value={bird.customName ?? ''}
                      placeholder="例：亞馬遜"
                      onChange={(e) => updateBird(bird.id, { customName: e.target.value })}
                      className={smallSelectCls}
                      aria-label={`鳥寶 ${idx + 1} 品種名稱`}
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="mb-1 block text-xs font-semibold text-ink-body">每晚價格（元）</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={bird.customPrice || ''}
                      onChange={(e) => updateBird(bird.id, { customPrice: Math.max(0, Number(e.target.value) || 0) })}
                      className={smallSelectCls}
                      aria-label={`鳥寶 ${idx + 1} 每晚價格`}
                    />
                  </div>
                </div>
              )}
              <div className="grid min-w-0 grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold text-ink-body">數量</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={bird.count || ''}
                    onChange={(e) => updateBird(bird.id, { count: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                    onBlur={() => !(bird.count >= 1) && updateBird(bird.id, { count: 1 })}
                    className={smallSelectCls}
                    aria-label={`鳥寶 ${idx + 1} 數量`}
                  />
                </div>
                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold text-ink-body">籠位</label>
                  <select
                    value={bird.cage}
                    onChange={(e) => updateBird(bird.id, { cage: e.target.value })}
                    className={smallSelectCls}
                    aria-label={`鳥寶 ${idx + 1} 籠位`}
                  >
                    <option value="">分籠</option>
                    {CAGE_CODES.map((c) => (
                      <option key={c} value={c}>
                        同籠{c}籠
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={addBird}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-surface py-3 text-sm font-semibold text-brown hover:border-accent hover:text-accent"
        >
          <Plus className="h-4 w-4" />
          新增鳥寶
        </button>
        {lonelyCages.length > 0 && (
          <p className="rounded-lg bg-notice px-3 py-2 text-xs text-ink-body">
            {lonelyCages.map((c) => `同籠${c}籠`).join('、')} 只有 1 隻，會依分籠計算；同籠請至少選 2 隻同一代號。
          </p>
        )}
        <p className="text-xs leading-relaxed text-ink-muted">
          同一籠的鳥選同一個籠號，分籠的鳥選「分籠」；找不到品種時選「其他」，自填名稱與每晚價格；無法判斷時，請先洽詢我們確認價格。
        </p>
      </section>

      {/* 4. 任務 */}
      <FoldSection
        id="tasks"
        pop
        title="活動任務"
        hint="每完成一項折 5%，過年中不適用"
        summary={taskIds.length > 0 ? `已選 ${taskIds.length} 項・${100 - 5 * taskIds.length}折` : undefined}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          {QUOTE_TASKS.map((task) => {
            const checked = taskIds.includes(task.id);
            return (
              <label
                key={task.id}
                className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 transition-colors ${
                  checked ? 'border-accent bg-surface-soft' : 'border-line bg-surface'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleTask(task.id)}
                  className="h-4 w-4 shrink-0 accent-accent"
                />
                <span className="min-w-0 text-xs font-semibold text-ink">{task.label}</span>
              </label>
            );
          })}
        </div>

      </FoldSection>

      {/* 4-1. 其他優惠：過年早鳥、官網新客、純住宿方案、其他自選 */}
      <FoldSection
        id="other-discounts"
        pop
        title="其他優惠"
        hint="純住宿不能與其他優惠合併"
        summary={
          [earlyBird ? '早鳥' : '', webPromo ? '新客9折' : '', simpleStay ? '純住宿' : '', disc.count > 0 ? '自選' : '']
            .filter(Boolean)
            .join('・') || undefined
        }
      >
        {[
          {
            title: '過年早鳥優惠',
            detail: '含 1/4 以前預約並付清，住宿涵蓋 2/4–2/10 享 95 折。',
            checked: earlyBird,
            onChange: toggleEarlyBird,
          },
          {
            title: '官網新客 9 折',
            detail: '首次住宿出示活動截圖；限 12/1–3/31 入住、住宿 31 晚以內，只折住宿費，過年中不適用。',
            checked: webPromo,
            onChange: toggleWebPromo,
          },
          {
            title: SIMPLE_STAY_NAME,
            detail: `不餵水果、不拍照片影片，每隻每晚減 ${SIMPLE_STAY_OFF} 元。不能與任何優惠合併（包含天數、同籠、多鳥），過年中不適用。`,
            checked: simpleStay,
            onChange: toggleSimpleStay,
          },
        ].map((o) => (
          <label
            key={o.title}
            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
              o.checked ? 'border-accent bg-surface-soft' : 'border-line bg-surface'
            }`}
          >
            <input
              type="checkbox"
              checked={o.checked}
              onChange={(e) => o.onChange(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
            />
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-ink">{o.title}</span>
              <span className="mt-0.5 block text-xs text-ink-muted">{o.detail}</span>
            </span>
          </label>
        ))}

        <div className="min-w-0 space-y-2 rounded-xl border border-line bg-surface p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-ink">其他自選</p>
              <p className="mt-0.5 text-xs text-ink-muted">自訂優惠名稱與單價，從總金額扣除</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-0.5">
              <Stepper
                value={disc.count}
                onChange={(v) => {
                  if (v > 0) withoutSimple('其他自選', () => setDisc((d) => ({ ...d, count: v })));
                  else setDisc(emptyDisc);
                }}
                label="其他優惠數量"
              />
              <span className="text-xs text-ink-muted">數量</span>
            </div>
          </div>
          {disc.count > 0 && (
            <div className="space-y-2 border-t border-line pt-2 text-xs text-ink-body">
              <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
                <label className="min-w-0">
                  <span className="mb-1 block">優惠名稱</span>
                  <input
                    type="text"
                    value={disc.name}
                    placeholder="例：熟客折扣"
                    onChange={(e) => setDisc((d) => ({ ...d, name: e.target.value }))}
                    className="w-full min-w-0 rounded-lg border border-line-strong bg-surface px-2 py-1 text-xs"
                  />
                </label>
                <label className="min-w-0">
                  <span className="mb-1 block">單價（元）</span>
                  <input
                    type="number"
                    min={0}
                    step={10}
                    inputMode="numeric"
                    value={disc.price}
                    onChange={(e) => setDisc((d) => ({ ...d, price: Math.max(0, Number(e.target.value) || 0) }))}
                    className="w-full min-w-0 rounded-lg border border-line-strong bg-surface px-2 py-1 text-xs"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={disc.daily ? 'daily' : 'times'}
                  onChange={(e) => setDisc((d) => ({ ...d, daily: e.target.value === 'daily' }))}
                  className="min-w-0 rounded-lg border border-line-strong bg-surface px-2 py-1 text-xs"
                  aria-label="其他優惠頻率"
                >
                  <option value="times">指定次數</option>
                  <option value="daily">每天</option>
                </select>
                {disc.daily ? (
                  <span>每天折抵，共 {result.ok ? `${result.serviceDays} 天（晚數＋1）` : '晚數＋1 天'}</span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    次數
                    <Stepper
                      value={disc.times}
                      min={1}
                      onChange={(v) => setDisc((d) => ({ ...d, times: v }))}
                      label="其他優惠次數"
                    />
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </FoldSection>

      {/* 5. 客製化服務 */}
      <FoldSection
        id="services"
        title="客製化服務"
        hint="選填，不參加優惠"
        summary={serviceCount > 0 ? `已選 ${serviceCount} 項` : undefined}
      >
        <div className="grid gap-2.5 sm:grid-cols-2">
          {QUOTE_SERVICES.map((opt) => {
            const st = getService(opt.id);
            const daily = opt.frequency === 'daily' || (opt.frequency === 'either' && st.daily);
            return (
              <div key={opt.id} className="min-w-0 space-y-2 rounded-xl border border-line bg-surface p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">{opt.name}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {opt.priceLabel}
                      {opt.note ? `・${opt.note}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <Stepper
                      value={st.count}
                      onChange={(v) => patchService(opt.id, { count: v })}
                      label={`${opt.name}${opt.countUnit}數`}
                    />
                    <span className="text-xs text-ink-muted">{opt.countUnit}數</span>
                  </div>
                </div>
                {st.count > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2 text-xs text-ink-body">
                    {opt.frequency === 'either' && (
                      <select
                        value={st.daily ? 'daily' : 'times'}
                        onChange={(e) => patchService(opt.id, { daily: e.target.value === 'daily' })}
                        className="min-w-0 rounded-lg border border-line-strong bg-surface px-2 py-1 text-xs"
                        aria-label={`${opt.name}頻率`}
                      >
                        <option value="times">指定次數</option>
                        <option value="daily">每天</option>
                      </select>
                    )}
                    {daily ? (
                      <span>
                        每天執行，共{' '}
                        {result.ok ? `${result.serviceDays} 天（晚數＋1）` : '晚數＋1 天'}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5">
                        次數
                        <Stepper
                          value={st.times}
                          min={1}
                          onChange={(v) => patchService(opt.id, { times: v })}
                          label={`${opt.name}次數`}
                        />
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          <div className="min-w-0 space-y-2 rounded-xl border border-line bg-surface p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink">指甲修剪</p>
                <p className="mt-0.5 text-xs text-ink-muted">約 350 元／每隻，價格不固定（與逗號寵物醫院合作）</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                <Stepper value={nail.count} onChange={(v) => setNail((n) => ({ ...n, count: v }))} label="指甲修剪隻數" />
                <span className="text-xs text-ink-muted">隻數</span>
              </div>
            </div>
            {nail.count > 0 && (
              <label className="flex items-center gap-2 border-t border-line pt-2 text-xs text-ink-body">
                每隻預估金額
                <input
                  type="number"
                  min={0}
                  step={10}
                  inputMode="numeric"
                  value={nail.amount}
                  onChange={(e) => setNail((n) => ({ ...n, amount: Math.max(0, Number(e.target.value) || 0) }))}
                  className="w-24 min-w-0 rounded-lg border border-line-strong bg-surface px-2 py-1 text-xs"
                />
                元
              </label>
            )}
          </div>

          <div className="min-w-0 space-y-2 rounded-xl border border-line bg-surface p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink">其他</p>
                <p className="mt-0.5 text-xs text-ink-muted">自訂服務名稱與單價</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                <Stepper value={other.count} onChange={(v) => setOther((o) => ({ ...o, count: v }))} label="其他服務數量" />
                <span className="text-xs text-ink-muted">數量</span>
              </div>
            </div>
            {other.count > 0 && (
              <div className="space-y-2 border-t border-line pt-2 text-xs text-ink-body">
                <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
                  <label className="min-w-0">
                    <span className="mb-1 block">服務名稱</span>
                    <input
                      type="text"
                      value={other.name}
                      placeholder="例：洗澡"
                      onChange={(e) => setOther((o) => ({ ...o, name: e.target.value }))}
                      className="w-full min-w-0 rounded-lg border border-line-strong bg-surface px-2 py-1 text-xs"
                    />
                  </label>
                  <label className="min-w-0">
                    <span className="mb-1 block">單價（元）</span>
                    <input
                      type="number"
                      min={0}
                      step={10}
                      inputMode="numeric"
                      value={other.price}
                      onChange={(e) => setOther((o) => ({ ...o, price: Math.max(0, Number(e.target.value) || 0) }))}
                      className="w-full min-w-0 rounded-lg border border-line-strong bg-surface px-2 py-1 text-xs"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={other.daily ? 'daily' : 'times'}
                    onChange={(e) => setOther((o) => ({ ...o, daily: e.target.value === 'daily' }))}
                    className="min-w-0 rounded-lg border border-line-strong bg-surface px-2 py-1 text-xs"
                    aria-label="其他服務頻率"
                  >
                    <option value="times">指定次數</option>
                    <option value="daily">每天</option>
                  </select>
                  {other.daily ? (
                    <span>
                      每天執行，共 {result.ok ? `${result.serviceDays} 天（晚數＋1）` : '晚數＋1 天'}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      次數
                      <Stepper
                        value={other.times}
                        min={1}
                        onChange={(v) => setOther((o) => ({ ...o, times: v }))}
                        label="其他服務次數"
                      />
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </FoldSection>

      {/* 6. 人工接待 */}
      <FoldSection
        id="reception"
        title="超時人工接待"
        hint="依當天價格計算、可參加優惠"
        summary={receptionSummary || undefined}
      >
        <div className="grid grid-cols-2 gap-3">
          {(['checkin', 'checkout'] as const).map((k) => (
            <div key={k} className="min-w-0">
              <label className={labelCls} htmlFor={`reception-${k}`}>
                {k === 'checkin' ? '入住日' : '離宿日'}
                {(k === 'checkin' ? checkin : checkout) ? `（${shortDate(k === 'checkin' ? checkin : checkout)}）` : ''}
              </label>
              <select
                id={`reception-${k}`}
                value={reception[k]}
                onChange={(e) => setReception((r) => ({ ...r, [k]: e.target.value as ReceptionChoice }))}
                className={inputCls}
              >
                <option value="none">不使用</option>
                <option value="0.5">2小時內 +0.5天</option>
                <option value="1">2–4小時 +1天</option>
              </select>
            </div>
          ))}
        </div>
      </FoldSection>

      {/* 7. 結果 */}
      {!result.ok ? (
        <div
          role="alert"
          className="rounded-xl border border-accent/30 bg-notice p-4 text-sm font-medium leading-relaxed text-ink-body"
        >
          {result.error}
        </div>
      ) : (
        <div className="min-w-0 space-y-4 rounded-2xl border border-accent/30 bg-notice p-4 sm:p-5">
          <p className="text-xs font-medium text-ink-muted">
            共 {result.nights} 晚・{birds.length} 隻鳥寶
            {result.includesCny ? `（含 ${result.cnyNights} 晚過年中）` : ''}
          </p>

          <div className="grid gap-1.5 rounded-xl bg-surface px-3.5 py-3 text-sm text-ink-body">
            <div className="flex justify-between gap-3">
              <span>住宿原價</span>
              <span className="font-semibold">{result.fmt.listPrice}</span>
            </div>
            <div className="flex justify-between gap-3 text-accent">
              <span>優惠折抵</span>
              <span className="font-semibold">
                {result.discount >= 0 ? `-${result.fmt.discount}` : `+${formatNum(-result.discount)}`}
              </span>
            </div>
            <div className="flex items-end justify-between gap-3 border-t border-line pt-2">
              <span className="font-bold text-ink">最終金額</span>
              <span className="text-3xl font-extrabold tracking-tight text-accent">
                NT$ {result.fmt.final}
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              整筆訂單（住宿＋服務{result.discountLines.length ? '－其他優惠' : ''}）合計 {result.fmt.totalBeforeRounding} 元，最後一次四捨五入至十位數。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAndBook}
              data-testid="copy-and-book-btn"
              className="btn-p inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-semibold text-white shadow-sm hover:bg-accent-deep"
            >
              {copiedBook ? <Check className="h-4 w-4" /> : <MessageCircle className="h-4 w-4" />}
              {copiedBook ? '已複製，請在私訊貼上' : '複製並開啟私訊預約'}
            </button>
            <button
              type="button"
              onClick={handleCopyQuote}
              data-testid="copy-quote-btn"
              className="btn-s inline-flex items-center gap-1.5 rounded-xl border border-line-strong bg-surface max-sm:!px-3.5 text-sm font-semibold text-ink hover:border-brown"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? '已複製報價明細' : '複製報價明細'}
            </button>
            <button
              type="button"
              onClick={() => setShowQuote((v) => !v)}
              aria-expanded={showQuote}
              className="btn-s inline-flex items-center gap-1.5 rounded-xl border border-line-strong bg-surface max-sm:!px-3.5 text-sm font-semibold text-ink hover:border-brown"
            >
              預覽報價單
              {showQuote ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          </div>

          {result.notes.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-surface px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
              {result.notes.map((note, i) => (
                <li key={i}>• {note}</li>
              ))}
            </ul>
          )}

          {showQuote && (
            <pre className="max-w-full whitespace-pre-wrap break-all rounded-xl bg-surface px-3.5 py-3 font-sans text-xs leading-relaxed text-ink-body">
              {quoteText}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
