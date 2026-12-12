// Shared by the paper, work preview and parent message. Keep the signed amount for saved records.
(function(root) {
    // Multiply the two decimal inputs exactly. For example, 87500 × 0.7% is
    // 612.5 won, even though binary floating-point gives 612.4999999999999.
    function decimal(value) {
        const [coefficient, exponent = '0'] = String(value).split('e');
        const [whole, fraction = ''] = coefficient.split('.');
        return { digits: BigInt(whole + fraction), places: fraction.length - Number(exponent) };
    }

    function roundedDiscount(base, rate) {
        const a = decimal(base), b = decimal(rate);
        const places = a.places + b.places + 2;
        const product = a.digits * b.digits;
        if (places <= 0) return Number(product * 10n ** BigInt(-places));
        const divisor = 10n ** BigInt(places);
        return Number((product + divisor / 2n) / divisor);
    }

    function discount(baseAmount, inputRate) {
        const rate = Number.isFinite(inputRate) ? Math.min(100, Math.max(0, inputRate)) : 0;
        const base = Number.isFinite(Number(baseAmount)) ? Math.max(0, Number(baseAmount)) : 0;
        // Preserve nearest-won rounding, but never deduct more than the subtotal.
        const amount = rate === 0 ? 0 : rate === 100 ? base : Math.min(base, roundedDiscount(base, rate));
        return { rate, amount, discountedBase: base - amount };
    }

    function describe(amount, label) {
        if (!Number.isFinite(amount)) return { state: 'pending', label, value: '확인 필요', note: '' };
        const value = amount.toLocaleString('ko-KR') + '원';
        if (amount < 0) return { state: 'credit', label: '이월금', value, note: '추가 납부 없음' };
        if (amount === 0) return { state: 'even', label: '추가 납부액', value, note: '' };
        return { state: 'due', label, value, note: '' };
    }

    function message(amount, label) {
        const result = describe(amount, label);
        if (result.state === 'credit') return '이월금 ' + Math.abs(amount).toLocaleString('ko-KR') + '원이 남아 추가로 납부하실 금액은 없습니다.';
        if (result.state === 'even') return '추가로 납부하실 금액은 없습니다. (0원)';
        return result.label + ': ' + result.value;
    }

    const api = { discount, describe, message };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.FeeNoticeTotals = api;
})(globalThis);
