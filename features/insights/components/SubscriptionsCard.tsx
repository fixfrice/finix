import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatMoney } from '../../../lib/money';
import { formatDayLabel } from '../../../shared/store/monthUtils';
import type { Subscription } from '../subscriptions';
import InsightCard from './InsightCard';

type Props = { subscriptions: Subscription[]; onMakeMandatory: (subscription: Subscription) => void };

export default function SubscriptionsCard({ subscriptions, onMakeMandatory }: Props) {
  const { t } = useTranslation();
  const yearly = subscriptions.reduce((sum, s) => sum + s.yearly, 0);

  return (
    <InsightCard
      title={t('insights.subscriptions.title')}
      headline={subscriptions.length > 0 ? { value: formatMoney(yearly), caption: t('insights.subscriptions.yearly') } : null}
    >
      {subscriptions.length === 0 ? <Text className="text-sm text-gray-500">{t('insights.subscriptions.empty')}</Text> : null}
      {subscriptions.map((s) => (
        <View key={s.transactionIds[0]} className="border-t border-gray-100 pt-3">
          <View className="flex-row items-center justify-between gap-3">
            <Text numberOfLines={1} className="flex-1 text-base font-semibold text-gray-900">
              {s.name}
            </Text>
            <Text className="text-base text-gray-900">{t('insights.subscriptions.rowYearly', { amount: formatMoney(s.yearly) })}</Text>
          </View>
          <Text className="text-sm text-gray-500">
            {t('insights.subscriptions.row', { amount: formatMoney(s.amount), date: formatDayLabel(s.date) })}
          </Text>
          <TouchableOpacity onPress={() => onMakeMandatory(s)} className="h-11 justify-center self-start">
            <Text className="text-sm font-semibold text-blue-600">{t('insights.subscriptions.makeMandatory')}</Text>
          </TouchableOpacity>
        </View>
      ))}
    </InsightCard>
  );
}
