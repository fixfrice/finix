import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { SectionList, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getCategories, getPlanVsActual, getUnplannedTotal, type PlanVsActualRow } from '../../../db/queries';
import MonthSelector from '../../../shared/components/MonthSelector';
import { useSelectedMonthStore } from '../../../shared/store/useSelectedMonthStore';
import { useUndoStore } from '../../../shared/store/useUndoStore';
import { DEFAULT_CATEGORY_COLOR, DEFAULT_CATEGORY_ICON, type IoniconName } from '../../../shared/theme/categoryPresets';
import BudgetRow from '../components/BudgetRow';
import BudgetSummaryCard from '../components/BudgetSummaryCard';
import { summarizeBudget } from '../summary';
import type { BudgetsStackScreenProps } from '../../../navigation/types';

type Category = Awaited<ReturnType<typeof getCategories>>[number];

export default function BudgetOverviewScreen({ navigation }: BudgetsStackScreenProps<'BudgetOverview'>) {
  const { t } = useTranslation();
  const { month, nextMonth, prevMonth } = useSelectedMonthStore();
  const undone = useUndoStore((s) => s.undone);
  const [rows, setRows] = useState<PlanVsActualRow[]>([]);
  const [categories, setCategories] = useState<Map<number, Category>>(new Map());
  const [unplannedTotal, setUnplannedTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [planVsActual, all, unplanned] = await Promise.all([
      getPlanVsActual(getDb(), month),
      getCategories(getDb(), { includeArchived: true }),
      getUnplannedTotal(getDb(), month),
    ]);
    const byId = new Map(all.map((c) => [c.id, c]));
    // An archived category stays only in the months where it has a limit or spending.
    setRows(planVsActual.filter((r) => r.planned > 0 || r.actual > 0 || !byId.get(r.categoryId)?.isArchived));
    setCategories(byId);
    setUnplannedTotal(unplanned);
    setLoading(false);
  }, [month]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, undone])
  );

  const summary = useMemo(() => summarizeBudget(rows), [rows]);
  const sections = [
    { title: t('budgets.withLimit'), data: summary.limited },
    { title: t('budgets.withoutLimit'), data: summary.unlimited },
  ].filter((s) => s.data.length > 0);

  return (
    <SectionList
      className="flex-1 bg-[#f4f6fd]"
      sections={sections}
      keyExtractor={(item) => `plan-${item.categoryId}`}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ paddingBottom: 24 }}
      ListHeaderComponent={
        <View className="pt-2">
          <MonthSelector month={month} onPrev={prevMonth} onNext={nextMonth} />
          {loading ? null : <BudgetSummaryCard summary={summary} unplanned={unplannedTotal} />}
        </View>
      }
      renderSectionHeader={({ section }) => (
        <Text className="px-5 pb-2 pt-3 text-sm font-semibold text-slate-500">{section.title}</Text>
      )}
      renderItem={({ item }) => {
        const category = categories.get(item.categoryId);
        return (
          <BudgetRow
            row={item}
            icon={(category?.icon as IoniconName | null) ?? DEFAULT_CATEGORY_ICON}
            color={category?.color ?? DEFAULT_CATEGORY_COLOR}
            onPress={() =>
              navigation.navigate('BudgetCategoryForm', {
                categoryId: item.categoryId,
                categoryName: item.categoryName,
                month,
                currentPlanned: item.planned,
              })
            }
          />
        );
      }}
      ListEmptyComponent={!loading ? <Text className="mt-8 text-center text-gray-400">{t('budgets.empty')}</Text> : null}
    />
  );
}
