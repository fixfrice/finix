import { Text, TouchableOpacity, View } from 'react-native';
import { formatMonthLabel } from '../store/monthUtils';

type MonthSelectorProps = {
  month: string;
  onPrev: () => void;
  onNext: () => void;
};

export default function MonthSelector({ month, onPrev, onNext }: MonthSelectorProps) {
  return (
    <View className="flex-row items-center justify-center gap-4 py-2">
      <TouchableOpacity onPress={onPrev} hitSlop={12} accessibilityLabel="Предыдущий месяц">
        <Text className="px-3 text-2xl text-gray-700 dark:text-gray-300">‹</Text>
      </TouchableOpacity>
      <Text className="min-w-[140px] text-center text-base font-semibold text-gray-900 dark:text-gray-100">
        {formatMonthLabel(month)}
      </Text>
      <TouchableOpacity onPress={onNext} hitSlop={12} accessibilityLabel="Следующий месяц">
        <Text className="px-3 text-2xl text-gray-700 dark:text-gray-300">›</Text>
      </TouchableOpacity>
    </View>
  );
}
