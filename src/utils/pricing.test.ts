import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToIsoDate,
  calculateTieredBoarding,
  classifySwipeGesture,
  getCircularObjectIndex,
  getStayNightDates,
  roundToNearestTen,
} from './pricing';
import type {
  BirdPriceTier,
  CnyConfig,
  CustomServiceOption,
  PromotionConfig,
  TaskDiscountOption,
} from '../types/inn';

const tiers: BirdPriceTier[] = [
  { id: 'tier-300', label: '價位 A（300 元／晚）', nightlyRate: 300, description: '', internalSpeciesMapping: [] },
  { id: 'tier-350', label: '價位 B（350 元／晚）', nightlyRate: 350, description: '', internalSpeciesMapping: [] },
  { id: 'tier-450', label: '價位 C（450 元／晚）', nightlyRate: 450, description: '', internalSpeciesMapping: [] },
  { id: 'tier-550', label: '價位 D（550 元／晚）', nightlyRate: 550, description: '', internalSpeciesMapping: [] },
];

const tasks: TaskDiscountOption[] = [
  { id: 't1', label: '任務一', description: '', percentOff: 5, active: true },
  { id: 't2', label: '任務二', description: '', percentOff: 5, active: true },
  { id: 't3', label: '任務三', description: '', percentOff: 5, active: true },
  { id: 't4', label: '任務四', description: '', percentOff: 5, active: true },
  { id: 't5', label: '任務五', description: '', percentOff: 5, active: true },
];

const services: CustomServiceOption[] = [
  {
    id: 'svc-day',
    name: '加溫燈租借',
    category: '加價客製化',
    price: 30,
    unit: 'per_unit_day',
    unitLabel: '每台每日',
    description: '',
    active: true,
  },
  {
    id: 'svc-cage',
    name: '消毒加強',
    category: '加價客製化',
    price: 80,
    unit: 'per_cage_time',
    unitLabel: '每籠每次',
    description: '',
    active: true,
  },
  {
    id: 'svc-bird',
    name: '剪趾／修喙',
    category: '加價客製化',
    price: 100,
    unit: 'per_bird_time',
    unitLabel: '每隻每次',
    description: '',
    active: true,
  },
];

const cnyConfig: CnyConfig = {
  year: 2027,
  peakSurchargeStart: '2027-02-05',
  peakSurchargeEnd: '2027-02-09',
  peakSurchargePerBirdNight: 50,
  eligibleCheckInStart: '2027-02-04',
  eligibleCheckOutEnd: '2027-02-10',
  earlyBirdDeadline: '2027-01-04',
  earlyBirdPercentOff: 5,
};

const promoConfig: PromotionConfig = {
  generalLengthTiers: [
    { minNights: 7, percentOff: 5, label: '滿 7 晚 95 折' },
    { minNights: 14, percentOff: 10, label: '滿 14 晚 9 折' },
    { minNights: 28, percentOff: 15, label: '滿 28 晚 85 折' },
  ],
  cnyLengthTiers: [
    { minNights: 8, percentOff: 5, label: '滿 8 晚 95 折' },
    { minNights: 14, percentOff: 10, label: '滿 14 晚 9 折' },
    { minNights: 28, percentOff: 15, label: '滿 28 晚 85 折' },
  ],
  separateCageGroupSize: 3,
  separateCagePercentOff: 5,
  maxDiscountPercentCap: 25,
};

test('same-day check-in and check-out strictly counts as 1 night', () => {
  const nights = getStayNightDates('2026-12-20', '2026-12-20');
  assert.deepEqual(nights, ['2026-12-20']);
});

test('addDaysToIsoDate handles month and year boundaries', () => {
  assert.equal(addDaysToIsoDate('2026-12-30', 4), '2027-01-03');
});

test('roundToNearestTen rounds cleanly', () => {
  assert.equal(roundToNearestTen(1004), 1000);
  assert.equal(roundToNearestTen(1005), 1010);
  assert.equal(roundToNearestTen(4275), 4280);
});

test('additive stacking and 75折 floor cap work properly', () => {
  // 14 nights (10% off) + 4 tasks (20% off) = 30% -> capped at 25% (75折)
  const res = calculateTieredBoarding(
    {
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-15',
      birds: [{ id: 'b1', tierId: 'tier-450', cageMode: 'separate', cageGroup: '1' }],
      selectedTaskIds: ['t1', 't2', 't3', 't4'],
      selectedServices: [],
    },
    tiers,
    tasks,
    services,
    cnyConfig,
    promoConfig,
  );
  assert.equal(res.valid, true);
  assert.equal(res.totalNights, 14);
  assert.equal(res.baseAccommodationTotal, 6300); // 450 * 14
  assert.equal(res.birdLines[0].discountPercent, 25); // capped at 75折 floor
  assert.equal(res.finalRoundedTotal, 4730); // 6300 * 0.75 = 4725 -> rounds to 4730
});

test('same-cage even birds get half price (lowest rate first) and do NOT stack other discounts', () => {
  const res = calculateTieredBoarding(
    {
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-08', // 7 nights -> 5% length discount
      birds: [
        { id: 'b1', tierId: 'tier-550', cageMode: 'same_cage', cageGroup: '籠A' },
        { id: 'b2', tierId: 'tier-300', cageMode: 'same_cage', cageGroup: '籠A' },
      ],
      selectedTaskIds: ['t1', 't2'], // +10% tasks
      selectedServices: [],
    },
    tiers,
    tasks,
    services,
    cnyConfig,
    promoConfig,
  );
  const b550 = res.birdLines.find((b) => b.birdId === 'b1')!;
  const b300 = res.birdLines.find((b) => b.birdId === 'b2')!;
  assert.equal(b300.isSameCageHalfPrice, true);
  assert.equal(b300.discountPercent, 50); // no stacking
  assert.equal(b550.isSameCageHalfPrice, false);
  assert.equal(b550.discountPercent, 15); // additive 5% length + 10% tasks
});

test('separate-cage per-3 birds get 95折 without escalating past 95折', () => {
  const res = calculateTieredBoarding(
    {
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-03', // 2 nights
      birds: [
        { id: 'b1', tierId: 'tier-300', cageMode: 'separate', cageGroup: '1' },
        { id: 'b2', tierId: 'tier-300', cageMode: 'separate', cageGroup: '2' },
        { id: 'b3', tierId: 'tier-300', cageMode: 'separate', cageGroup: '3' },
        { id: 'b4', tierId: 'tier-300', cageMode: 'separate', cageGroup: '4' },
      ],
      selectedTaskIds: [],
      selectedServices: [],
    },
    tiers,
    tasks,
    services,
    cnyConfig,
    promoConfig,
  );
  const discounted = res.birdLines.filter((b) => b.discountPercent === 5);
  const full = res.birdLines.filter((b) => b.discountPercent === 0);
  assert.equal(discounted.length, 3);
  assert.equal(full.length, 1);
});

test('2027 CNY peak surcharge adds +50 BEFORE discount and isolates CNY discounts from tasks', () => {
  // 2027-02-04 to 2027-02-12 = 8 nights (5 peak nights: 02/05..02/09)
  // Base 550*8 = 4400 + CNY 50*5 = 250 -> pre-discount = 4650
  // CNY early bird (booking <= 2027-01-04) 5% + CNY 8 nights 5% = 10% additive
  // Tasks ignored in CNY mode!
  // 4650 - 465 = 4185 -> rounded to 10 = 4190
  const res = calculateTieredBoarding(
    {
      checkInDate: '2027-02-04',
      checkOutDate: '2027-02-12',
      bookingDate: '2027-01-02',
      birds: [{ id: 'b1', tierId: 'tier-550', cageMode: 'separate', cageGroup: '1' }],
      selectedTaskIds: ['t1', 't2', 't3'],
      selectedServices: [],
    },
    tiers,
    tasks,
    services,
    cnyConfig,
    promoConfig,
  );
  assert.equal(res.isCnyOrder, true);
  assert.equal(res.cnyPeakNights, 5);
  assert.equal(res.earlyBirdApplied, true);
  assert.equal(res.grossAccommodationTotal, 4650);
  assert.equal(res.birdLines[0].discountPercent, 10);
  assert.equal(res.finalRoundedTotal, 4190);
});

test('custom service fees bill strictly by unit and round final total to 10', () => {
  const res = calculateTieredBoarding(
    {
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-04', // 3 nights
      birds: [{ id: 'b1', tierId: 'tier-350', cageMode: 'separate', cageGroup: '1' }],
      selectedTaskIds: [],
      selectedServices: [
        { serviceId: 'svc-day', quantity: 2 }, // 30 * 2 * 3 = 180
        { serviceId: 'svc-cage', quantity: 1 }, // 80 * 1 = 80
        { serviceId: 'svc-bird', quantity: 1 }, // 100 * 1 = 100
      ],
    },
    tiers,
    tasks,
    services,
    cnyConfig,
    promoConfig,
  );
  assert.equal(res.baseAccommodationTotal, 1050);
  assert.equal(res.customServicesTotal, 360);
  assert.equal(res.finalRoundedTotal, 1410);
});

test('navigation helpers wrap cleanly and classify swipe correctly', () => {
  assert.equal(getCircularObjectIndex(0, -1, 8), 7);
  assert.equal(getCircularObjectIndex(7, 1, 8), 0);
  assert.equal(classifySwipeGesture(-90, 10), 'next');
  assert.equal(classifySwipeGesture(90, 10), 'prev');
  assert.equal(classifySwipeGesture(-40, 80), 'none');
});
