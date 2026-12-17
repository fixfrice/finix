import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { FlatList, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getPlanVsActual, getUnplannedTotal, type PlanVsActualRow as PlanVsActualRowData } from '../../../db/queries';
import MonthSelector from '../../../shared/components/MonthSelector';
import { useSelectedMonthStore } from '../../../shared/store/useSelectedMonthStore';
import PlanVsActualRow from '../components/PlanVsActualRow';
import PlanVsActualChart from '../components/PlanVsActualChart';
import UnplannedSummaryCard from '../components/UnplannedSummaryCard';
import type { BudgetsStackScreenProps } from '../../../navigation/types';

export default function BudgetOverviewScreen({ navigation }: BudgetsStackScreenProps<'BudgetOverview'>) {
  const { t } = useTranslation();
  const { month, nextMonth, prevMonth } = useSelectedMonthStore();
  const [rows, setRows] = useState<PlanVsActualRowData[]>([]);
  const [unplannedTotal, setUnplannedTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [planVsActual, unplanned] = await Promise.all([getPlanVsActual(getDb(), month), getUnplannedTotal(getDb(), month)]);
    setRows(planVsActual);
    setUnplannedTotal(unplanned);
    setLoading(false);
  }, [month]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  return (
    <View className="flex-1 bg-white dark:bg-black">
      <MonthSelector month={month} onPrev={prevMonth} onNext={nextMonth} />
      <UnplannedSummaryCard total={unplannedTotal} />
      <PlanVsActualChart rows={rows} />
      <FlatList
        data={rows}
        keyExtractor={(item) => `plan-${item.categoryId}`}
        renderItem={({ item }) => (
          <PlanVsActualRow
            row={item}
            onPress={() =>
              navigation.navigate('BudgetCategoryForm', {
                categoryId: item.categoryId,
                categoryName: item.categoryName,
                month,
                currentPlanned: item.planned,
              })
            }
          />
        )}
        ListEmptyComponent={!loading ? <Text className="mt-8 text-center text-gray-400">{t('budgets.empty')}</Text> : null}
      />
    </View>
  );
}
