import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Sparkline } from '../components/charts';
import { DemoBanner, FeedBadge, MarketStatusBadge, StaleBanner } from '../components/badges';
import { ChangeText, PriceText, QuoteMeta } from '../components/price';
import { Card, SectionTitle, StateView } from '../components/ui';
import { useSyncExternalStore } from 'react';
import { useAsync, useData, useFeedBadge, useMarketStatus, useQuote } from '../data/context';
import type { Mover, MoverType } from '../data/types';
import { istTime } from '../format';
import { useI18n, type MsgKey } from '../i18n';
import { space, useTheme } from '../theme';

const MOVER_SECTIONS: { type: MoverType; title: MsgKey }[] = [
  { type: 'gainers', title: 'home.gainers' }, { type: 'losers', title: 'home.losers' }, { type: 'active', title: 'home.active' },
  { type: 'high52', title: 'home.high52' }, { type: 'low52', title: 'home.low52' },
];

export function HomeScreen() {
  const c = useTheme();
  const { t, locale, setLocale } = useI18n();
  const router = useRouter();
  const { config } = useData();
  const badge = useFeedBadge();
  const status = useMarketStatus();
  const nifty = useQuote(config?.homeIndices[0] ?? 'IDX:NIFTY 50');
  return (
    <ScrollView testID="home" style={{ backgroundColor: c.bg }} contentContainerStyle={st.page}>
      <View style={st.header}>
        <Text style={[st.title, { color: c.text }]}>{config?.displayName ?? ''}</Text>
        <View style={st.headerActions}>
          <Pressable accessibilityRole="button" testID="lang-toggle" onPress={() => setLocale(locale === 'en' ? 'hi' : 'en')}><Text style={{ color: c.accent }}>{t('app.languageToggle')}</Text></Pressable>
          <Pressable accessibilityRole="button" testID="open-search" onPress={() => router.push('/search')}><Text style={{ color: c.accent }}>{t('app.search')}</Text></Pressable>
        </View>
      </View>
      <View style={st.badges}>
        {status.state === 'ready' ? <MarketStatusBadge s={status.data} /> : null}
        <FeedBadge badge={badge} />
      </View>
      {badge === 'DELAYED' && nifty ? <StaleBanner asOf={istTime(nifty.asOf)} /> : null}
      {nifty?.source.startsWith('mock:') ? <DemoBanner /> : null}

      <SectionTitle>{t('home.indices')}</SectionTitle>
      {!config ? <StateView kind="loading" /> : (
        <View style={st.tiles}>{config.homeIndices.map((k) => <IndexTile key={k} k={k} stale={badge === 'DELAYED'} onPress={() => router.push({ pathname: '/stock/[key]', params: { key: k } })} />)}</View>
      )}

      <SectionTitle>{t('home.portfolioToday')}</SectionTitle>
      <Card testID="portfolio-card"><Text style={{ color: c.muted }}>{t('home.portfolioEmpty')}</Text></Card>

      {MOVER_SECTIONS.map((m) => <MoverSection key={m.type} type={m.type} title={t(m.title)} stale={badge === 'DELAYED'} onOpen={(k) => router.push({ pathname: '/stock/[key]', params: { key: k } })} />)}
    </ScrollView>
  );
}

function IndexTile({ k, stale, onPress }: { k: string; stale: boolean; onPress: () => void }) {
  const c = useTheme();
  const { api } = useData();
  const q = useQuote(k);
  const spark = useAsync(() => api.candles(k, '1D'), [api, k], 60_000);
  return (
    <Pressable testID={`tile-${k}`} onPress={onPress} style={[st.tile, { backgroundColor: c.card, borderColor: c.border }]}>
      <Text style={{ color: c.muted, fontSize: 12 }}>{k.replace('IDX:', '')}</Text>
      {q ? (
        <>
          <PriceText ltp={q.ltp} index stale={stale} style={{ fontSize: 17, fontWeight: '500' }} />
          <ChangeText change={q.change} prevClose={q.prevClose} index stale={stale} size={12} />
          {spark.state === 'ready' ? <Sparkline closes={spark.data.candles.map((x) => x.close)} up={!q.change.startsWith('-')} stale={stale} /> : null}
          <QuoteMeta source={q.source} asOf={q.asOf} stale={stale} />
        </>
      ) : <StateView kind="loading" />}
    </Pressable>
  );
}

function MoverSection({ type, title, stale, onOpen }: { type: MoverType; title: string; stale: boolean; onOpen: (k: string) => void }) {
  const { api, store } = useData();
  const { t } = useI18n();
  const r = useAsync(() => api.movers(type, 5), [api, type], 5_000);
  const items = r.state === 'ready' ? r.data.items : [];
  // One source + as-of line per card: the OLDEST value currently shown (conservative).
  const oldest = useSyncExternalStore(store.subscribe, () => items.reduce<string | null>((min, m) => {
    const live = store.get(m.key);
    const asOf = live && live.asOf >= m.asOf ? live.asOf : m.asOf;
    return min === null || asOf < min ? asOf : min;
  }, null));
  return (
    <View testID={`movers-${type}`}>
      <SectionTitle>{title}</SectionTitle>
      <Card>
        {r.state === 'loading' ? <StateView kind="loading" /> : r.state === 'error' ? <StateView kind="error" onRetry={r.reload} /> :
          r.data.items.length === 0 ? <StateView kind="empty" message={t('home.noMovers')} /> :
            <>
              {r.data.items.map((m) => <MoverRow key={m.key} m={m} stale={stale} onPress={() => onOpen(m.key)} />)}
              {oldest ? <QuoteMeta source={r.data.items[0]!.source} asOf={oldest} stale={stale} /> : null}
            </>}
      </Card>
    </View>
  );
}

function MoverRow({ m, stale, onPress }: { m: Mover; stale: boolean; onPress: () => void }) {
  const c = useTheme();
  const live = useQuote(m.key);
  const q = live && live.asOf >= m.asOf ? live : m;
  return (
    <Pressable testID={`mover-${m.key}`} onPress={onPress} style={st.row}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontWeight: '500' }}>{m.symbol}</Text>
        <Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={1}>{m.name}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <PriceText ltp={q.ltp} stale={stale} />
        <ChangeText change={q.change} prevClose={q.prevClose} stale={stale} size={12} />
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  page: { padding: space.lg, paddingBottom: 48 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerActions: { flexDirection: 'row', gap: space.lg },
  title: { fontSize: 20, fontWeight: '500' },
  badges: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { width: '47%', borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: space.md, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm },
});
