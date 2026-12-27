import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Goal } from '../../../db/queries';
import { formatMoney } from '../../../lib/money';
import { formatFullDate } from '../../../shared/store/monthUtils';
import { InfoButton } from '../../accounts/components/InfoCard';
import InsightCard from './InsightCard';

type Props = { goals: Goal[]; onAdd: () => void; onEdit: (id: number) => void; onTopUp: (goal: Goal) => void };

export default function GoalsCard({ goals, onAdd, onEdit, onTopUp }: Props) {
  const { t } = useTranslation();
  const active = goals.filter((g) => g.plan.status === 'active');
  const monthly = active.reduce((sum, g) => sum + g.plan.monthly, 0);

  return (
    <InsightCard
      title={t('goals.title')}
      headline={active.length > 0 ? { value: formatMoney(monthly), caption: t('goals.monthly') } : null}
    >
      {goals.length === 0 ? <Text className="text-sm text-gray-500">{t('goals.empty')}</Text> : null}
      {goals.map((goal) => {
        const { status, covered, missing, monthly: payment } = goal.plan;
        return (
          <View key={goal.id} className="border-t border-gray-100 pt-3">
            <TouchableOpacity onPress={() => onEdit(goal.id)} className="gap-2">
              <View className="flex-row items-center justify-between gap-3">
                <Text numberOfLines={1} className="flex-1 text-base font-semibold text-gray-900">
                  {goal.name}
                </Text>
                <Text className="text-sm text-gray-500">{goal.accountName}</Text>
              </View>
              <View className="h-2.5 overflow-hidden rounded-full bg-gray-100">
                <View className="h-2.5 rounded-full bg-green-500" style={{ width: `${(covered / goal.targetAmount) * 100}%` }} />
              </View>
              <Text className="text-sm text-gray-700">
                {t('goals.progress', { covered: formatMoney(covered), target: formatMoney(goal.targetAmount) })}
              </Text>
              <Text className={`text-sm ${status === 'overdue' ? 'text-red-600' : 'text-gray-500'}`}>
                {t(`goals.status.${status}`, {
                  date: formatFullDate(goal.targetDate),
                  monthly: formatMoney(payment),
                  missing: formatMoney(missing),
                })}
              </Text>
            </TouchableOpacity>
            {status === 'reached' ? null : (
              <TouchableOpacity onPress={() => onTopUp(goal)} className="h-11 justify-center self-start">
                <Text className="text-sm font-semibold text-blue-600">{t('goals.topUp')}</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}
      <InfoButton label={t('goals.add')} onPress={onAdd} />
    </InsightCard>
  );
}
