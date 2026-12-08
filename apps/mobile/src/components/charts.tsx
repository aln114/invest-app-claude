import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { chartValue } from '@app/domain';
import type { ChartRange } from '../data/types';
import { useI18n } from '../i18n';
import { space, useTheme } from '../theme';

/** Tiny trend line for index tiles (react-native-svg; plot coordinates are display-only). */
export function Sparkline({ closes, up, stale, width = 96, height = 28 }: { closes: string[]; up: boolean; stale?: boolean; width?: number; height?: number }) {
  const c = useTheme();
  if (closes.length < 2) return <View style={{ width, height }} />;
  const ys = closes.map(chartValue);
  const min = Math.min(...ys), max = Math.max(...ys), span = max - min || 1;
  const pts = ys.map((y, i) => `${(i / (ys.length - 1)) * width},${height - ((y - min) / span) * height}`).join(' ');
  return <Svg testID="sparkline" width={width} height={height}><Polyline points={pts} fill="none" stroke={stale ? c.stale : up ? c.gain : c.loss} strokeWidth={1.5} /></Svg>;
}

export const RANGES: ChartRange[] = ['1D', '1W', '1M', '3M', '1Y', '5Y'];

export function RangePicker({ value, onChange }: { value: ChartRange; onChange: (r: ChartRange) => void }) {
  const c = useTheme();
  return (
    <View style={s.row}>
      {RANGES.map((r) => (
        <Pressable key={r} accessibilityRole="button" accessibilityState={{ selected: r === value }} testID={`range-${r}`} onPress={() => onChange(r)}
          style={[s.chip, { borderColor: r === value ? c.accent : c.border }]}>
          <Text style={{ color: r === value ? c.accent : c.muted, fontSize: 12 }}>{r}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function ModeToggle({ mode, onChange }: { mode: 'line' | 'candle'; onChange: (m: 'line' | 'candle') => void }) {
  const c = useTheme();
  const { t } = useI18n();
  return (
    <View style={s.row}>
      {(['line', 'candle'] as const).map((m) => (
        <Pressable key={m} testID={`mode-${m}`} accessibilityRole="button" accessibilityState={{ selected: m === mode }} onPress={() => onChange(m)}
          style={[s.chip, { borderColor: m === mode ? c.accent : c.border }]}>
          <Text style={{ color: m === mode ? c.accent : c.muted, fontSize: 12 }}>{t(m === 'line' ? 'stock.line' : 'stock.candle')}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', marginVertical: space.sm },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
});
