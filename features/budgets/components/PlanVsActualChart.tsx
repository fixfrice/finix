import { View } from 'react-native';
import { CartesianChart, BarGroup } from 'victory-native';
import { toMajorUnits } from '../../../lib/money';
import type { PlanVsActualRow } from '../../../db/queries';

type ChartDatum = { category: string; planned: number; actual: number };

type Props = {
  rows: PlanVsActualRow[];
};

// Deliberately no axis text labels: Skia text rendering needs an explicit bundled font via
// useFont(), which we don't have an asset for yet. Category names are already shown in the
// list rows right below this chart, so it works as a plain visual accent without them.
export default function PlanVsActualChart({ rows }: Props) {
  const data: ChartDatum[] = rows.map((r) => ({
    category: r.categoryName,
    planned: toMajorUnits(r.planned),
    actual: toMajorUnits(r.actual),
  }));

  if (data.length === 0) return null;

  return (
    <View style={{ height: 220 }} className="px-4">
      <CartesianChart data={data} xKey="category" yKeys={['planned', 'actual']} domainPadding={{ left: 20, right: 20, top: 20 }}>
        {({ points, chartBounds }) => (
          <BarGroup
            chartBounds={chartBounds}
            betweenGroupPadding={0.35}
            withinGroupPadding={0.15}
            roundedCorners={{ topLeft: 4, topRight: 4 }}
          >
            <BarGroup.Bar points={points.planned} color="#93c5fd" />
            <BarGroup.Bar points={points.actual} color="#2563eb" />
          </BarGroup>
        )}
      </CartesianChart>
    </View>
  );
}
