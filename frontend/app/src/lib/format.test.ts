import { describe, expect, it } from 'vitest';
import { money, signedMoney, toCents, int, signedInt, shares } from './format';

describe('money', () => {
  it('formats hundredths with integer maths', () => {
    expect(money(0)).toBe('0.00');
    expect(money(5)).toBe('0.05');
    expect(money(484)).toBe('4.84');
    expect(money(100000)).toBe('1,000.00');
    expect(money(123456789)).toBe('1,234,567.89');
  });
  it('uses a real minus sign', () => {
    expect(money(-27)).toBe('−0.27');
    expect(signedMoney(-27)).toBe('−0.27');
    expect(signedMoney(27)).toBe('+0.27');
  });
  it('rounds float quotes once', () => {
    expect(toCents(97.46)).toBe(9746);
    expect(toCents(0.1 + 0.2)).toBe(30);
  });
});

describe('integers', () => {
  it('groups and signs', () => {
    expect(int(1891)).toBe('1,891');
    expect(signedInt(-14)).toBe('−14');
    expect(signedInt(51)).toBe('+51');
    expect(int(-0.4)).toBe('0');   // rounds to zero, so no minus sign
    expect(signedInt(-0.4)).toBe('0');
    expect(shares(1)).toBe('1 share');
    expect(shares(19)).toBe('19 shares');
  });
});
