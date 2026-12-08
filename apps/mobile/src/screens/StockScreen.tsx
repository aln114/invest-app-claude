import { lazy, Suspense, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ModeToggle, RangePicker } from '../components/charts';
import { DemoBanner, FeedBadge, StaleBanner } from '../components/badges';
import { ChangeText, PriceText, QuoteMeta } from '../components/price';
import { Card, SectionTitle, StateView } from '../components/ui';
import { useAsync, useData, useFeedBadge, useNow, useQuote } from '../data/context';
import { ageMs } from '../data/feedView';
import type { ChartRange } from '../data/types';
import { istTime, price, volume } from '../format';
import { useI18n, type MsgKey } from '../i18n';
import { space, useTheme } from '../theme';

const PriceChart = lazy(() => import('../components/PriceChart'));

export function StockScreen({ instrumentKey }: { instrumentKey: string }) {
  const c = useTheme();
  const { t } = useI18n();
  const { api, store, config } = useData();
  const now = useNow(1000);
  const badge = useFeedBadge();
  const stale = badge === 'DELAYED';
  const q = useQuote(instrumentKey);
  const detail = useAsync(() => api.quote(instrumentKey), [api, instrumentKey], 5_000);
  const seeded = detail.state === 'ready' ? detail.data.quote : null;
  useEffect(() => { store.seed(seeded); }, [seeded, store]);
  const [range, setRange] = useState<ChartRange>('1D');
  const [mode, setMode] = useState<'line' | 'candle'>('line');
  const candles = useAsync(() => api.candles(instrumentKey, range), [api, instrumentKey, range], range === '1D' ? 30_000 : undefined);
  const isIndex = instrumentKey.startsWith('IDX:');

  if (detail.state === 'loading' && !q) return <StateView kind="loading" />;
  if (detail.state === 'error' && !q) return <StateView kind="error" onRetry={detail.reload} />;
  const inst = detail.state === 'ready' ? detail.data.instrument : null;
  const depth = detail.state === 'ready' ? detail.data.depth : null;
  // A snapshot (not a stream): grey it once older than the stale threshold in a live session.
  const depthStale = depth !== null && detail.state === 'ready' && badge !== 'CLOSED'
    && ageMs(depth.asOf, detail.data.serverTime, detail.data.receivedAt, now) > (config?.staleAfterSec ?? 60) * 1000;

  return (
    <ScrollView testID="stock" style={{ backgroundColor: c.bg }} contentContainerStyle={st.page}>
      <Text style={[st.name, { color: c.text }]}>{inst?.name ?? instrumentKey}</Text>
      <Text style={{ color: c.muted }}>{inst ? `${inst.symbol} · ${inst.exchange}${inst.sector ? ` · ${inst.sector}` : ''}` : instrumentKey}</Text>
      <View style={st.badges}><FeedBadge badge={badge} /></View>
      {q ? (
        <View style={{ marginTop: space.md }}>
          <PriceText testID="ltp" ltp={q.ltp} index={isIndex} stale={stale} style={st.ltp} />
          <ChangeText change={q.change} prevClose={q.prevClose} index={isIndex} stale={stale} size={15} />
          <QuoteMeta source={q.source} asOf={q.asOf} stale={stale} />
          {stale ? <StaleBanner asOf={istTime(q.asOf)} /> : null}
          {badge === 'CLOSED' ? <Text style={{ color: c.muted, marginTop: space.sm }}>{t('stock.closedNote')}</Text> : null}
          {q.source.startsWith('mock:') ? <DemoBanner /> : null}
        </View>
      ) : <StateView kind="loading" />}

      <RangePicker value={range} onChange={setRange} />
      <ModeToggle mode={mode} onChange={setMode} />
      {candles.state === 'loading' ? <StateView kind="loading" /> : candles.state === 'error' ? <StateView kind="error" onRetry={candles.reload} /> :
        candles.data.candles.length < 2 ? <StateView kind="empty" message={t('stock.chartEmpty')} testID="chart-empty" /> : (
          <>
            <Suspense fallback={<StateView kind="loading" />}><PriceChart candles={candles.data.candles} mode={mode} up={!q?.change.startsWith('-')} stale={stale} /></Suspense>
            {candles.data.source && candles.data.asOf ? <QuoteMeta source={candles.data.source} asOf={candles.data.asOf} stale={stale} /> : null}
          </>
        )}

      {q ? (
        <Card testID="stats">
          <Stat label="stock.open" value={q.open ? price(q.open, { index: isIndex }) : '—'} />
          <Stat label="stock.high" value={q.high ? price(q.high, { index: isIndex }) : '—'} />
          <Stat label="stock.low" value={q.low ? price(q.low, { index: isIndex }) : '—'} />
          <Stat label="stock.prevClose" value={price(q.prevClose, { index: isIndex })} />
          {!isIndex ? <Stat label="stock.volume" value={volume(q.volume)} /> : null}
          <Stat label="stock.range52" value={q.week52Low && q.week52High ? `${price(q.week52Low, { index: isIndex })} – ${price(q.week52High, { index: isIndex })}` : '—'} />
          <QuoteMeta source={q.source} asOf={q.asOf} stale={stale} />
        </Card>
      ) : null}

      {!isIndex ? (
        <>
          <SectionTitle>{t('stock.depth')}</SectionTitle>
          <Card testID="depth">
            {depth ? (
              <>
                <View style={st.depthRow}>
                  <Text style={[st.depthCell, { color: c.muted }]}>{t('stock.bid')}</Text><Text style={[st.depthCell, { color: c.muted }]}>{t('stock.qty')}</Text>
                  <Text style={[st.depthCell, { color: c.muted }]}>{t('stock.ask')}</Text><Text style={[st.depthCell, { color: c.muted }]}>{t('stock.qty')}</Text>
                </View>
                {depth.bids.map((b, i) => (
                  <View key={i} style={st.depthRow}>
                    <Text style={[st.depthCell, { color: depthStale ? c.stale : c.gain }]}>{price(b.price)}</Text><Text style={[st.depthCell, { color: depthStale ? c.stale : c.text }]}>{b.qty}</Text>
                    <Text style={[st.depthCell, { color: depthStale ? c.stale : c.loss }]}>{depth.asks[i] ? price(depth.asks[i].price) : '—'}</Text><Text style={[st.depthCell, { color: depthStale ? c.stale : c.text }]}>{depth.asks[i]?.qty ?? '—'}</Text>
                  </View>
                ))}
                {depthStale ? <Text testID="depth-stale" style={{ color: c.warnText, marginTop: space.sm }}>{t('stock.depthStale')}</Text> : null}
                <QuoteMeta source={depth.source} asOf={depth.asOf} stale={stale || depthStale} />
              </>
            ) : <Text style={{ color: c.muted }}>{t('stock.depthUnavailable')}</Text>}
          </Card>
          <SectionTitle>{t('stock.fundamentals')}</SectionTitle>
          <Card testID="fundamentals"><Text style={{ color: c.muted }}>{t('stock.notAvailable')}</Text></Card>
        </>
      ) : null}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: MsgKey; value: string }) {
  const c = useTheme();
  const { t } = useI18n();
  return <View style={st.stat}><Text style={{ color: c.muted }}>{t(label)}</Text><Text style={{ color: c.text, fontVariant: ['tabular-nums'] }}>{value}</Text></View>;
}

const st = StyleSheet.create({
  page: { padding: space.lg, paddingBottom: 48 },
  name: { fontSize: 20, fontWeight: '500' },
  badges: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  ltp: { fontSize: 32, fontWeight: '500', alignSelf: 'flex-start' },
  stat: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  depthRow: { flexDirection: 'row', paddingVertical: 3 },
  depthCell: { flex: 1, fontVariant: ['tabular-nums'] },
});
