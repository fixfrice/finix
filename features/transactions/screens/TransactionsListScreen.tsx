import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ScrollView, SectionList, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getTransactionsForMonth, getAccountsWithBalances, getCategories } from '../../../db/queries';
import MonthSelector from '../../../shared/components/MonthSelector';
import TransactionRow from '../components/TransactionRow';
import { displayAmount } from '../displayAmount';
import { useSelectedMonthStore } from '../../../shared/store/useSelectedMonthStore';
import { useTransactionFiltersStore } from '../store/useTransactionFiltersStore';
import type { TransactionsStackScreenProps } from '../../../navigation/types';

type TransactionListRow = Awaited<ReturnType<typeof getTransactionsForMonth>>[number];
type Account = Awaited<ReturnType<typeof getAccountsWithBalances>>[number];
type Category = Awaited<ReturnType<typeof getCategories>>[number];

export default function TransactionsListScreen({ navigation }: TransactionsStackScreenProps<'TransactionsList'>) {
  const { t } = useTranslation();
  const { month, nextMonth, prevMonth } = useSelectedMonthStore();
  const { accountId, unplannedOnly, setAccountId, setUnplannedOnly } = useTransactionFiltersStore();

  const [rows, setRows] = useState<TransactionListRow[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [tx, acc, cat] = await Promise.all([
      getTransactionsForMonth(getDb(), { month, accountId, unplannedOnly }),
      getAccountsWithBalances(getDb()),
      // includeArchived: true -- this list resolves category names for historical
      // transactions, which may reference a category that's since been archived. Excluding
      // archived ones here would break those labels, unlike the transaction form's category
      // picker (getCategories() with no args), which correctly hides them from new entries.
      getCategories(getDb(), { includeArchived: true }),
    ]);
    setRows(tx);
    setAccounts(acc);
    setCategories(cat);
    setLoading(false);
  }, [month, accountId, unplannedOnly]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const accountNameById = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const categoryNameById = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const labelFor = useCallback(
    (row: TransactionListRow): string => {
      if (row.type === 'transfer') {
        const from = accountNameById.get(row.accountId) ?? '?';
        const to = row.toAccountId != null ? accountNameById.get(row.toAccountId) ?? '?' : '?';
        return `${from} → ${to}`;
      }
      return row.categoryId != null ? categoryNameById.get(row.categoryId) ?? '?' : accountNameById.get(row.accountId) ?? '?';
    },
    [accountNameById, categoryNameById]
  );

  const sections = useMemo(() => {
    const byDate = new Map<string, TransactionListRow[]>();
    for (const row of rows) {
      const list = byDate.get(row.date) ?? [];
      list.push(row);
      byDate.set(row.date, list);
    }
    return Array.from(byDate.entries())
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([date, data]) => ({ title: date, data }));
  }, [rows]);

  return (
    <View className="flex-1 bg-white dark:bg-black">
      <MonthSelector month={month} onPrev={prevMonth} onNext={nextMonth} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="max-h-12 flex-grow-0 px-4">
        <View className="flex-row items-center gap-2 pb-2">
          <TouchableOpacity
            onPress={() => setAccountId(null)}
            className={`rounded-full px-3 py-1.5 ${accountId === null ? 'bg-blue-600' : 'bg-gray-100 dark:bg-gray-800'}`}
          >
            <Text className={accountId === null ? 'text-sm text-white' : 'text-sm text-gray-700 dark:text-gray-300'}>
              {t('transactions.filterAllAccounts')}
            </Text>
          </TouchableOpacity>
          {accounts.map((a) => (
            <TouchableOpacity
              key={a.id}
              onPress={() => setAccountId(a.id)}
              className={`rounded-full px-3 py-1.5 ${accountId === a.id ? 'bg-blue-600' : 'bg-gray-100 dark:bg-gray-800'}`}
            >
              <Text className={accountId === a.id ? 'text-sm text-white' : 'text-sm text-gray-700 dark:text-gray-300'}>
                {a.name}
              </Text>
            </TouchableOpacity>
          ))}
          <View className="flex-row items-center gap-1.5 pl-2">
            <Text className="text-sm text-gray-700 dark:text-gray-300">{t('transactions.filterUnplannedOnly')}</Text>
            <Switch value={unplannedOnly} onValueChange={setUnplannedOnly} />
          </View>
        </View>
      </ScrollView>

      <SectionList
        sections={sections}
        keyExtractor={(item) => `tx-${item.id}`}
        renderItem={({ item }) => {
          const { value, signed } = displayAmount(item, accountId);
          return (
            <TransactionRow
              label={labelFor(item)}
              amount={value}
              colorBySign={signed}
              isUnplanned={item.isUnplanned}
              onPress={() => navigation.navigate('TransactionForm', { id: item.id })}
            />
          );
        }}
        renderSectionHeader={({ section }) => (
          <Text className="bg-gray-50 px-4 py-2 text-xs font-semibold uppercase text-gray-500 dark:bg-gray-900 dark:text-gray-400">
            {section.title}
          </Text>
        )}
        ListEmptyComponent={!loading ? <Text className="mt-8 text-center text-gray-400">{t('transactions.empty')}</Text> : null}
        contentContainerStyle={{ paddingBottom: 96 }}
      />

      <TouchableOpacity
        onPress={() => navigation.navigate('TransactionForm', undefined)}
        accessibilityLabel={t('transactions.add')}
        className="absolute bottom-6 right-6 h-14 w-14 items-center justify-center rounded-full bg-blue-600 shadow-lg"
      >
        <Text className="text-3xl leading-none text-white">+</Text>
      </TouchableOpacity>
    </View>
  );
}
