import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { getCategories } from '../../../db/queries';
import { formatMoney } from '../../../lib/money';
import IconBadge from '../../../shared/components/IconBadge';
import { DEFAULT_CATEGORY_COLOR, DEFAULT_CATEGORY_ICON, type IoniconName } from '../../../shared/theme/categoryPresets';
import type { Growth } from '../trends';
import InsightCard from './InsightCard';

export type CategoryById = Map<number, Awaited<ReturnType<typeof getCategories>>[number]>;

type Props = {
  /** Null while the history is too short. */
  growth: Growth[] | null;
  categories: CategoryById;
  onOpen: (categoryId: number) => void;
};

export default function GrowthCard({ growth, categories, onOpen }: Props) {
  const { t } = useTranslation();
  const signed = (amount: number) => formatMoney(amount, { signDisplay: 'always' });
  const total = growth?.reduce((sum, g) => sum + g.increase, 0) ?? 0;

  return (
    <InsightCard title={t('insights.growth.title')} headline={total > 0 ? { value: signed(total), caption: t('insights.growth.total') } : null}>
      {!growth?.length ? (
        <Text className="text-sm text-gray-500">{t(growth ? 'insights.growth.empty' : 'insights.growth.noHistory')}</Text>
      ) : null}
      {growth?.map((g) => {
        const category = categories.get(g.categoryId);
        return (
          <TouchableOpacity key={g.categoryId} onPress={() => onOpen(g.categoryId)} className="flex-row items-center gap-3 py-1">
            <IconBadge
              icon={(category?.icon as IoniconName | null) ?? DEFAULT_CATEGORY_ICON}
              color={category?.color ?? DEFAULT_CATEGORY_COLOR}
              size={40}
            />
            <View className="flex-1">
              <Text numberOfLines={1} className="text-base font-semibold text-gray-900">
                {category?.name ?? '?'}
              </Text>
              <Text className="text-sm text-gray-500">{t('insights.growth.average', { amount: formatMoney(g.average) })}</Text>
            </View>
            <View className="items-end">
              <Text className="text-base font-semibold text-red-600">{signed(g.increase)}</Text>
              <Text className="text-sm text-gray-500">+{g.percent}%</Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </InsightCard>
  );
}
