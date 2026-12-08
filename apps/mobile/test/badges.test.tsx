import { render, screen } from '@testing-library/react-native';
import { MarketStatusBadge } from '../src/components/badges';
import type { MarketStatus } from '../src/data/types';
import { I18nProvider, type Locale } from '../src/i18n';

const r = (s: { status: MarketStatus; orderEntry?: boolean; label?: string }, locale: Locale = 'en') =>
  render(<I18nProvider initial={locale}><MarketStatusBadge s={s} /></I18nProvider>);

describe('market status badge: every session (M1 gate)', () => {
  it.each([
    [{ status: 'PRE_OPEN', orderEntry: true }, 'Pre-open · order entry', 'प्री-ओपन · ऑर्डर एंट्री'],
    [{ status: 'PRE_OPEN', orderEntry: false }, 'Pre-open · order matching', 'प्री-ओपन · ऑर्डर मिलान'],
    [{ status: 'OPEN' }, 'Market open', 'बाज़ार खुला'],
    [{ status: 'POST_CLOSE' }, 'Post-close', 'पोस्ट-क्लोज़'],
    [{ status: 'CLOSED' }, 'Market closed', 'बाज़ार बंद'],
    [{ status: 'HOLIDAY', label: 'Diwali' }, 'Holiday: Diwali', 'अवकाश: Diwali'],
    [{ status: 'SPECIAL', label: 'Muhurat Trading' }, 'Special session: Muhurat Trading', 'विशेष सत्र: Muhurat Trading'],
    [{ status: 'PRE_OPEN', label: 'Muhurat Trading' }, 'Pre-open · Muhurat Trading', 'प्री-ओपन · Muhurat Trading'],
  ] as const)('%o', async (s, en, hi) => {
    await r(s);
    expect(screen.getByTestId('market-status').props.accessibilityLabel).toBe(en);
    await screen.unmount();
    await r(s, 'hi');
    expect(screen.getByTestId('market-status').props.accessibilityLabel).toBe(hi);
  });
});
