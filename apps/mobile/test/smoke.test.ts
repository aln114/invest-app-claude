import { Money, formatINR } from '@app/domain';
test('domain loads under jest-expo', () => { expect(formatINR(Money.of('12345678'))).toBe('₹1,23,45,678.00'); });
