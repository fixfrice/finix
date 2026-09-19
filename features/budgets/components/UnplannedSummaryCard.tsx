import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Money from '../../../shared/components/Money';

type Props = { total: number };

export default function UnplannedSummaryCard({ total }: Props) {
  const { t } = useTranslation();
  if (total <= 0) return null;

  return (
    <View className="mx-4 mb-2 mt-2 rounded-xl bg-amber-50 px-4 py-3 dark:bg-amber-950">
      <Text className="text-xs font-semibold uppercase text-amber-700 dark:text-amber-300">
        {t('budgets.unplannedTotal')}
      </Text>
      <Money value={total} className="text-xl font-bold text-amber-800 dark:text-amber-200" />
    </View>
  );
}
