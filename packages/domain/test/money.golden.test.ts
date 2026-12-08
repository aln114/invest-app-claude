import { describe, expect, it } from 'vitest';
import { Money, qty, formatINR, formatFixed, formatPercent, formatIndianInteger, formatCompactIndian, chartValue } from '../src/index.js';

describe('Money golden (docs/DOMAIN.md arithmetic building blocks)', () => {
  it('lot cost = price x qty + buy charges, exact', () => {
    const costA = Money.of('1500.00').times(qty(10)).plus(Money.of('15.30'));
    expect(costA.toStorageString()).toBe('15015.3000');
  });

  it('pro-rata sell charges keep full precision until display', () => {
    const net = Money.of('1750.00').times(qty(12)).minus(Money.of('25.00'));
    const fromA = net.timesRatio(qty(10), qty(12));
    const fromB = net.timesRatio(qty(2), qty(12));
    expect(formatFixed(fromA, 4)).toBe('17479.1667');
    expect(formatFixed(fromB, 4)).toBe('3495.8333');
    expect(fromA.plus(fromB).equals(net)).toBe(true); // no paisa lost
    expect(formatINR(fromA.minus(Money.of('15015.30')))).toBe('₹2,463.87');
  });

  it('display rounding is HALF_UP and only at display (D-004)', () => {
    expect(formatINR(Money.of('0.005'))).toBe('₹0.01');
    expect(formatINR(Money.of('-0.005'))).toBe('-₹0.01');
    expect(formatINR(Money.of('2.0049'))).toBe('₹2.00');
  });

  it('Indian digit grouping', () => {
    expect(formatINR(Money.of('12345678'))).toBe('₹1,23,45,678.00');
    expect(formatINR(Money.of('-100000.5'))).toBe('-₹1,00,000.50');
    expect(formatINR(Money.of('999'))).toBe('₹999.00');
    expect(formatIndianInteger(1234567)).toBe('12,34,567');
  });

  it('percent of money ratio', () => {
    // 355.08 / 4804.92 -> 7.39%
    expect(formatPercent(Money.of('355.08').ratioTo(Money.of('4804.92')))).toBe('7.39%');
  });

  it('rejects JS numbers and malformed strings at runtime', () => {
    // @ts-expect-error numbers are not accepted
    expect(() => Money.of(1500)).toThrow(TypeError);
    expect(() => Money.of('1,500')).toThrow();
    expect(() => Money.of('1e3')).toThrow();
    expect(() => Money.of('NaN')).toThrow();
    expect(() => Money.of('12345678901234.12345')).toThrow(/scale/);
  });

  it('cannot be coerced to a primitive', () => {
    const a = Money.of('1');
    // @ts-expect-error arithmetic on Money is a type error
    expect(() => a + 1).toThrow(TypeError);
    expect(() => `${a as unknown as string}`).toThrow(TypeError);
  });

  it('quantities are integers', () => {
    expect(() => qty(1.5)).toThrow();
    expect(() => qty(-1)).toThrow();
    expect(qty(0)).toBe(0);
  });
});

describe('storage serialisation never rounds silently', () => {
  it('throws when a value has more than 4 decimal places', () => {
    const third = Money.of('10').timesRatio(qty(1), qty(3));
    expect(() => third.toStorageString()).toThrow(/scale/);
  });
});

describe('display helpers', () => {
  it('compact Indian volume', () => {
    expect(formatCompactIndian(99_999)).toBe('99,999');
    expect(formatCompactIndian(123_456)).toBe('1.23 L');
    expect(formatCompactIndian(45_678_901)).toBe('4.57 Cr');
  });
  it('chart value is a plain coordinate', () => { expect(chartValue('1720.05')).toBeCloseTo(1720.05, 6); });
});
