import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatMoney } from '../../../lib/money';
import type { BudgetSummary } from '../summary';
import LimitBar from './LimitBar';

type Props = { summary: BudgetSummary<unknown>; unplanned: number };

export default function BudgetSummaryCard({ summary, unplanned }: Props) {
  const { t } = useTranslation();
  const { planned, spent, spentWithoutLimit } = summary;
  const hasLimits = planned > 0;
  const left = planned - spent;

  return (
    <View className="mx-4 mb-2 mt-2 gap-3 rounded-3xl bg-white p-5">
      <View>
        <Text className="text-sm text-gray-500">
          {t(!hasLimits ? 'budgets.spentMonth' : left < 0 ? 'budgets.overspend' : 'budgets.leftMonth')}
        </Text>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          className={`text-4xl font-bold ${hasLimits && left < 0 ? 'text-red-600' : 'text-gray-900'}`}
        >
          {formatMoney(hasLimits ? Math.abs(left) : spentWithoutLimit)}
        </Text>
      </View>

      {hasLimits ? (
        <>
          <LimitBar spent={spent} planned={planned} />
          <Text className="text-sm text-gray-600">
            {t('budgets.spentOf', { spent: formatMoney(spent), planned: formatMoney(planned) })}
          </Text>
          {spentWithoutLimit > 0 ? (
            <Text className="text-sm text-gray-600">
              {t('budgets.spentWithoutLimit', { amount: formatMoney(spentWithoutLimit) })}
            </Text>
          ) : null}
        </>
      ) : (
        <Text className="text-sm text-gray-600">{t('budgets.noLimitsHint')}</Text>
      )}
      {unplanned > 0 ? (
        <Text className="text-sm text-amber-700">{t('budgets.unplannedOf', { amount: formatMoney(unplanned) })}</Text>
      ) : null}
    </View>
  );
}
