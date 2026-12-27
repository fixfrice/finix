import Segmented from '../../../shared/components/Segmented';
import type { DayCount } from '../interest';

const OPTIONS: { value: DayCount; label: string }[] = [
  { value: 360, label: '360' },
  { value: 365, label: '365' },
];

export default function DayCountField({ value, onChange }: { value: DayCount; onChange: (value: DayCount) => void }) {
  return <Segmented value={value} options={OPTIONS} onChange={onChange} />;
}
