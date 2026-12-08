import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { CartesianChart, Line } from 'victory-native';
import { Line as SkLine, Rect, vec } from '@shopify/react-native-skia';
import { chartValue } from '@app/domain';
import type { Candle, ChartRange } from '../data/types';
import { useI18n } from '../i18n';
import { space, useTheme } from '../theme';

/** Tiny trend line for index tiles (react-native-svg; plot coordinates are display-only). */
export function Sparkline({ closes, up, width = 96, height = 28 }: { closes: string[]; up: boolean; width?: number; height?: number }) {
  const c = useTheme();
  if (closes.length < 2) return <View style={{ width, height }} />;
  const ys = closes.map(chartValue);
  const min = Math.min(...ys), max = Math.max(...ys), span = max - min || 1;
  const pts = ys.map((y, i) => `${(i / (ys.length - 1)) * width},${height - ((y - min) / span) * height}`).join(' ');
  return <Svg testID="sparkline" width={width} height={height}><Polyline points={pts} fill="none" stroke={up ? c.gain : c.loss} strokeWidth={1.5} /></Svg>;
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

/** Price chart (Victory Native). Line = closes; candle = OHLC bodies + wicks drawn with Skia. */
export function PriceChart({ candles, mode }: { candles: Candle[]; mode: 'line' | 'candle' }) {
  const c = useTheme();
  const data = candles.map((k, i) => ({ i, open: chartValue(k.open), high: chartValue(k.high), low: chartValue(k.low), close: chartValue(k.close) }));
  const up = data.length > 1 && data.at(-1)!.close >= data[0]!.open;
  return (
    <View style={{ height: 220 }} testID={`price-chart-${mode}`}>
      <CartesianChart data={data} xKey="i" yKeys={['open', 'high', 'low', 'close']} domainPadding={{ top: 8, bottom: 8 }}>
        {({ points, chartBounds }) => {
          if (mode === 'line') return <Line points={points.close} color={up ? c.gain : c.loss} strokeWidth={1.5} />;
          const w = Math.max(1, ((chartBounds.right - chartBounds.left) / Math.max(1, data.length)) * 0.6);
          return (
            <>
              {data.map((d, i) => {
                const o = points.open[i]!, h = points.high[i]!, l = points.low[i]!, cl = points.close[i]!;
                if (o.y == null || h.y == null || l.y == null || cl.y == null) return null;
                const color = d.close >= d.open ? c.gain : c.loss;
                return (
                  <Fragment key={i}>
                    <SkLine p1={vec(o.x, h.y)} p2={vec(o.x, l.y)} color={color} strokeWidth={1} />
                    <Rect x={o.x - w / 2} y={Math.min(o.y, cl.y)} width={w} height={Math.max(1, Math.abs(cl.y - o.y))} color={color} />
                  </Fragment>
                );
              })}
            </>
          );
        }}
      </CartesianChart>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', marginVertical: space.sm },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
});
