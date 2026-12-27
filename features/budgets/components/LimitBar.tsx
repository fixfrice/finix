import { View } from 'react-native';
import { limitState } from '../summary';

const COLORS = { ok: 'bg-green-500', near: 'bg-amber-500', over: 'bg-red-500' };

export default function LimitBar({ spent, planned }: { spent: number; planned: number }) {
  return (
    <View className="h-2.5 overflow-hidden rounded-full bg-gray-100">
      <View
        className={`h-2.5 rounded-full ${COLORS[limitState(spent, planned)]}`}
        style={{ width: `${Math.min(Math.max(spent / planned, 0), 1) * 100}%` }}
      />
    </View>
  );
}
