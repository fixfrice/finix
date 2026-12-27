import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatMoney } from '../../../lib/money';
import type { PlanVsActualRow } from '../../../db/queries';
import IconBadge from '../../../shared/components/IconBadge';
import type { IoniconName } from '../../../shared/theme/categoryPresets';
import LimitBar from './LimitBar';

type Props = {
  row: PlanVsActualRow;
  icon: IoniconName;
  color: string;
  onPress: () => void;
};

export default function BudgetRow({ row, icon, color, onPress }: Props) {
  const { t } = useTranslation();
  const { planned, actual, categoryName } = row;
  const left = planned - actual;

  return (
    <TouchableOpacity onPress={onPress} className="mx-4 mb-2 flex-row items-center gap-3 rounded-2xl bg-white px-4 py-4">
      <IconBadge icon={icon} color={color} size={44} />
      {planned > 0 ? (
        <View className="flex-1 gap-2">
          <View className="flex-row items-center justify-between gap-2">
            <Text numberOfLines={1} className="flex-shrink text-base font-semibold text-gray-900">
              {categoryName}
            </Text>
            <Text className={`text-sm font-semibold ${left < 0 ? 'text-red-600' : 'text-green-700'}`}>
              {t(left < 0 ? 'budgets.over' : 'budgets.left', { amount: formatMoney(Math.abs(left)) })}
            </Text>
          </View>
          <LimitBar spent={actual} planned={planned} />
          <Text className="text-xs text-gray-500">
            {t('budgets.spentOf', { spent: formatMoney(actual), planned: formatMoney(planned) })}
          </Text>
        </View>
      ) : (
        <>
          <View className="flex-1">
            <Text numberOfLines={1} className="text-base font-semibold text-gray-900">
              {categoryName}
            </Text>
            <Text className="text-sm text-gray-500">{t('budgets.spent', { amount: formatMoney(actual) })}</Text>
          </View>
          <Text className="text-sm font-semibold text-blue-600">{t('budgets.addLimit')}</Text>
        </>
      )}
    </TouchableOpacity>
  );
}
