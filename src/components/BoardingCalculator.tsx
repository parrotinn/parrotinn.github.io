import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Minus, Plus, Trash2 } from 'lucide-react';
import type { InnDataStore } from '../types/inn';
import {
  calculateQuote,
  formatNum,
  formatQuoteText,
  pctToZhe,
  shortDate,
  type ManualReception,
  type QuoteInput,
  type QuoteService,
} from '../utils/pricing';
import {
  CAGE_CODES,
  QUOTE_SERVICES,
  QUOTE_TASKS,
  SPECIES_BY_ID,
  SPECIES_GROUPS,
} from '../utils/quoteData';

interface BoardingCalculatorProps {
  /** 保留介面相容；報價規則以 utils/quoteData.ts（店家報價 Skill）為準 */
  dataStore?: InnDataStore;
}

interface BirdRow {
  id: string;
  speciesId: string;
  /** '' = 分籠，其他為同籠代號 */
  cage: string;
}

interface ServiceState {
  count: number;
  daily: boolean;
  times: number;
}

type ReceptionChoice = 'none' | '0.5' | '1';

const inputCls =
  'block w-full min-w-0 rounded-xl border border-[#28221B]/18 bg-white px-3 py-2 text-sm text-[#28221B] outline-none focus:border-[#B84A2A]';
const smallSelectCls =
  'block w-full min-w-0 rounded-lg border border-[#28221B]/15 bg-white px-2.5 py-2 text-sm text-[#28221B] outline-none focus:border-[#B84A2A]';
// 日期欄位：手機（iOS Safari）預設沒有底色，強制白底與一致高度
// 入住日、離宿日：與「住宿鳥寶」卡片同樣的底色與邊框（#FAF6EE、#28221B/10）
const dateCls = `${inputCls.replace('bg-white', 'bg-[#FAF6EE]').replace('border-[#28221B]/18', 'border-[#28221B]/10')} appearance-none min-h-[42px] [color-scheme:light]`;
const labelCls = 'mb-1.5 block text-xs font-semibold text-[#4A4136]';
const sectionTitle = 'text-sm font-bold text-[#3D2B1F]';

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
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#28221B]/15 bg-white text-[#28221B] disabled:opacity-30"
        disabled={value <= min}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="w-6 text-center text-xs font-semibold text-[#28221B]">{value}</span>
      <button
        type="button"
        aria-label={`增加${label}`}
        onClick={() => onChange(value + 1)}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#28221B]/15 bg-white text-[#28221B]"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function BoardingCalculator(_props: BoardingCalculatorProps) {
  const [customer, setCustomer] = useState({ name: '', phone: '', area: '', reason: '' });
  const [checkin, setCheckin] = useState('2026-12-24');
  const [checkout, setCheckout] = useState('2026-12-31');
  const [selfCage, setSelfCage] = useState(false);
  // 早鳥優惠預設關閉，顧客確認已在 1/4 前預約並付清才勾選
  const [earlyBird, setEarlyBird] = useState(false);
  const [birds, setBirds] = useState<BirdRow[]>([{ id: 'bird-1', speciesId: 'quaker', cage: '' }]);
  const [taskIds, setTaskIds] = useState<string[]>([]);
  const [services, setServices] = useState<Record<string, ServiceState>>({});
  const [nail, setNail] = useState({ count: 0, amount: 350 });
  const [reception, setReception] = useState<{ checkin: ReceptionChoice; checkout: ReceptionChoice }>({
    checkin: 'none',
    checkout: 'none',
  });
  const [showBreakdown, setShowBreakdown] = useState(true);
  const [showQuote, setShowQuote] = useState(false);
  const [copied, setCopied] = useState(false);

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
    const manual: ManualReception[] = [];
    if (reception.checkin !== 'none') {
      manual.push({ date: checkin, fraction: reception.checkin === '0.5' ? 0.5 : 1 });
    }
    if (reception.checkout !== 'none') {
      manual.push({ date: checkout, fraction: reception.checkout === '0.5' ? 0.5 : 1 });
    }
    return {
      checkin,
      checkout,
      selfCage,
      tasks: taskIds.length,
      earlyBirdPaid: earlyBird,
      birds: birds.map((b) => {
        const s = SPECIES_BY_ID[b.speciesId];
        return { name: s.name, price: s.price, ...(b.cage ? { cage: b.cage } : {}) };
      }),
      services: svc,
      manualReception: manual,
    };
  }, [checkin, checkout, selfCage, earlyBird, birds, taskIds, services, nail, reception]);

  const result = useMemo(() => calculateQuote(quoteInput), [quoteInput]);

  const quoteText = useMemo(() => {
    if (!result.ok) return '';
    return formatQuoteText(quoteInput, result, {
      customer,
      taskLabels: QUOTE_TASKS.filter((t) => taskIds.includes(t.id)).map((t) => t.quoteLabel),
    });
  }, [quoteInput, result, customer, taskIds]);

  const lonelyCages = useMemo(() => {
    const counts = new Map<string, number>();
    birds.forEach((b) => b.cage && counts.set(b.cage, (counts.get(b.cage) ?? 0) + 1));
    return [...counts.entries()].filter(([, n]) => n === 1).map(([c]) => c);
  }, [birds]);

  const addBird = () =>
    setBirds((prev) => [
      ...prev,
      { id: `bird-${Date.now()}-${prev.length}`, speciesId: prev[prev.length - 1]?.speciesId ?? 'quaker', cage: '' },
    ]);
  const removeBird = (id: string) => setBirds((prev) => (prev.length <= 1 ? prev : prev.filter((b) => b.id !== id)));
  const updateBird = (id: string, patch: Partial<BirdRow>) =>
    setBirds((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  const toggleTask = (id: string) =>
    setTaskIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const getService = (id: string): ServiceState => services[id] ?? { count: 0, daily: false, times: 1 };
  const patchService = (id: string, patch: Partial<ServiceState>) =>
    setServices((prev) => ({ ...prev, [id]: { ...getService(id), ...patch } }));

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
    window.setTimeout(() => setCopied(false), 2200);
  };

  const customerFields: { key: keyof typeof customer; label: string; placeholder: string; type?: string }[] = [
    { key: 'name', label: '顧客姓名', placeholder: '例如：劉先生' },
    { key: 'phone', label: '顧客電話', placeholder: '例如：0912345678', type: 'tel' },
    { key: 'area', label: '居住地區', placeholder: '例如：桃園市桃園區' },
    { key: 'reason', label: '住宿原因', placeholder: '例如：出國旅遊' },
  ];

  return (
    <div className="min-w-0 space-y-6 rounded-2xl border border-[#28221B]/12 bg-white p-4 sm:p-6">
      {/* 1. 顧客資料 */}
      <section className="space-y-2.5">
        <h4 className={sectionTitle}>
          顧客資料<span className="ml-1 text-xs font-normal text-[#6E6253]">（選填，空白會寫「未填入」）</span>
        </h4>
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
      </section>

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
        <p className="text-[11px] leading-relaxed text-[#6E6253]">
          晚數＝離宿日減入住日（離宿當天白天不收費），當日入住當日離宿算 1 晚。2027 過年 2/5–2/9
          晚每隻每晚加 50 元；使用店內鳥籠需 2/4（含）前入住、2/10（含）後離宿。
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          <label
            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${
              earlyBird ? 'border-[#B84A2A] bg-[#FBF2EC]' : 'border-[#28221B]/12 bg-white'
            }`}
          >
            <input
              type="checkbox"
              checked={earlyBird}
              onChange={(e) => setEarlyBird(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#B84A2A]"
            />
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-[#28221B]">早鳥優惠</span>
              <span className="mt-0.5 block text-[11px] text-[#6E6253]">
                1/4 前預約並付清，住宿涵蓋 2/4–2/10 享 95 折。
              </span>
            </span>
          </label>
          <label
            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${
              selfCage ? 'border-[#B84A2A] bg-[#FBF2EC]' : 'border-[#28221B]/12 bg-white'
            }`}
          >
            <input
              type="checkbox"
              checked={selfCage}
              onChange={(e) => setSelfCage(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#B84A2A]"
            />
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-[#28221B]">自備鳥籠</span>
              <span className="mt-0.5 block text-[11px] text-[#6E6253]">
                不受過年入住／離宿日期限制，沒有額外折扣，過年中一樣加 50 元。
              </span>
            </span>
          </label>
        </div>
      </section>

      {/* 3. 鳥寶清單 */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h4 className={sectionTitle}>住宿鳥寶</h4>
            <p className="text-[11px] text-[#6E6253]">
              同籠的鳥選同一個代號，兩隻一組最便宜那隻半價；沒選同籠一律分籠。
            </p>
          </div>
          <button
            type="button"
            onClick={addBird}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#3D2B1F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2A1E15]"
          >
            <Plus className="h-3.5 w-3.5" />
            新增鳥寶
          </button>
        </div>

        <div className="space-y-2.5">
          {birds.map((bird, idx) => {
            const sp = SPECIES_BY_ID[bird.speciesId];
            return (
              <div
                key={bird.id}
                className="grid min-w-0 grid-cols-2 items-end gap-2.5 rounded-xl border border-[#28221B]/10 bg-[#FAF6EE] p-3"
              >
                <div className="min-w-0">
                  <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-[#6B5F50]">
                    <span>鳥寶 {idx + 1}・品種</span>
                    <span className="rounded-md bg-white px-1.5 py-0.5 font-semibold text-[#B84A2A]">
                      {sp.price} 元／晚
                    </span>
                  </label>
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
                  </select>
                </div>
                <div className="flex min-w-0 items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <label className="mb-1 block text-[11px] font-medium text-[#6B5F50]">籠位</label>
                    <select
                      value={bird.cage}
                      onChange={(e) => updateBird(bird.id, { cage: e.target.value })}
                      className={smallSelectCls}
                      aria-label={`鳥寶 ${idx + 1} 籠位`}
                    >
                      <option value="">分籠</option>
                      {CAGE_CODES.map((c) => (
                        <option key={c} value={c}>
                          同籠 {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeBird(bird.id)}
                    disabled={birds.length <= 1}
                    aria-label={`移除鳥寶 ${idx + 1}`}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#28221B]/12 bg-white text-[#7A6E5F] hover:border-[#B84A2A] hover:text-[#B84A2A] disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        {lonelyCages.length > 0 && (
          <p className="rounded-lg bg-[#FCECE6] px-3 py-2 text-[11px] text-[#A43E20]">
            同籠 {lonelyCages.join('、')} 只有 1 隻，會依分籠計算；同籠請至少選 2 隻同一代號。
          </p>
        )}
        <p className="text-[11px] leading-relaxed text-[#6E6253]">
          鳳頭鸚鵡依品種分 450／550 元；找不到品種或無法判斷時，請先洽詢店家確認價格。
        </p>
      </section>

      {/* 4. 任務 */}
      <section className="space-y-2.5">
        <h4 className={sectionTitle}>
          活動任務<span className="ml-1 text-xs font-normal text-[#6E6253]">（每完成一項折 5%，過年中不適用）</span>
        </h4>
        <div className="grid gap-2 sm:grid-cols-2">
          {QUOTE_TASKS.map((task) => {
            const checked = taskIds.includes(task.id);
            return (
              <label
                key={task.id}
                className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 transition-colors ${
                  checked ? 'border-[#B84A2A] bg-[#FBF2EC]' : 'border-[#28221B]/12 bg-white hover:bg-[#FAF6EE]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleTask(task.id)}
                  className="h-4 w-4 shrink-0 accent-[#B84A2A]"
                />
                <span className="min-w-0 text-xs font-semibold text-[#28221B]">{task.label}</span>
              </label>
            );
          })}
        </div>
      </section>

      {/* 5. 客製化服務 */}
      <section className="space-y-2.5">
        <h4 className={sectionTitle}>
          客製化服務<span className="ml-1 text-xs font-normal text-[#6E6253]">（選填，一律不打折）</span>
        </h4>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {QUOTE_SERVICES.map((opt) => {
            const st = getService(opt.id);
            const daily = opt.frequency === 'daily' || (opt.frequency === 'either' && st.daily);
            return (
              <div key={opt.id} className="min-w-0 space-y-2 rounded-xl border border-[#28221B]/12 bg-white p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#28221B]">{opt.name}</p>
                    <p className="mt-0.5 text-[11px] text-[#6B5F50]">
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
                    <span className="text-[10px] text-[#6B5F50]">{opt.countUnit}數</span>
                  </div>
                </div>
                {st.count > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#28221B]/8 pt-2 text-[11px] text-[#4A4136]">
                    {opt.frequency === 'either' && (
                      <select
                        value={st.daily ? 'daily' : 'times'}
                        onChange={(e) => patchService(opt.id, { daily: e.target.value === 'daily' })}
                        className="min-w-0 rounded-lg border border-[#28221B]/15 bg-white px-2 py-1 text-[11px]"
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

          <div className="min-w-0 space-y-2 rounded-xl border border-[#28221B]/12 bg-white p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#28221B]">指甲修剪</p>
                <p className="mt-0.5 text-[11px] text-[#6B5F50]">約 350 元／每隻，價格不固定（與逗號寵物醫院合作）</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                <Stepper value={nail.count} onChange={(v) => setNail((n) => ({ ...n, count: v }))} label="指甲修剪隻數" />
                <span className="text-[10px] text-[#6B5F50]">隻數</span>
              </div>
            </div>
            {nail.count > 0 && (
              <label className="flex items-center gap-2 border-t border-[#28221B]/8 pt-2 text-[11px] text-[#4A4136]">
                每隻預估金額
                <input
                  type="number"
                  min={0}
                  step={10}
                  inputMode="numeric"
                  value={nail.amount}
                  onChange={(e) => setNail((n) => ({ ...n, amount: Math.max(0, Number(e.target.value) || 0) }))}
                  className="w-24 min-w-0 rounded-lg border border-[#28221B]/15 bg-white px-2 py-1 text-xs"
                />
                元
              </label>
            )}
          </div>
        </div>
      </section>

      {/* 6. 人工接待 */}
      <section className="space-y-2.5">
        <h4 className={sectionTitle}>
          人工接待<span className="ml-1 text-xs font-normal text-[#6E6253]">（預設不使用，依當天價格計算、可參加折扣）</span>
        </h4>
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
      </section>

      {/* 7. 結果 */}
      {!result.ok ? (
        <div
          role="alert"
          className="rounded-xl border border-[#C95C3A]/35 bg-[#FDF1EC] p-4 text-sm font-medium leading-relaxed text-[#9B3B1E]"
        >
          {result.error}
        </div>
      ) : (
        <div className="min-w-0 space-y-4 rounded-2xl border border-[#B84A2A]/30 bg-[#FCF4EE] p-4 sm:p-5">
          <p className="text-xs font-medium text-[#7A5E4B]">
            共 {result.nights} 晚・{birds.length} 隻鳥寶
            {result.includesCny ? `（含 ${result.cnyNights} 晚過年中）` : ''}
          </p>

          <div className="grid gap-1.5 rounded-xl bg-white px-3.5 py-3 text-sm text-[#4A4136]">
            <div className="flex justify-between gap-3">
              <span>住宿原價</span>
              <span className="font-semibold">{result.fmt.listPrice}</span>
            </div>
            <div className="flex justify-between gap-3 text-[#B84A2A]">
              <span>優惠折抵</span>
              <span className="font-semibold">
                {result.discount >= 0 ? `-${result.fmt.discount}` : `+${formatNum(-result.discount)}`}
              </span>
            </div>
            <div className="flex items-end justify-between gap-3 border-t border-[#28221B]/10 pt-2">
              <span className="font-bold text-[#3D2B1F]">最終金額</span>
              <span className="text-3xl font-extrabold tracking-tight text-[#B84A2A]">
                NT$ {result.fmt.final}
              </span>
            </div>
            <p className="text-[11px] text-[#7A6A5B]">
              整筆訂單（住宿＋服務）合計 {result.fmt.totalBeforeRounding} 元，最後一次四捨五入至十位數。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyQuote}
              data-testid="copy-quote-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#B84A2A] px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[#9E3D21]"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? '已複製報價明細' : '複製報價明細'}
            </button>
            <button
              type="button"
              onClick={() => setShowBreakdown((v) => !v)}
              aria-expanded={showBreakdown}
              className="inline-flex items-center gap-1 rounded-xl border border-[#28221B]/15 bg-white px-3 py-2.5 text-xs font-semibold text-[#28221B]"
            >
              明細
              {showBreakdown ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setShowQuote((v) => !v)}
              aria-expanded={showQuote}
              className="inline-flex items-center gap-1 rounded-xl border border-[#28221B]/15 bg-white px-3 py-2.5 text-xs font-semibold text-[#28221B]"
            >
              預覽報價單
              {showQuote ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>

          {result.notes.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-white/80 px-3.5 py-2.5 text-xs leading-relaxed text-[#6B5443]">
              {result.notes.map((note, i) => (
                <li key={i}>• {note}</li>
              ))}
            </ul>
          )}

          {showBreakdown && (
            <div className="space-y-3 border-t border-[#B84A2A]/15 pt-4 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {result.includesCny && result.earlyBirdPct > 0 && (
                  <span className="rounded-lg bg-white px-2 py-1 text-[#4A4136]">過年早鳥 95折</span>
                )}
                {result.stayTierPct > 0 && (
                  <span className="rounded-lg bg-white px-2 py-1 text-[#4A4136]">
                    {result.includesCny ? '過年天數' : '住宿天數'} {pctToZhe(result.stayTierPct)}
                  </span>
                )}
                {result.taskPct > 0 && (
                  <span className="rounded-lg bg-white px-2 py-1 text-[#4A4136]">
                    任務 {taskIds.length} 項 -{result.taskPct}%
                  </span>
                )}
                {result.includesCny && (
                  <span className="rounded-lg bg-white px-2 py-1 text-[#4A4136]">
                    過年中加價後 {pctToZhe(100 - result.cnyFactorPct)}
                  </span>
                )}
              </div>

              <div className="space-y-1.5 rounded-xl bg-white px-3.5 py-2.5">
                <p className="font-semibold text-[#28221B]">每隻鳥寶{result.includesCny ? '（過年前後）' : ''}</p>
                {result.roles.map((role) => (
                  <div key={role.index} className="flex justify-between gap-3 text-[#5A4F42]">
                    <span className="min-w-0">
                      {role.index + 1}. {role.name} {role.price}
                      {birds[role.index]?.cage ? `（同籠 ${birds[role.index].cage}）` : ''}
                    </span>
                    <span className="shrink-0 text-right font-semibold">
                      {role.kind === 'odd'
                        ? '同籠單數・原價'
                        : role.kind === 'pair-full'
                          ? '同籠・原價'
                          : role.kind === 'pair-half'
                            ? '同籠・半價'
                            : role.kind === 'pair-equal'
                              ? '同籠・合併75折'
                              : `${pctToZhe(role.discountPct)}${role.multi ? '（含多鳥）' : ''}`}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5 rounded-xl bg-white px-3.5 py-2.5">
                <p className="font-semibold text-[#28221B]">住宿算式</p>
                <p className="break-all font-mono text-[11px] leading-relaxed text-[#4A4136]">{result.lodgingFormula}</p>
              </div>

              {result.serviceLines.length > 0 && (
                <div className="space-y-1.5 rounded-xl bg-white px-3.5 py-2.5">
                  <p className="font-semibold text-[#28221B]">客製化服務（不打折）</p>
                  {result.serviceLines.map((s, i) => (
                    <div key={i} className="flex justify-between gap-3 text-[#5A4F42]">
                      <span className="min-w-0 break-all">
                        {s.name}：<span className="font-mono text-[11px]">{s.expr}</span>
                      </span>
                      <span className="shrink-0 font-semibold">{formatNum(s.amount)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid gap-1 rounded-xl bg-white px-3.5 py-2.5 text-[#4A4136]">
                <div className="flex justify-between gap-3">
                  <span>住宿（折扣後）</span>
                  <span>{result.fmt.lodging}</span>
                </div>
                {result.servicesTotal > 0 && (
                  <div className="flex justify-between gap-3">
                    <span>客製化服務</span>
                    <span>{formatNum(result.servicesTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <span>合計（四捨五入前）</span>
                  <span>{result.fmt.totalBeforeRounding}</span>
                </div>
                <div className="flex justify-between gap-3 border-t border-[#28221B]/10 pt-1.5 font-bold text-[#28221B]">
                  <span>四捨五入後</span>
                  <span>{result.fmt.final}</span>
                </div>
              </div>
            </div>
          )}

          {showQuote && (
            <pre className="max-w-full whitespace-pre-wrap break-all rounded-xl bg-white px-3.5 py-3 font-sans text-[11px] leading-relaxed text-[#3D352C]">
              {quoteText}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
