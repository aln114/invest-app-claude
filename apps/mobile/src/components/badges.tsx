import { StyleSheet, Text, View } from 'react-native';
import type { FeedBadgeWire } from '@app/domain';
import type { MarketStatusResp } from '../data/types';
import { useI18n, type MsgKey } from '../i18n';
import { space, useTheme } from '../theme';

/** Session badge from config/market_calendar.yaml via /market/status. */
export function MarketStatusBadge({ s }: { s: Pick<MarketStatusResp, 'status' | 'orderEntry' | 'label'> & { holidaysVerified?: boolean } }) {
  const c = useTheme();
  const { t } = useI18n();
  let text: string;
  if (s.status === 'PRE_OPEN') text = s.label ? t('market.preOpenSpecial', { name: s.label }) : t(s.orderEntry ? 'market.preOpenOrders' : 'market.preOpenMatching');
  else if (s.status === 'HOLIDAY' || s.status === 'SPECIAL') text = t(`market.${s.status}` as MsgKey, { name: s.label ?? '' });
  else text = t(`market.${s.status}` as MsgKey);
  const live = s.status === 'OPEN' || s.status === 'SPECIAL' || s.status === 'PRE_OPEN';
  return (
    <View style={{ gap: 2 }}>
      <View testID="market-status" accessibilityLabel={text} style={[st.pill, { backgroundColor: live ? c.gainBg : c.card, borderColor: c.border }]}>
        <View style={[st.dot, { backgroundColor: live ? c.gain : c.faint }]} />
        <Text style={{ color: live ? c.gain : c.muted, fontSize: 12 }}>{text}</Text>
      </View>
      {s.holidaysVerified === false ? <Text testID="holidays-unverified" style={{ color: c.warnText, fontSize: 11 }}>{t('market.holidaysUnverified')}</Text> : null}
    </View>
  );
}

/** Live / Delayed / Closed feed badge (stale after config stale_after_seconds). */
export function FeedBadge({ badge }: { badge: FeedBadgeWire }) {
  const c = useTheme();
  const { t } = useI18n();
  const text = t(badge === 'LIVE' ? 'feed.live' : badge === 'DELAYED' ? 'feed.delayed' : 'feed.closed');
  const bg = badge === 'LIVE' ? c.gainBg : badge === 'DELAYED' ? c.warnBg : c.card;
  const fg = badge === 'LIVE' ? c.gain : badge === 'DELAYED' ? c.warnText : c.muted;
  return <View testID="feed-badge" accessibilityLabel={`feed:${badge}`} style={[st.pill, { backgroundColor: bg, borderColor: c.border }]}><Text style={{ color: fg, fontSize: 12 }}>{text}</Text></View>;
}

export function StaleBanner({ asOf }: { asOf: string }) {
  const c = useTheme();
  const { t } = useI18n();
  return <View testID="stale-banner" style={[st.banner, { backgroundColor: c.warnBg }]}><Text style={{ color: c.warnText }}>{t('feed.staleWarning', { asOf })}</Text></View>;
}

export function DemoBanner() {
  const c = useTheme();
  const { t } = useI18n();
  return <View testID="demo-banner" style={[st.banner, { backgroundColor: c.card, borderColor: c.border, borderWidth: StyleSheet.hairlineWidth }]}><Text style={{ color: c.muted, fontSize: 12 }}>{t('quote.syntheticBanner')}</Text></View>;
}

const st = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  banner: { borderRadius: 8, padding: space.md, marginVertical: space.sm },
});
