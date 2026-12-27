import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatMoney } from '../../../lib/money';
import { InfoButton } from '../../accounts/components/InfoCard';
import { FORECAST_FROM_DAY, type MonthForecast } from '../forecast';
import ForecastChart from './ForecastChart';
import type { CategoryById } from './GrowthCard';
import InsightCard from './InsightCard';

type Props = {
  /** Null in the first days of the month. */
  forecast: MonthForecast | null;
  month: string;
  categories: CategoryById;
  onOpenBudget: () => void;
};

export default function ForecastCard({ forecast, month, categories, onOpenBudget }: Props) {
  const { t } = useTranslation();
  if (!forecast) {
    return (
      <InsightCard title={t('insights.forecast.title')} headline={null}>
        <Text className="text-sm text-gray-500">{t('insights.forecast.tooEarly', { day: FORECAST_FROM_DAY })}</Text>
      </InsightCard>
    );
  }

  const { left, spent, projected, over, points } = forecast;
  return (
    <InsightCard
      title={t('insights.forecast.title')}
      headline={{ value: formatMoney(left), caption: t('insights.forecast.left'), isBad: left < 0 }}
    >
      <ForecastChart points={points} month={month} />
      <Text className="text-sm text-gray-700">
        {t('insights.forecast.spending', { spent: formatMoney(spent), projected: formatMoney(projected) })}
      </Text>
      {over.length > 0 ? (
        <View className="gap-1 rounded-2xl bg-red-50 p-3">
          <Text className="text-sm font-semibold text-red-700">{t('insights.forecast.over')}</Text>
          {over.map((o) => (
            <Text key={o.categoryId} className="text-sm text-red-700">
              {t('insights.forecast.overRow', { name: categories.get(o.categoryId)?.name ?? '?', amount: formatMoney(o.amount) })}
            </Text>
          ))}
        </View>
      ) : null}
      <InfoButton label={t('insights.forecast.openBudget')} onPress={onOpenBudget} />
    </InsightCard>
  );
}
