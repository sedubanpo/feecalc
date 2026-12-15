const test = require('node:test');
const assert = require('node:assert/strict');
const totals = require('../notice-totals.js');
const calendar = require('../calendar-core.js');

test('optional discount rate distinguishes full waiver, invalid input and no discount', () => {
    for (const rate of [0, 0.7, 10, 12.5, 99.99, 100]) {
        assert.equal(totals.parseRate(rate), rate);
        assert.equal(totals.parseRate(String(rate)), rate);
    }
    assert.equal(totals.parseRate(''), 0);
    assert.equal(totals.parseRate('', true), null);
    for (const rate of [-1, '-0.01', 100.01, '101', Infinity, NaN, null, undefined, '1e309', '12%']) {
        assert.equal(totals.parseRate(rate), null);
    }
});

test('invalid rates leave the balance pending even when charges and payments offset', () => {
    const invalid = {rate:null, amount:null, discountedBase:null};
    assert.equal(totals.adjustedTotal(invalid, 93750, -93750), null);
    assert.equal(totals.adjustedTotal(invalid, -500000), null);
    assert.equal(totals.adjustedTotal(totals.discount(80000, 100), 93750, -50000), 43750);
    assert.equal(totals.adjustedTotal(totals.discount(80000, 10), 93750, -50000), 115750);
});

test('percent discounts use the tuition subtotal, before carry, payment or refund', () => {
    const d = totals.discount(466668, 12.75);
    assert.deepEqual(d, {rate:12.75, amount:59500, discountedBase:407168});
    assert.equal(d.discountedBase + 93750 - 500000 + 5000, 5918);
    assert.equal(totals.discount(15,10).amount, 2);
});

test('won rounding uses decimal half-up even at binary floating-point boundaries', () => {
    assert.equal(totals.discount(87500, 0.7).discountedBase, 86887);
    assert.equal(totals.discount(62500, 4.02).amount, 2513);
    assert.equal(totals.discount(87500, 0.6999999999999998).amount, 612);
    assert.equal(totals.discount(5e8, 1e-7).amount, 1);
});

test('discount cap preserves the exact fractional subtotal, including full waivers', () => {
    for (const base of [0, 0.25, 0.5, 99.5, 100.25, 101, 87500, 93750.5]) {
        for (const rate of [-1, 0, 10, 67.15, 99.99, 100, 101]) {
            const d = totals.discount(base, rate);
            assert.equal(d.amount + d.discountedBase, base);
            assert.ok(d.discountedBase >= 0 && d.amount >= 0);
            if (rate >= 100) assert.equal(d.discountedBase, 0);
        }
    }
});

test('credit, even, due and unknown states stay distinct in paper and message', () => {
    for (const [amount, state] of [[-12500,'credit'],[0,'even'],[12500,'due'],[null,'pending']]) {
        const result = totals.describe(amount, '예상 납부액');
        assert.equal(result.state, state);
        if (state === 'pending') assert.doesNotMatch(result.value, /0원/);
        if (state === 'credit') assert.equal(result.value, '-12,500원');
        if (state === 'credit' || state === 'even') assert.match(totals.message(amount, '예상 납부액'), /추가로 납부하실 금액은 없습니다/);
    }
});

test('a blank or negative rate and missing billable hours cannot produce a free session', () => {
    for (const rate of [null, '', ' ', -1, undefined, false]) {
        assert.equal(calendar.lessonAmount(rate, 2, 'perClass'), null);
    }
    for (const hours of [null, '', 0, -1]) {
        assert.equal(calendar.lessonAmount(25000, hours, 'perHour'), null);
    }
    assert.equal(calendar.lessonAmount(0, 2, 'perHour'), 0);
    assert.equal(calendar.lessonAmount(87500, 0, 'perClass'), 87500);
    assert.equal(calendar.lessonAmount(null, 0, 'perClass', 'absence'), 0);
    assert.equal(calendar.lessonAmount(null, 0, 'perHour', 'free'), 0);
});

test('legacy aggregate rounding, modern per-session rounding and extra sessions remain separate', () => {
    const row={name:'수학', dates:[1,8,15], rate:29167, hours:1.5, rateMode:'perHour'};
    const expand=patch=>calendar.expand([{...row,...patch}],'select','2026-12');
    assert.deepEqual(expand({}).map(r=>r.amount),[43751,43751,43751]);
    assert.equal(expand({legacyAggregate:true}).reduce((s,r)=>s+r.amount,0),131252);
    const lessons=expand({schedule:{additional:[{id:'more',day:20,rate:15000,hours:0}]}});
    assert.equal(lessons.at(-1).amount,null);
    assert.equal(calendar.groups(lessons)[0].pending,true);
});
