import { Fragment } from 'react';
import { View } from 'react-native';
import { CartesianChart, Line } from 'victory-native';
import { Line as SkLine, Rect, vec } from '@shopify/react-native-skia';
import { chartValue } from '@app/domain';
import type { Candle } from '../data/types';
import { useTheme } from '../theme';

/** Loaded lazily (see StockScreen): on web, Skia must only be imported after CanvasKit loads. */
/** Price chart (Victory Native). Line = closes; candle = OHLC bodies + wicks drawn with Skia. */
export default function PriceChart({ candles, mode, up, stale }: { candles: Candle[]; mode: 'line' | 'candle'; up: boolean; stale?: boolean }) {
  const c = useTheme();
  const data = candles.map((k, i) => ({ i, open: chartValue(k.open), high: chartValue(k.high), low: chartValue(k.low), close: chartValue(k.close) }));
  return (
    <View style={{ height: 220 }} testID={`price-chart-${mode}`}>
      <CartesianChart data={data} xKey="i" yKeys={['open', 'high', 'low', 'close']} domainPadding={{ top: 8, bottom: 8 }}>
        {({ points, chartBounds }) => {
          if (mode === 'line') return <Line points={points.close} color={stale ? c.stale : up ? c.gain : c.loss} strokeWidth={1.5} />;
          const w = Math.max(1, ((chartBounds.right - chartBounds.left) / Math.max(1, data.length)) * 0.6);
          return (
            <>
              {data.map((d, i) => {
                const o = points.open[i]!, h = points.high[i]!, l = points.low[i]!, cl = points.close[i]!;
                if (o.y == null || h.y == null || l.y == null || cl.y == null) return null;
                const color = stale ? c.stale : d.close >= d.open ? c.gain : c.loss;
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

