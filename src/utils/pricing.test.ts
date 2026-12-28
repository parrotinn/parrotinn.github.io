import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToIsoDate,
  calculateQuote,
  classifySwipeGesture,
  countNights,
  formatQuoteText,
  getCircularObjectIndex,
  roundToNearestTen,
  simpleStayDiscount,
  stayTierPct,
  type QuoteInput,
  type QuoteSuccess,
} from './pricing';
import { SPECIES_GROUPS } from './quoteData';

function ok(input: QuoteInput): QuoteSuccess {
  const r = calculateQuote(input);
  if (!r.ok) throw new Error(`expected success, got error: ${r.error}`);
  return r;
}

// 以下預期值皆以 python3 鸚鵡計算機/calc.py 實際執行結果交叉比對

test('SKILL.md example: 7 nights + 2 tasks, same-cage equal pair ×0.75', () => {
  const input: QuoteInput = {
    checkin: '2026-12-24',
    checkout: '2026-12-31',
    tasks: 2,
    birds: [
      { name: '灰鸚鵡', price: 450 },
      { name: '小太陽', price: 350, cage: 'A' },
      { name: '小太陽', price: 350, cage: 'A' },
    ],
  };
  const r = ok(input);
  assert.equal(r.nights, 7);
  assert.equal(r.fullFormula, '450*(31-24)*0.85+350*2*(31-24)*0.75=6,352.5');
  assert.equal(r.listPrice, 8050);
  assert.equal(r.discount, 1700);
  assert.equal(r.final, 6350);

  const text = formatQuoteText(input, r, {
    customer: { name: '劉先生', phone: '0936-991-996', area: '桃園市桃園區', reason: '出國出差' },
    taskLabels: ['臉書打卡95折', '臉書分享貼文95折'],
  });
  assert.equal(
    text,
    [
      '【鸚鵡客棧 Parrot Inn 住宿報價明細】',
      '顧客姓名：劉先生',
      '顧客電話：0936991996',
      '居住地區：桃園市桃園區',
      '住宿原因：出國出差',
      '---',
      '住宿時間：12/24-12/31（共 7 晚）',
      '鳥寶品種及數量：灰鸚鵡450*1、小太陽350*2（同籠）',
      '---',
      '條件優惠：住宿滿7天95折、同籠第二隻半價（小太陽第二隻半價）',
      '活動優惠：臉書打卡95折、臉書分享貼文95折',
      '優惠條件：除兩隻小太陽合併75折外，其他鸚鵡享有85折優惠（優惠採用加法計算）',
      '---',
      '450*(31-24)*0.85+350*2*(31-24)*0.75=6,352.5',
      '四捨五入後住宿費用為6350元',
      '---',
      '住宿原價：8050',
      '優惠折抵：1700',
      '最終金額：6350',
      '（實際金額與活動優惠以官方確認為準）',
    ].join('\n'),
  );
});

test('blank customer fields become 未填入', () => {
  const input: QuoteInput = { checkin: '2026-12-01', checkout: '2026-12-02', birds: [{ name: '玄鳳', price: 350 }] };
  const text = formatQuoteText(input, ok(input));
  assert.match(text, /顧客姓名：未填入\n顧客電話：未填入\n居住地區：未填入\n住宿原因：未填入/);
});

test('nights: same day = 1 night; checkout before checkin is an error', () => {
  assert.equal(countNights('2026-12-20', '2026-12-20'), 1);
  assert.equal(countNights('2026-12-30', '2027-01-02'), 3);
  const r = ok({ checkin: '2026-12-20', checkout: '2026-12-20', tasks: 5, birds: [{ name: '鴨子', price: 550 }] });
  assert.equal(r.fullFormula, '550*(21-20)*0.75=412.5'); // 5 tasks = 25%, capped
  assert.equal(r.final, 410);
  const bad = calculateQuote({ checkin: '2026-12-24', checkout: '2026-12-20', birds: [{ name: '玄鳳', price: 350 }] });
  assert.deepEqual(bad, { ok: false, error: '檢測到錯誤，離宿日早於入住日。' });
});

test('stay tiers: normal 7/14/28, CNY 8/14/28', () => {
  assert.equal(stayTierPct(6, false), 0);
  assert.equal(stayTierPct(7, false), 5);
  assert.equal(stayTierPct(7, true), 0);
  assert.equal(stayTierPct(8, true), 5);
  assert.equal(stayTierPct(14, false), 10);
  assert.equal(stayTierPct(28, true), 15);
});

test('same-cage odd bird pays full price; cheapest of pair half price', () => {
  const r = ok({
    checkin: '2026-11-03',
    checkout: '2026-11-12',
    tasks: 1,
    birds: [
      { name: '玄鳳', price: 350, cage: 'A' },
      { name: '灰鸚鵡', price: 450, cage: 'A' },
      { name: '虎皮', price: 300, cage: 'A' },
      { name: '金剛', price: 550 },
    ],
  });
  assert.equal(r.fullFormula, '350*(12-3)+450*(12-3)+300*(12-3)*0.5+550*(12-3)*0.9=13,005');
  assert.equal(r.final, 13010);
  assert.equal(r.listPrice, 14850);
  assert.equal(r.roles[0].kind, 'pair-full');
  assert.equal(r.roles[1].kind, 'odd'); // 單數多出來的是排序後最貴的那隻（同 calc.py）
  assert.equal(r.roles[2].kind, 'pair-half');
});

test('multi-bird: each full group of 3 separate birds 95折, cheapest remainder excluded; cap 25%', () => {
  const r = ok({
    checkin: '2026-11-01',
    checkout: '2026-11-03',
    birds: [
      { name: '太平洋', price: 300 },
      { name: '灰鸚鵡', price: 450 },
      { name: '白鳳頭', price: 550 },
      { name: '玄鳳', price: 350 },
    ],
  });
  assert.deepEqual(
    r.roles.map((x) => x.discountPct),
    [0, 5, 5, 5],
  );
  const capped = ok({
    checkin: '2026-10-01',
    checkout: '2026-10-16',
    tasks: 3,
    birds: [
      { name: '太平洋', price: 300 },
      { name: '灰鸚鵡', price: 450 },
      { name: '白鳳頭', price: 550 },
      { name: '玄鳳', price: 350 },
      { name: '虎皮', price: 300 },
    ],
  });
  assert.equal(capped.final, 21940);
  assert.equal(capped.discount, 7310);
});

test('CNY covering stay: +50 before discount, early bird + CNY tier, same-cage not applied during CNY', () => {
  const r = ok({
    checkin: '2027-01-30',
    checkout: '2027-02-14',
    tasks: 2,
    birds: [
      { name: '小太陽', price: 350, cage: 'A' },
      { name: '小太陽', price: 350, cage: 'A' },
      { name: '小太陽', price: 350, cage: 'A' },
      { name: '灰鸚鵡', price: 450 },
      { name: '玄鳳', price: 350 },
      { name: '金剛', price: 550 },
    ],
  });
  assert.equal(r.earlyBirdPct, 5);
  assert.equal(r.stayTierPct, 10);
  assert.equal(r.cnyFactorPct, 85);
  assert.ok(r.fullFormula.includes('400*3*(10-5)*0.85'));
  assert.equal(r.final, 30350);
  assert.equal(r.listPrice, 37500);
});

test('CNY store-cage restrictions return errors; self-cage is exempt and loses early bird', () => {
  const err = calculateQuote({ checkin: '2027-02-03', checkout: '2027-02-08', birds: [{ name: '玄鳳', price: 350 }] });
  assert.equal(err.ok, false);
  assert.match((err as { error: string }).error, /離宿日 2\/8 落在過年店休期間/);
  const err2 = calculateQuote({ checkin: '2027-02-01', checkout: '2027-02-07', birds: [{ name: '玄鳳', price: 350 }] });
  assert.equal(err2.ok, false);
  const err3 = calculateQuote({ checkin: '2027-02-04', checkout: '2027-02-09', birds: [{ name: '玄鳳', price: 350 }] });
  assert.match((err3 as { error: string }).error, /離宿日/);

  const r = ok({
    checkin: '2027-02-07',
    checkout: '2027-02-13',
    selfCage: true,
    tasks: 1,
    birds: [
      { name: '玄鳳', price: 350 },
      { name: '戈芬氏', price: 450, cage: 'B' },
      { name: '玄鳳', price: 350, cage: 'B' },
    ],
    manualReception: [{ date: '2027-02-07', fraction: 0.5 }],
  });
  assert.equal(r.earlyBirdPct, 0);
  assert.equal(
    r.fullFormula,
    '400*2*(10-7)+500*(10-7)+400*2*0.5+500*0.5+350*(13-10)*0.95+450*(13-10)+350*(13-10)*0.5=7,422.5',
  );
  assert.equal(r.final, 7420);
  assert.equal(r.discount, 580);
});

test('services never discounted (daily = nights+1) and manual reception at day rate; one final rounding', () => {
  const r = ok({
    checkin: '2026-12-23',
    checkout: '2026-12-29',
    birds: [{ name: '灰鸚鵡', price: 450 }],
    services: [
      { name: '保溫箱調節溫度', unitPrice: 100, count: 1, daily: true },
      { name: '鋪設尿布墊', unitPrice: 100, count: 2, times: 3 },
      { name: '多種藥品餵食', unitPrice: 150, count: 1, daily: true },
      { name: '指甲修剪', unitPrice: 350, count: 1, times: 1 },
    ],
    manualReception: [
      { date: '2026-12-23', fraction: 0.5 },
      { date: '2026-12-29', fraction: 1 },
    ],
  });
  assert.equal(
    r.fullFormula,
    '450*(29-23)+450*0.5+450*1+100*(29-23+1)+100*2*3+150*(29-23+1)+350=6,075',
  );
  assert.deepEqual(
    r.serviceLines.map((s) => `${s.name}：${s.expr}=${s.amount}`),
    ['保溫箱調節溫度：100*(29-23+1)=700', '鋪設尿布墊：100*2*3=600', '多種藥品餵食：150*(29-23+1)=1050', '指甲修剪：350=350'],
  );
  assert.equal(r.final, 6080); // 6075 → 6080（half-up）
  assert.equal(r.discount, -5);
});

test('cross-month stay splits formula by month with 該月天數+1', () => {
  const r = ok({
    checkin: '2026-12-25',
    checkout: '2027-01-05',
    tasks: 1,
    birds: [
      { name: '小太陽', price: 350 },
      { name: '牡丹', price: 300, cage: 'A' },
      { name: '灰鸚鵡', price: 450, cage: 'A' },
    ],
    services: [{ name: '單一藥品餵食', unitPrice: 100, count: 2, daily: true }],
  });
  assert.equal(
    r.fullFormula,
    '350*(32-25)*0.9+300*(32-25)*0.5+450*(32-25)+350*(5-1)*0.9+300*(5-1)*0.5+450*(5-1)+100*2*(32-25+5-1+1)=12,465',
  );
  assert.equal(r.final, 12470);
});

test('28+ nights: computed with normal rules, no 長住 75 折 note', () => {
  const r = ok({
    checkin: '2026-11-01',
    checkout: '2026-12-05',
    tasks: 4,
    birds: [
      { name: '亞馬遜', price: 450 },
      { name: '和尚', price: 350, cage: 'A' },
      { name: '和尚', price: 350, cage: 'A' },
    ],
  });
  assert.equal(r.final, 29330);
  assert.ok(!r.notes.some((n) => n.includes('長住')));
});

test('species list covers 300/350/450/550 tiers incl. 鳳頭 split', () => {
  assert.deepEqual(
    SPECIES_GROUPS.map((g) => g.price),
    [300, 350, 450, 550],
  );
  const find = (name: string) => SPECIES_GROUPS.flatMap((g) => g.species).find((s) => s.name === name)?.price;
  assert.equal(find('戈芬氏'), 450);
  assert.equal(find('葵花鳳頭'), 450);
  assert.equal(find('白鳳頭'), 550);
  assert.equal(find('鮭色鳳頭'), 550);
  assert.equal(find('小太陽'), 350);
});

test('date and rounding helpers', () => {
  assert.equal(addDaysToIsoDate('2026-12-30', 4), '2027-01-03');
  assert.equal(roundToNearestTen(1004), 1000);
  assert.equal(roundToNearestTen(1005), 1010);
});

test('navigation helpers wrap cleanly and classify swipe correctly', () => {
  assert.equal(getCircularObjectIndex(0, -1, 8), 7);
  assert.equal(getCircularObjectIndex(7, 1, 8), 0);
  assert.equal(classifySwipeGesture(-90, 10), 'next');
  assert.equal(classifySwipeGesture(90, 10), 'prev');
  assert.equal(classifySwipeGesture(-40, 80), 'none');
});

test('官網新客優惠：按活動加 10%，與條件、任務並用，75 折封頂', () => {
  // 7 晚（住宿滿 7 天 5%）＋1 任務（5%）＋官網 10% = 20% → 8 折
  const r = ok({
    checkin: '2026-12-24',
    checkout: '2026-12-31',
    tasks: 1,
    webPromo: true,
    birds: [{ name: '和尚', price: 350 }],
  });
  assert.equal(r.webPromoApplied, true);
  assert.equal(r.taskPct, 15);
  assert.equal(r.fullFormula, '350*(31-24)*0.8=1,960');
  // 14 晚（10%）＋3 任務（15%）＋官網 10% = 35% → 封頂 25%
  const capped = ok({
    checkin: '2027-01-04',
    checkout: '2027-01-18',
    tasks: 3,
    webPromo: true,
    birds: [{ name: '和尚', price: 350 }],
  });
  assert.equal(capped.roles[0].discountPct, 25);
});

test('官網新客優惠：超過 31 晚或入住日不在活動期間不適用', () => {
  const ok31 = ok({
    checkin: '2027-01-01',
    checkout: '2027-02-01',
    webPromo: true,
    birds: [{ name: '和尚', price: 350 }],
  });
  assert.equal(ok31.webPromoApplied, true);
  const long = ok({
    checkin: '2027-01-01',
    checkout: '2027-02-02',
    webPromo: true,
    birds: [{ name: '和尚', price: 350 }],
  });
  assert.equal(long.webPromoApplied, false);
  assert.ok(long.notes.some((n) => n.includes('一個月')));
  const late = ok({
    checkin: '2027-04-01',
    checkout: '2027-04-03',
    webPromo: true,
    birds: [{ name: '和尚', price: 350 }],
  });
  assert.equal(late.webPromoApplied, false);
  assert.equal(late.taskPct, 0);
});

test('官網新客優惠：過年中不適用（過年中只算早鳥＋天數）', () => {
  const r = ok({
    checkin: '2027-02-03',
    checkout: '2027-02-11',
    webPromo: true,
    earlyBirdPaid: false,
    birds: [{ name: '和尚', price: 350 }],
  });
  assert.equal(r.webPromoApplied, true);
  // 8 晚含過年 → 天數 5%；非過年晚：5%+10%=15%；過年晚：只有 5%
  assert.equal(r.roles[0].discountPct, 15);
  assert.equal(r.cnyFactorPct, 95);
});

test('純住宿方案：每隻每晚減 50 元，不能與任何優惠合併，過年中不減', () => {
  const quaker = { name: '和尚', price: 350, cage: 'A' };
  const base: QuoteInput = { checkin: '2027-03-01', checkout: '2027-03-08', birds: [quaker, quaker], tasks: 3, webPromo: true, noDiscount: true };
  const d = simpleStayDiscount(base.checkin, base.checkout, 2);
  assert.deepEqual(d, { name: '純住宿方案', unitPrice: 50, count: 2, times: 7 });
  // 同籠、滿 7 天、任務、官網新客都不算：(350 − 50)×2×7 = 4200；加收費放風 150×2 → 4500
  const r = ok({ ...base, discounts: [d!] });
  assert.equal(r.final, 4200);
  assert.equal(r.webPromoApplied, false);
  assert.equal(ok({ ...base, discounts: [d!], services: [{ name: '收費放風', unitPrice: 150, count: 2, times: 1 }] }).final, 4500);
  // 分籠 3 隻也沒有多鳥 95 折；含過年時早鳥與天數都不算
  const solo = { name: '和尚', price: 350 };
  assert.equal(ok({ ...base, birds: [solo, solo, solo] }).lodging, 350 * 3 * 7);
  const cny = ok({ checkin: '2027-02-04', checkout: '2027-02-12', birds: [solo], earlyBirdPaid: true, noDiscount: true });
  assert.equal(cny.lodging, 350 * 8 + 50 * 5);
  assert.equal(simpleStayDiscount('2027-02-04', '2027-02-10', 1)?.times, 1);
  assert.equal(simpleStayDiscount('2027-02-05', '2027-02-10', 1), null);
});
