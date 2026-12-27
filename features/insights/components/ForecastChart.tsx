import { Text, View } from 'react-native';
import { DashPathEffect } from '@shopify/react-native-skia';
import { CartesianChart, Line } from 'victory-native';
import { useTranslation } from 'react-i18next';
import { formatDayLabel } from '../../../shared/store/monthUtils';
import { palette } from '../../../shared/theme/colors';
import type { ForecastPoint } from '../forecast';

const Y_KEYS: ('actual' | 'projected')[] = ['actual', 'projected'];

/** Spending since the 1st as a solid line, the rest of the month as a dashed one. */
export default function ForecastChart({ points, month }: { points: ForecastPoint[]; month: string }) {
  const { t } = useTranslation();
  const lastDay = points[points.length - 1].day;
  const values = points.flatMap((p) => [p.actual ?? 0, p.projected ?? 0]);
  const [min, max] = [Math.min(...values), Math.max(...values)];
  if (max <= 0) return null;

  return (
    <View>
      <View className="h-28" accessible accessibilityLabel={t('insights.forecast.chart')}>
        <CartesianChart data={points} xKey="day" yKeys={Y_KEYS} domain={{ x: [1, lastDay], y: [min, max] }} padding={4}>
          {({ points: lines }) => (
            <>
              <Line points={lines.actual} color={palette.accent} strokeWidth={2} strokeCap="round" />
              <Line points={lines.projected} color={palette.accent} strokeWidth={2}>
                <DashPathEffect intervals={[6, 5]} />
              </Line>
            </>
          )}
        </CartesianChart>
      </View>
      <View className="flex-row justify-between border-t border-gray-200 pt-1">
        <Text className="text-xs text-gray-500">{formatDayLabel(`${month}-01`)}</Text>
        <Text className="text-xs text-gray-500">{t('insights.forecast.legend')}</Text>
        <Text className="text-xs text-gray-500">{formatDayLabel(`${month}-${lastDay}`)}</Text>
      </View>
    </View>
  );
}
