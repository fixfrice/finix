import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Money from '../../../shared/components/Money';
import type { PlanVsActualRow as PlanVsActualRowData } from '../../../db/queries';

type Props = {
  row: PlanVsActualRowData;
  onPress: () => void;
};

export default function PlanVsActualRow({ row, onPress }: Props) {
  const { t } = useTranslation();
  const overspend = row.delta > 0;
  const progress = row.planned > 0 ? row.actual / row.planned : row.actual > 0 ? 1 : 0;

  return (
    <TouchableOpacity onPress={onPress} className="border-b border-gray-100 px-4 py-3 dark:border-gray-800">
      <View className="flex-row items-center justify-between">
        <Text className="text-base text-gray-900 dark:text-gray-100">{row.categoryName}</Text>
        <Money value={row.actual} className="text-base font-medium text-gray-900 dark:text-gray-100" />
      </View>

      <View className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
        <View
          className={`h-2 rounded-full ${overspend ? 'bg-red-500' : 'bg-green-500'}`}
          style={{ width: `${Math.min(progress, 1) * 100}%` }}
        />
      </View>

      <View className="mt-1 flex-row items-center justify-between">
        <Text className="text-xs text-gray-500 dark:text-gray-400">
          {t('budgets.planned')}: <Money value={row.planned} />
        </Text>
        {overspend ? (
          <Text className="text-xs font-medium text-red-600 dark:text-red-400">
            {t('budgets.overspend')}: <Money value={row.delta} signDisplay="always" />
          </Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}
