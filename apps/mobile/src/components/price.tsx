import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import { Money } from '@app/domain';
import { changeView, istTime, price } from '../format';
import { useI18n } from '../i18n';
import { useTheme } from '../theme';

/** LTP with a brief green/red flash when it ticks up/down. Greyed when stale. */
export function PriceText({ ltp, index, stale, style, testID }: { ltp: string; index?: boolean; stale?: boolean; style?: TextStyle; testID?: string }) {
  const c = useTheme();
  const prev = useRef(ltp);
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  useEffect(() => {
    if (prev.current !== ltp) {
      setFlash(Money.of(ltp).gt(Money.of(prev.current)) ? 'up' : 'down');
      prev.current = ltp;
      const t = setTimeout(() => setFlash(null), 400);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [ltp]);
  const bg = flash === 'up' ? c.gainBg : flash === 'down' ? c.lossBg : 'transparent';
  return (
    <Text testID={testID} accessibilityLabel={`ltp:${ltp}`} style={[{ color: stale ? c.stale : c.text, backgroundColor: bg, borderRadius: 4, fontVariant: ['tabular-nums'] }, style]}>
      {price(ltp, { index: index ?? false })}
    </Text>
  );
}

export function ChangeText({ change, prevClose, index, stale, size = 13 }: { change: string; prevClose: string; index?: boolean; stale?: boolean; size?: number }) {
  const c = useTheme();
  const v = changeView(change, prevClose, { index: index ?? false });
  const color = stale ? c.stale : v.dir === 'up' ? c.gain : v.dir === 'down' ? c.loss : c.muted;
  return <Text testID="change" style={{ color, fontSize: size, fontVariant: ['tabular-nums'] }}>{`${v.abs} (${v.pct})`}</Text>;
}

/** "Source: X, as of 14:05:09 IST" on every market number (hard rule). */
export function QuoteMeta({ source, asOf, stale }: { source: string; asOf: string; stale?: boolean }) {
  const c = useTheme();
  const { t } = useI18n();
  return <View><Text testID="quote-meta" style={[s.meta, { color: stale ? c.warnText : c.faint }]}>{t('quote.source', { source, asOf: istTime(asOf) })}</Text></View>;
}

const s = StyleSheet.create({ meta: { fontSize: 11, marginTop: 2 } });
