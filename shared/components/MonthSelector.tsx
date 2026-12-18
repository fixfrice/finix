import { Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { formatMonthLabel } from '../store/monthUtils';

type MonthSelectorProps = {
  month: string;
  onPrev: () => void;
  onNext: () => void;
  /** Tapping the month itself, e.g. to jump back to the current one. */
  onPressMonth?: () => void;
  monthAccessibilityLabel?: string;
};

const pill = 'items-center justify-center rounded-full border border-gray-100 bg-white dark:border-slate-700 dark:bg-slate-800';
const shadow = { shadowColor: '#1e3a8a', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 };

export default function MonthSelector({ month, onPrev, onNext, onPressMonth, monthAccessibilityLabel }: MonthSelectorProps) {
  const iconColor = useTheme().dark ? '#e2e8f0' : '#111827';
  return (
    <View className="flex-row items-center gap-3 px-4 py-2">
      <TouchableOpacity onPress={onPrev} className={`h-12 w-12 ${pill}`} style={shadow} accessibilityLabel="Предыдущий месяц">
        <Ionicons name="chevron-back" size={20} color={iconColor} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={onPressMonth}
        disabled={!onPressMonth}
        className={`h-12 flex-1 flex-row gap-2 ${pill}`}
        style={shadow}
        accessibilityLabel={monthAccessibilityLabel}
      >
        <Ionicons name="calendar-outline" size={18} color={iconColor} />
        <Text className="text-base font-semibold text-gray-900 dark:text-gray-100">{formatMonthLabel(month)}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onNext} className={`h-12 w-12 ${pill}`} style={shadow} accessibilityLabel="Следующий месяц">
        <Ionicons name="chevron-forward" size={20} color={iconColor} />
      </TouchableOpacity>
    </View>
  );
}
