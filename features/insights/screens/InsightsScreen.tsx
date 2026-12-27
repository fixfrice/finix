import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ScrollView } from 'react-native';
import { getDb } from '../../../db/client';
import { getCategories, getGrowingCategories, getSubscriptions } from '../../../db/queries';
import { currentDate, currentMonth } from '../../../shared/store/monthUtils';
import { useSelectedMonthStore } from '../../../shared/store/useSelectedMonthStore';
import { useUndoStore } from '../../../shared/store/useUndoStore';
import { palette } from '../../../shared/theme/colors';
import { useTransactionFiltersStore } from '../../transactions/store/useTransactionFiltersStore';
import GrowthCard from '../components/GrowthCard';
import SubscriptionsCard from '../components/SubscriptionsCard';
import type { InsightsStackScreenProps } from '../../../navigation/types';

async function loadInsights() {
  const db = getDb();
  const today = currentDate();
  const [subscriptions, growth, categories] = await Promise.all([
    getSubscriptions(db, today),
    getGrowingCategories(db, today.slice(0, 7)),
    getCategories(db, { includeArchived: true }),
  ]);
  return { subscriptions, growth, categories: new Map(categories.map((c) => [c.id, c])) };
}

export default function InsightsScreen({ navigation }: InsightsStackScreenProps<'Insights'>) {
  const [insights, setInsights] = useState<Awaited<ReturnType<typeof loadInsights>> | null>(null);
  const undone = useUndoStore((s) => s.undone);
  const setMonth = useSelectedMonthStore((s) => s.setMonth);
  const showCategory = useTransactionFiltersStore((s) => s.showCategory);

  useFocusEffect(
    useCallback(() => {
      void loadInsights().then(setInsights);
    }, [undone])
  );

  const openCategory = (categoryId: number) => {
    setMonth(currentMonth());
    showCategory(categoryId);
    navigation.navigate('TransactionsTab', { screen: 'TransactionsList' });
  };

  if (!insights) return null;
  return (
    <ScrollView style={{ backgroundColor: palette.background }} contentContainerClassName="gap-3 p-4">
      <SubscriptionsCard
        subscriptions={insights.subscriptions}
        onMakeMandatory={(from) => navigation.navigate('RecurringForm', { from })}
      />
      <GrowthCard growth={insights.growth} categories={insights.categories} onOpen={openCategory} />
    </ScrollView>
  );
}
