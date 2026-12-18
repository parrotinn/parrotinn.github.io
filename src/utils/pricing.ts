import type {
  BirdPriceTier,
  CnyConfig,
  CustomServiceOption,
  PromotionConfig,
  ServiceBillingUnit,
  TaskDiscountOption,
} from '../types/inn';

export interface BookingBirdEntry {
  id: string;
  label?: string;
  tierId: BirdPriceTier['id'];
  cageMode: 'separate' | 'same_cage';
  cageGroup: string; // Birds with the same cageGroup share a cage when cageMode === 'same_cage'
}

export interface SelectedCustomService {
  serviceId: string;
  quantity: number;
}

export interface TieredBoardingInput {
  checkInDate: string; // YYYY-MM-DD
  checkOutDate: string; // YYYY-MM-DD (same day = 1 night)
  bookingDate?: string; // YYYY-MM-DD (used for CNY early bird check)
  birds: BookingBirdEntry[];
  selectedTaskIds: string[];
  selectedServices: SelectedCustomService[];
}

export interface BirdLineBreakdown {
  birdId: string;
  label: string;
  tierLabel: string;
  cageMode: 'separate' | 'same_cage';
  cageGroup: string;
  baseRatePerNight: number;
  cnySurchargePerNight: number;
  regularNights: number;
  cnyNights: number;
  preDiscountTotal: number;
  isSameCageHalfPrice: boolean;
  discountPercent: number;
  discountLabels: string[];
  discountAmount: number;
  finalBirdTotal: number;
}

export interface ServiceLineBreakdown {
  serviceId: string;
  name: string;
  unit: ServiceBillingUnit;
  unitLabel: string;
  unitPrice: number;
  quantity: number;
  multiplier: number; // nights for per_unit_day, 1 otherwise
  subtotal: number;
}

export interface TieredBoardingResult {
  valid: boolean;
  error?: string;
  checkInDate: string;
  checkOutDate: string;
  totalNights: number;
  cnyPeakNights: number;
  isCnyOrder: boolean;
  earlyBirdApplied: boolean;
  birdCount: number;
  baseAccommodationTotal: number;
  cnySurchargeTotal: number;
  grossAccommodationTotal: number;
  totalAccommodationDiscount: number;
  netAccommodationTotal: number;
  customServicesTotal: number;
  rawOrderTotal: number;
  roundingAdjustment: number;
  finalRoundedTotal: number; // rounded to nearest 10
  birdLines: BirdLineBreakdown[];
  serviceLines: ServiceLineBreakdown[];
  summaryNotes: string[];
}

/**
 * Safely parses YYYY-MM-DD into a UTC timestamp at midnight.
 */
function parseIsoUtc(isoDate: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(date.getTime())) return null;
  return date.getTime();
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const ts = parseIsoUtc(isoDate);
  if (ts == null) return isoDate;
  const d = new Date(ts);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Returns the list of stay nights (ISO YYYY-MM-DD) for checkIn -> checkOut.
 * Same-day check-in and check-out strictly counts as 1 night.
 */
export function getStayNightDates(checkInDate: string, checkOutDate: string): string[] {
  const startTs = parseIsoUtc(checkInDate);
  const endTs = parseIsoUtc(checkOutDate);
  if (startTs == null || endTs == null || endTs < startTs) return [];
  const diffDays = Math.round((endTs - startTs) / 86_400_000);
  const nights = diffDays === 0 ? 1 : diffDays;
  const dates: string[] = [];
  for (let i = 0; i < nights; i++) {
    dates.push(addDaysToIsoDate(checkInDate, i));
  }
  return dates;
}

/**
 * Finds the single highest matching stay-length discount tier.
 */
function getBestLengthTier(
  nights: number,
  tiers: { minNights: number; percentOff: number; label: string }[],
): { percentOff: number; label: string } | null {
  let best: { minNights: number; percentOff: number; label: string } | null = null;
  for (const tier of tiers) {
    if (nights >= tier.minNights && (!best || tier.percentOff > best.percentOff)) {
      best = tier;
    }
  }
  return best ? { percentOff: best.percentOff, label: best.label } : null;
}

/**
 * Rounds an amount to the nearest 10 NTD.
 */
export function roundToNearestTen(amount: number): number {
  return Math.round(amount / 10) * 10;
}

/**
 * PRD V3.0 Chapter 6 Pricing Engine:
 * - Priced by 4 bird price tiers (300 / 350 / 450 / 550)
 * - Same-day check-in/out counts as 1 night
 * - 2027 CNY peak nights (2027-02-05..2027-02-09) add +50/bird/night BEFORE discounts
 * - Same-cage: every even bird (2nd, 4th, 6th...) in a cage group gets 50% off (lowest priced first); half-price birds do NOT stack other discounts
 * - Separate-cage: every full group of 3 eligible birds gets 5% off (no escalating beyond 95折)
 * - General mode: additive stacking of stay-length tier (highest only) + task discounts (+5% each) + separate-cage 95折, capped at 75折 floor (max 25% off)
 * - CNY mode: isolated early bird (<= 2027-01-04, 5% off) + CNY stay-length (8+ 5%, 14+ 10%, 28+ 15%), additive, capped at 75折 floor; replaces general task/multi-bird/length discounts
 * - Custom services billed by exact unit (per_unit_day / per_cage_time / per_bird_time)
 * - Final rounding: sum everything first, THEN round final order total to nearest 10 元
 */
export function calculateTieredBoarding(
  input: TieredBoardingInput,
  priceTiers: BirdPriceTier[],
  taskOptions: TaskDiscountOption[],
  customServices: CustomServiceOption[],
  cnyConfig: CnyConfig,
  promotionConfig: PromotionConfig,
): TieredBoardingResult {
  const nightDates = getStayNightDates(input.checkInDate, input.checkOutDate);
  if (nightDates.length === 0) {
    return {
      valid: false,
      error: '退宿日期不可早於入住日期，請重新選擇日期。',
      checkInDate: input.checkInDate,
      checkOutDate: input.checkOutDate,
      totalNights: 0,
      cnyPeakNights: 0,
      isCnyOrder: false,
      earlyBirdApplied: false,
      birdCount: input.birds.length,
      baseAccommodationTotal: 0,
      cnySurchargeTotal: 0,
      grossAccommodationTotal: 0,
      totalAccommodationDiscount: 0,
      netAccommodationTotal: 0,
      customServicesTotal: 0,
      rawOrderTotal: 0,
      roundingAdjustment: 0,
      finalRoundedTotal: 0,
      birdLines: [],
      serviceLines: [],
      summaryNotes: [],
    };
  }

  if (input.birds.length === 0) {
    return {
      valid: false,
      error: '請至少新增 1 隻住宿鳥寶。',
      checkInDate: input.checkInDate,
      checkOutDate: input.checkOutDate,
      totalNights: nightDates.length,
      cnyPeakNights: 0,
      isCnyOrder: false,
      earlyBirdApplied: false,
      birdCount: 0,
      baseAccommodationTotal: 0,
      cnySurchargeTotal: 0,
      grossAccommodationTotal: 0,
      totalAccommodationDiscount: 0,
      netAccommodationTotal: 0,
      customServicesTotal: 0,
      rawOrderTotal: 0,
      roundingAdjustment: 0,
      finalRoundedTotal: 0,
      birdLines: [],
      serviceLines: [],
      summaryNotes: [],
    };
  }

  const tierMap = new Map(priceTiers.map((t) => [t.id, t]));
  const totalNights = nightDates.length;

  // Count how many stay nights fall inside CNY peak surcharge window (2027-02-05 .. 2027-02-09)
  const cnyPeakNights = nightDates.filter(
    (d) => d >= cnyConfig.peakSurchargeStart && d <= cnyConfig.peakSurchargeEnd,
  ).length;
  const regularNights = totalNights - cnyPeakNights;
  const isCnyOrder = cnyPeakNights > 0;

  const earlyBirdApplied =
    isCnyOrder &&
    Boolean(input.bookingDate) &&
    (input.bookingDate as string) <= cnyConfig.earlyBirdDeadline;

  // Determine which birds are marked same-cage half-price (lowest price first per cageGroup)
  const sameCageHalfPriceIds = new Set<string>();
  const cageGroups = new Map<string, { bird: BookingBirdEntry; nightlyRate: number }[]>();

  for (const bird of input.birds) {
    if (bird.cageMode === 'same_cage') {
      const tier = tierMap.get(bird.tierId);
      const rate = tier?.nightlyRate ?? 300;
      const key = bird.cageGroup.trim() || 'default-cage';
      const list = cageGroups.get(key) ?? [];
      list.push({ bird, nightlyRate: rate });
      cageGroups.set(key, list);
    }
  }

  for (const groupBirds of cageGroups.values()) {
    // Lowest price birds receive the half-price discount
    groupBirds.sort((a, b) => a.nightlyRate - b.nightlyRate);
    const halfCount = Math.floor(groupBirds.length / 2);
    for (let i = 0; i < halfCount; i++) {
      sameCageHalfPriceIds.add(groupBirds[i].bird.id);
    }
  }

  // Separate-cage multi-bird discount: every full group of 3 eligible birds gets 5% off (no stacking beyond 95折)
  const separateEligibleIds = new Set<string>();
  if (!isCnyOrder) {
    const separateBirds = input.birds.filter((b) => b.cageMode === 'separate');
    const qualifiedCount =
      Math.floor(separateBirds.length / promotionConfig.separateCageGroupSize) *
      promotionConfig.separateCageGroupSize;
    for (let i = 0; i < qualifiedCount; i++) {
      separateEligibleIds.add(separateBirds[i].id);
    }
  }

  // Compute order-level additive discounts
  const generalLengthTier = !isCnyOrder
    ? getBestLengthTier(totalNights, promotionConfig.generalLengthTiers)
    : null;
  const cnyLengthTier = isCnyOrder
    ? getBestLengthTier(totalNights, promotionConfig.cnyLengthTiers)
    : null;

  const activeSelectedTasks = !isCnyOrder
    ? taskOptions.filter((t) => t.active && input.selectedTaskIds.includes(t.id))
    : [];

  const summaryNotes: string[] = [];
  if (isCnyOrder) {
    summaryNotes.push(
      `住宿期間含 ${cnyPeakNights} 晚春節尖峰日（+${cnyConfig.peakSurchargePerBirdNight} 元／隻／晚，先加價後計算折扣）。`,
    );
    summaryNotes.push('春節優惠與一般任務、分籠多隻及一般天數優惠分開計算，不混用疊加。');
  }
  if (sameCageHalfPriceIds.size > 0) {
    summaryNotes.push('同籠偶數隻（取最低價者）享半價優惠，且半價鳥不另疊加其他折扣。');
  }

  const birdLines: BirdLineBreakdown[] = [];
  let baseAccommodationTotal = 0;
  let cnySurchargeTotal = 0;
  let totalAccommodationDiscount = 0;

  for (let idx = 0; idx < input.birds.length; idx++) {
    const bird = input.birds[idx];
    const tier = tierMap.get(bird.tierId) ?? priceTiers[0];
    const baseRatePerNight = tier.nightlyRate;
    const birdBaseTotal = baseRatePerNight * totalNights;
    const birdCnyTotal = cnyPeakNights * cnyConfig.peakSurchargePerBirdNight;
    const preDiscountTotal = birdBaseTotal + birdCnyTotal;

    const isSameCageHalfPrice = sameCageHalfPriceIds.has(bird.id);
    const discountLabels: string[] = [];
    let rawPercentOff = 0;

    if (isSameCageHalfPrice) {
      rawPercentOff = 50;
      discountLabels.push('同籠偶數隻半價（不另疊加）');
    } else if (isCnyOrder) {
      if (earlyBirdApplied) {
        rawPercentOff += cnyConfig.earlyBirdPercentOff;
        discountLabels.push(`春節早鳥 -${cnyConfig.earlyBirdPercentOff}%`);
      }
      if (cnyLengthTier) {
        rawPercentOff += cnyLengthTier.percentOff;
        discountLabels.push(`春節${cnyLengthTier.label} -${cnyLengthTier.percentOff}%`);
      }
      if (rawPercentOff > promotionConfig.maxDiscountPercentCap) {
        rawPercentOff = promotionConfig.maxDiscountPercentCap;
        discountLabels.push(`優惠上限 75 折（最高折 -${promotionConfig.maxDiscountPercentCap}%）`);
      }
    } else {
      if (separateEligibleIds.has(bird.id)) {
        rawPercentOff += promotionConfig.separateCagePercentOff;
        discountLabels.push(`分籠滿 3 隻 -${promotionConfig.separateCagePercentOff}%`);
      }
      if (generalLengthTier) {
        rawPercentOff += generalLengthTier.percentOff;
        discountLabels.push(`${generalLengthTier.label} -${generalLengthTier.percentOff}%`);
      }
      for (const task of activeSelectedTasks) {
        rawPercentOff += task.percentOff;
        discountLabels.push(`${task.label} -${task.percentOff}%`);
      }
      if (rawPercentOff > promotionConfig.maxDiscountPercentCap) {
        rawPercentOff = promotionConfig.maxDiscountPercentCap;
        discountLabels.push(`優惠上限 75 折（最高折 -${promotionConfig.maxDiscountPercentCap}%）`);
      }
    }

    const discountAmount = Math.round(preDiscountTotal * (rawPercentOff / 100));
    const finalBirdTotal = preDiscountTotal - discountAmount;

    baseAccommodationTotal += birdBaseTotal;
    cnySurchargeTotal += birdCnyTotal;
    totalAccommodationDiscount += discountAmount;

    birdLines.push({
      birdId: bird.id,
      label: bird.label?.trim() || `鳥寶 ${idx + 1}`,
      tierLabel: tier.label,
      cageMode: bird.cageMode,
      cageGroup: bird.cageGroup,
      baseRatePerNight,
      cnySurchargePerNight: cnyConfig.peakSurchargePerBirdNight,
      regularNights,
      cnyNights: cnyPeakNights,
      preDiscountTotal,
      isSameCageHalfPrice,
      discountPercent: rawPercentOff,
      discountLabels,
      discountAmount,
      finalBirdTotal,
    });
  }

  const grossAccommodationTotal = baseAccommodationTotal + cnySurchargeTotal;
  const netAccommodationTotal = grossAccommodationTotal - totalAccommodationDiscount;

  // Custom services billed by exact unit
  const serviceMap = new Map(customServices.map((s) => [s.id, s]));
  const serviceLines: ServiceLineBreakdown[] = [];
  let customServicesTotal = 0;

  for (const sel of input.selectedServices) {
    if (sel.quantity <= 0) continue;
    const svc = serviceMap.get(sel.serviceId);
    if (!svc || !svc.active) continue;
    const multiplier = svc.unit === 'per_unit_day' ? totalNights : 1;
    const subtotal = svc.price * sel.quantity * multiplier;
    customServicesTotal += subtotal;
    serviceLines.push({
      serviceId: svc.id,
      name: svc.name,
      unit: svc.unit,
      unitLabel: svc.unitLabel,
      unitPrice: svc.price,
      quantity: sel.quantity,
      multiplier,
      subtotal,
    });
  }

  const rawOrderTotal = netAccommodationTotal + customServicesTotal;
  const finalRoundedTotal = roundToNearestTen(rawOrderTotal);
  const roundingAdjustment = finalRoundedTotal - rawOrderTotal;

  return {
    valid: true,
    checkInDate: input.checkInDate,
    checkOutDate: input.checkOutDate,
    totalNights,
    cnyPeakNights,
    isCnyOrder,
    earlyBirdApplied,
    birdCount: input.birds.length,
    baseAccommodationTotal,
    cnySurchargeTotal,
    grossAccommodationTotal,
    totalAccommodationDiscount,
    netAccommodationTotal,
    customServicesTotal,
    rawOrderTotal,
    roundingAdjustment,
    finalRoundedTotal,
    birdLines,
    serviceLines,
    summaryNotes,
  };
}

/**
 * Formats a shareable plain-text quote summary for customers to copy & send.
 */
export function formatQuoteText(result: TieredBoardingResult): string {
  if (!result.valid) return '';
  const lines: string[] = [
    '【鸚鵡客棧 Parrot Inn 住宿試算明細】',
    `入住／退宿：${result.checkInDate} → ${result.checkOutDate}（共 ${result.totalNights} 晚）`,
    `鳥寶數量：${result.birdCount} 隻${result.isCnyOrder ? `（含 ${result.cnyPeakNights} 晚春節尖峰日）` : ''}`,
    '---',
  ];

  for (const bird of result.birdLines) {
    const modeText = bird.cageMode === 'same_cage' ? `同籠(${bird.cageGroup})` : '分籠';
    const discText =
      bird.discountPercent > 0 ? `｜折扣 -${bird.discountPercent}% (-$${bird.discountAmount})` : '';
    lines.push(
      `• ${bird.label}｜${bird.tierLabel}｜${modeText}：原價 $${bird.preDiscountTotal}${discText} → $${bird.finalBirdTotal}`,
    );
  }

  if (result.serviceLines.length > 0) {
    lines.push('--- 加購與客製服務 ---');
    for (const svc of result.serviceLines) {
      const mult = svc.multiplier > 1 ? ` × ${svc.multiplier} 晚` : '';
      lines.push(`• ${svc.name}（${svc.unitLabel}）：$${svc.unitPrice} × ${svc.quantity}${mult} = $${svc.subtotal}`);
    }
  }

  lines.push('---');
  lines.push(`住宿原價合計：$${result.grossAccommodationTotal}`);
  lines.push(`優惠折抵合計：-$${result.totalAccommodationDiscount}`);
  if (result.customServicesTotal > 0) {
    lines.push(`客製服務合計：$${result.customServicesTotal}`);
  }
  lines.push(`未四捨五入小計：$${result.rawOrderTotal}`);
  lines.push(`四捨五入至十位數最終金額：$${result.finalRoundedTotal.toLocaleString()}`);
  lines.push('（實際金額與檔期以官方確認為準）');
  return lines.join('\n');
}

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
