import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Plus,
  Trash2,
} from 'lucide-react';
import type { InnDataStore } from '../types/inn';
import {
  calculateTieredBoarding,
  formatQuoteText,
  type BookingBirdEntry,
  type SelectedCustomService,
} from '../utils/pricing';

interface BoardingCalculatorProps {
  dataStore: InnDataStore;
}

export function BoardingCalculator({ dataStore }: BoardingCalculatorProps) {
  const [checkInDate, setCheckInDate] = useState('2026-12-24');
  const [checkOutDate, setCheckOutDate] = useState('2026-12-31');
  const [bookingDate, setBookingDate] = useState('2026-12-15');
  const [birds, setBirds] = useState<BookingBirdEntry[]>([
    {
      id: 'bird-1',
      label: '鳥寶 1',
      tierId: dataStore.priceTiers[0]?.id ?? 'tier-300',
      cageMode: 'separate',
      cageGroup: '籠 1',
    },
  ]);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [selectedServices, setSelectedServices] = useState<SelectedCustomService[]>([]);
  const [showBreakdown, setShowBreakdown] = useState(true);
  const [copied, setCopied] = useState(false);

  const result = useMemo(
    () =>
      calculateTieredBoarding(
        {
          checkInDate,
          checkOutDate,
          bookingDate,
          birds,
          selectedTaskIds,
          selectedServices,
        },
        dataStore.priceTiers,
        dataStore.taskDiscounts,
        dataStore.customServices,
        dataStore.cnyConfig,
        dataStore.promotionConfig,
      ),
    [
      checkInDate,
      checkOutDate,
      bookingDate,
      birds,
      selectedTaskIds,
      selectedServices,
      dataStore.priceTiers,
      dataStore.taskDiscounts,
      dataStore.customServices,
      dataStore.cnyConfig,
      dataStore.promotionConfig,
    ],
  );

  const addBird = () => {
    const nextNum = birds.length + 1;
    setBirds((prev) => [
      ...prev,
      {
        id: `bird-${Date.now()}-${nextNum}`,
        label: `鳥寶 ${nextNum}`,
        tierId: dataStore.priceTiers[0]?.id ?? 'tier-300',
        cageMode: 'separate',
        cageGroup: `籠 ${nextNum}`,
      },
    ]);
  };

  const removeBird = (id: string) => {
    if (birds.length <= 1) return;
    setBirds((prev) => prev.filter((b) => b.id !== id));
  };

  const updateBird = (id: string, patch: Partial<BookingBirdEntry>) => {
    setBirds((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const toggleTask = (taskId: string) => {
    setSelectedTaskIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId],
    );
  };

  const getServiceQty = (serviceId: string) =>
    selectedServices.find((s) => s.serviceId === serviceId)?.quantity ?? 0;

  const setServiceQty = (serviceId: string, qty: number) => {
    const safeQty = Math.max(0, Math.floor(qty));
    setSelectedServices((prev) => {
      const rest = prev.filter((s) => s.serviceId !== serviceId);
      if (safeQty === 0) return rest;
      return [...rest, { serviceId, quantity: safeQty }];
    });
  };

  const handleCopyQuote = async () => {
    const text = formatQuoteText(result);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback textarea copy
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div className="space-y-6 rounded-2xl border border-[#28221B]/12 bg-white p-5 sm:p-6">
      {/* 1. Date & Booking Window */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[#4A4136]">
            入住日期
          </label>
          <input
            type="date"
            value={checkInDate}
            onChange={(e) => setCheckInDate(e.target.value)}
            className="w-full rounded-xl border border-[#28221B]/18 bg-[#FCF9F3] px-3 py-2 text-sm text-[#28221B] outline-none focus:border-[#B84A2A]"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[#4A4136]">
            退宿日期（同日進出算 1 晚）
          </label>
          <input
            type="date"
            value={checkOutDate}
            onChange={(e) => setCheckOutDate(e.target.value)}
            className="w-full rounded-xl border border-[#28221B]/18 bg-[#FCF9F3] px-3 py-2 text-sm text-[#28221B] outline-none focus:border-[#B84A2A]"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[#4A4136]">
            預計預約日期（春節早鳥判斷）
          </label>
          <input
            type="date"
            value={bookingDate}
            onChange={(e) => setBookingDate(e.target.value)}
            className="w-full rounded-xl border border-[#28221B]/18 bg-[#FCF9F3] px-3 py-2 text-sm text-[#28221B] outline-none focus:border-[#B84A2A]"
          />
        </div>
      </div>

      {/* 2. Multi-bird entries */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[#28221B]">住宿鳥寶清單</h4>
            <p className="text-xs text-[#6E6253]">
              可同時新增多隻鳥寶；同籠偶數隻（取最低價者）享半價，分籠每滿 3 隻享 95 折。
            </p>
          </div>
          <button
            type="button"
            onClick={addBird}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#28221B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3F352A]"
          >
            <Plus className="h-3.5 w-3.5" />
            新增鳥寶
          </button>
        </div>

        <div className="space-y-2.5">
          {birds.map((bird, idx) => (
            <div
              key={bird.id}
              className="grid gap-3 rounded-xl border border-[#28221B]/10 bg-[#FAF6EE] p-3.5 sm:grid-cols-12 sm:items-end"
            >
              <div className="sm:col-span-3">
                <label className="mb-1 block text-[11px] font-medium text-[#6B5F50]">
                  稱呼（選填）
                </label>
                <input
                  type="text"
                  value={bird.label ?? ''}
                  onChange={(e) => updateBird(bird.id, { label: e.target.value })}
                  placeholder={`鳥寶 ${idx + 1}`}
                  className="w-full rounded-lg border border-[#28221B]/15 bg-white px-2.5 py-1.5 text-sm text-[#28221B]"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="mb-1 block text-[11px] font-medium text-[#6B5F50]">
                  價位方案
                </label>
                <select
                  value={bird.tierId}
                  onChange={(e) =>
                    updateBird(bird.id, {
                      tierId: e.target.value as BookingBirdEntry['tierId'],
                    })
                  }
                  className="w-full rounded-lg border border-[#28221B]/15 bg-white px-2.5 py-1.5 text-sm text-[#28221B]"
                >
                  {dataStore.priceTiers.map((tier) => (
                    <option key={tier.id} value={tier.id}>
                      {tier.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-[#6B5F50]">
                  住宿方式
                </label>
                <select
                  value={bird.cageMode}
                  onChange={(e) =>
                    updateBird(bird.id, {
                      cageMode: e.target.value as 'separate' | 'same_cage',
                      cageGroup:
                        e.target.value === 'same_cage' ? '同籠 A' : `籠 ${idx + 1}`,
                    })
                  }
                  className="w-full rounded-lg border border-[#28221B]/15 bg-white px-2.5 py-1.5 text-sm text-[#28221B]"
                >
                  <option value="separate">分籠</option>
                  <option value="same_cage">同籠</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-[#6B5F50]">
                  籠位編號
                </label>
                <input
                  type="text"
                  value={bird.cageGroup}
                  disabled={bird.cageMode === 'separate'}
                  onChange={(e) => updateBird(bird.id, { cageGroup: e.target.value })}
                  className="w-full rounded-lg border border-[#28221B]/15 bg-white px-2.5 py-1.5 text-sm text-[#28221B] disabled:bg-[#EFE9DC] disabled:text-[#8E8272]"
                />
              </div>

              <div className="flex justify-end sm:col-span-1">
                <button
                  type="button"
                  onClick={() => removeBird(bird.id)}
                  disabled={birds.length <= 1}
                  aria-label="移除鳥寶"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#28221B]/12 bg-white text-[#7A6E5F] hover:border-[#B84A2A] hover:text-[#B84A2A] disabled:opacity-30"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Task Discounts (General mode only) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-[#28221B]">
            優惠任務加選（每項 -5%，與長住優惠加算，最低 75 折）
          </h4>
          {result.isCnyOrder && (
            <span className="rounded-lg bg-[#FCECE6] px-2.5 py-1 text-xs font-medium text-[#A43E20]">
              目前為春節檔期，任務優惠不適用
            </span>
          )}
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {dataStore.taskDiscounts
            .filter((t) => t.active)
            .map((task) => {
              const checked = selectedTaskIds.includes(task.id);
              return (
                <label
                  key={task.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                    result.isCnyOrder
                      ? 'cursor-not-allowed border-[#28221B]/8 bg-[#F4F0E8] opacity-55'
                      : checked
                        ? 'border-[#B84A2A] bg-[#FBF2EC]'
                        : 'border-[#28221B]/12 bg-white hover:bg-[#FAF6EE]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={result.isCnyOrder}
                    onChange={() => toggleTask(task.id)}
                    className="mt-0.5 h-4 w-4 accent-[#B84A2A]"
                  />
                  <div>
                    <p className="text-xs font-semibold text-[#28221B]">
                      {task.label}（-{task.percentOff}%）
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#6E6253]">{task.description}</p>
                  </div>
                </label>
              );
            })}
        </div>
      </div>

      {/* 4. Optional Custom Paid Services */}
      <div className="space-y-2.5">
        <h4 className="text-sm font-bold text-[#28221B]">加價客製化服務（選填）</h4>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {dataStore.customServices
            .filter((s) => s.active)
            .map((svc) => {
              const qty = getServiceQty(svc.id);
              return (
                <div
                  key={svc.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#28221B]/12 bg-[#FAF7F0] p-3"
                >
                  <div>
                    <p className="text-xs font-semibold text-[#28221B]">{svc.name}</p>
                    <p className="mt-0.5 text-[11px] text-[#6B5F50]">
                      ${svc.price} ／ {svc.unitLabel}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setServiceQty(svc.id, qty - 1)}
                      className="h-7 w-7 rounded-lg border border-[#28221B]/15 bg-white text-sm font-bold text-[#28221B]"
                    >
                      -
                    </button>
                    <span className="w-6 text-center text-xs font-semibold text-[#28221B]">
                      {qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => setServiceQty(svc.id, qty + 1)}
                      className="h-7 w-7 rounded-lg border border-[#28221B]/15 bg-white text-sm font-bold text-[#28221B]"
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      </div>

      {/* 5. Result Card */}
      {!result.valid ? (
        <div className="rounded-xl border border-[#C95C3A]/35 bg-[#FDF1EC] p-4 text-sm text-[#9B3B1E]">
          {result.error}
        </div>
      ) : (
        <div className="space-y-4 rounded-2xl border border-[#B84A2A]/30 bg-[#FCF4EE] p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#7A5E4B]">
                共 {result.totalNights} 晚・{result.birdCount} 隻鳥寶
                {result.isCnyOrder ? `（含 ${result.cnyPeakNights} 晚春節尖峰日）` : ''}
              </p>
              <p className="mt-1 text-3xl font-extrabold tracking-tight text-[#B84A2A]">
                NT$ {result.finalRoundedTotal.toLocaleString()}
              </p>
              <p className="mt-0.5 text-[11px] text-[#7A6A5B]">
                已合計後四捨五入至十位數（調整 {result.roundingAdjustment >= 0 ? '+' : ''}
                {result.roundingAdjustment} 元）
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
                className="inline-flex items-center gap-1 rounded-xl border border-[#28221B]/15 bg-white px-3 py-2.5 text-xs font-semibold text-[#28221B]"
              >
                明細
                {showBreakdown ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {result.summaryNotes.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-white/80 px-3.5 py-2.5 text-xs text-[#6B5443]">
              {result.summaryNotes.map((note, idx) => (
                <li key={idx}>• {note}</li>
              ))}
            </ul>
          )}

          {showBreakdown && (
            <div className="space-y-3 border-t border-[#B84A2A]/15 pt-4 text-xs">
              <div className="space-y-2">
                {result.birdLines.map((line) => (
                  <div
                    key={line.birdId}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-xl bg-white px-3.5 py-2.5"
                  >
                    <div>
                      <p className="font-semibold text-[#28221B]">
                        {line.label}｜{line.tierLabel}（
                        {line.cageMode === 'same_cage' ? `同籠・${line.cageGroup}` : '分籠'}）
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#6E6253]">
                        原價 ${line.preDiscountTotal}
                        {line.discountLabels.length > 0
                          ? `｜套用：${line.discountLabels.join(' ＋ ')}`
                          : '｜無額外折扣'}
                      </p>
                    </div>
                    <p className="font-bold text-[#28221B]">
                      ${line.finalBirdTotal.toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>

              {result.serviceLines.length > 0 && (
                <div className="space-y-1.5 rounded-xl bg-white px-3.5 py-2.5">
                  <p className="font-semibold text-[#28221B]">加價客製化服務</p>
                  {result.serviceLines.map((svc) => (
                    <div key={svc.serviceId} className="flex justify-between text-[#5A4F42]">
                      <span>
                        {svc.name}（${svc.unitPrice} × {svc.quantity}
                        {svc.multiplier > 1 ? ` × ${svc.multiplier} 晚` : ''}，{svc.unitLabel}）
                      </span>
                      <span className="font-semibold">${svc.subtotal.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid gap-1 rounded-xl bg-white px-3.5 py-2.5 text-[#4A4136]">
                <div className="flex justify-between">
                  <span>住宿原價（含春節尖峰加價）</span>
                  <span>${result.grossAccommodationTotal.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-[#B84A2A]">
                  <span>住宿優惠折抵</span>
                  <span>-${result.totalAccommodationDiscount.toLocaleString()}</span>
                </div>
                {result.customServicesTotal > 0 && (
                  <div className="flex justify-between">
                    <span>加價客製化服務合計</span>
                    <span>${result.customServicesTotal.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#28221B]/10 pt-1.5 font-bold text-[#28221B]">
                  <span>最終預估金額（四捨五入至十位數）</span>
                  <span>NT$ {result.finalRoundedTotal.toLocaleString()}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
