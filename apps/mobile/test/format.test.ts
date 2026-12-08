import { changeView, istTime, price, volume } from '../src/format';

describe('display formatting', () => {
  it('change and percent with sign, rounding only here', () => {
    expect(changeView('20.00', '1700.00')).toEqual({ abs: '+₹20.00', pct: '+1.18%', dir: 'up' });
    expect(changeView('-355.08', '4804.92')).toEqual({ abs: '-₹355.08', pct: '-7.39%', dir: 'down' });
    expect(changeView('0', '100')).toEqual({ abs: '₹0.00', pct: '0.00%', dir: 'flat' });
  });
  it('index values have no rupee sign; Indian grouping', () => {
    expect(price('26138.45', { index: true })).toBe('26,138.45');
    expect(price('85741.2')).toBe('₹85,741.20');
  });
  it('UTC instants are shown in IST', () => { expect(istTime('2026-12-08T03:45:00.000Z')).toBe('09:15:00 IST'); });
  it('volume', () => { expect(volume(4_567_890)).toBe('45.68 L'); });
});
