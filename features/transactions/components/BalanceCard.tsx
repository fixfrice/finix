import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Canvas, Circle, LinearGradient, Path, RoundedRect, Skia, vec } from '@shopify/react-native-skia';
import { Ionicons } from '@expo/vector-icons';
import { formatMoney } from '../../../lib/money';

type BalanceCardProps = {
  label: string;
  /** Net worth at the end of each month, oldest first; the last one is shown. */
  history: number[];
  /** «За месяц: +250 000 ₸ / −180 000 ₸»: the month's income and expense, transfers left out. */
  totalsLabel: string;
  /** «+12% к ноябрю», or null when there is nothing to compare with. */
  deltaLabel: string | null;
  deltaPositive: boolean;
};

const RADIUS = 24;

export default function BalanceCard({ label, history, totalsLabel, deltaLabel, deltaPositive }: BalanceCardProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const balance = history[history.length - 1] ?? 0;

  const spark = useMemo(() => {
    const { width, height } = size;
    if (!width || history.length < 2) return null;
    const left = width * 0.42;
    const right = width * 0.72;
    const top = height * 0.22;
    const bottom = height * 0.58;
    const min = Math.min(...history);
    const span = Math.max(...history) - min;
    const points = history.map((v, i) => ({
      x: left + ((right - left) * i) / (history.length - 1),
      y: span === 0 ? (top + bottom) / 2 : bottom - ((v - min) / span) * (bottom - top),
    }));
    const path = Skia.Path.Make();
    path.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const cur = points[i];
      const midX = (prev.x + cur.x) / 2;
      path.cubicTo(midX, prev.y, midX, cur.y, cur.x, cur.y);
    }
    return { path, last: points[points.length - 1] };
  }, [history, size]);

  return (
    <View
      className="overflow-hidden rounded-3xl"
      style={{ shadowColor: '#2448f5', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}
      onLayout={(e) => setSize(e.nativeEvent.layout)}
    >
      {size.width > 0 ? (
        <Canvas style={{ position: 'absolute', width: size.width, height: size.height }}>
          <RoundedRect x={0} y={0} width={size.width} height={size.height} r={RADIUS}>
            <LinearGradient start={vec(0, 0)} end={vec(size.width, size.height)} colors={['#3d63ff', '#1c3fe0', '#1530b8']} />
          </RoundedRect>
          <Circle cx={size.width * 0.9} cy={-size.height * 0.1} r={size.height * 0.75} color="rgba(255,255,255,0.08)" />
          <Circle cx={size.width * 0.62} cy={size.height * 1.15} r={size.height * 0.6} color="rgba(255,255,255,0.06)" />
          {spark ? (
            <>
              <Path path={spark.path} style="stroke" strokeWidth={2.5} color="rgba(255,255,255,0.85)" strokeCap="round" />
              <Circle cx={spark.last.x} cy={spark.last.y} r={9} color="rgba(255,255,255,0.25)" />
              <Circle cx={spark.last.x} cy={spark.last.y} r={4.5} color="#ffffff" />
            </>
          ) : null}
        </Canvas>
      ) : null}

      <View className="flex-row items-end justify-between px-5 pb-5 pt-5">
        <View className="flex-1">
          <Text className="text-sm text-white/80">{label}</Text>
          <Text className="mt-1 text-4xl font-bold text-white" numberOfLines={1} adjustsFontSizeToFit>
            {formatMoney(balance)}
          </Text>
          <Text className="mt-1 text-sm text-white/90" numberOfLines={1} adjustsFontSizeToFit>
            {totalsLabel}
          </Text>
          {deltaLabel ? (
            <View className="mt-3 flex-row items-center gap-1.5">
              <View
                className="h-5 w-5 items-center justify-center rounded-full"
                style={{ backgroundColor: deltaPositive ? '#22c55e' : '#ef4444' }}
              >
                <Ionicons name={deltaPositive ? 'arrow-up' : 'arrow-down'} size={12} color="#fff" />
              </View>
              <Text className="text-sm text-white/90">{deltaLabel}</Text>
            </View>
          ) : null}
        </View>
        <Ionicons name="wallet" size={64} color="rgba(255,255,255,0.3)" style={{ marginLeft: 8 }} />
      </View>
    </View>
  );
}
