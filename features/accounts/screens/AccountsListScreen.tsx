import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { SectionList, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getAccountsWithBalances, getDepositSummaries, type DepositSummary } from '../../../db/queries';
import { formatMoney, formatRate } from '../../../lib/money';
import { currentDate } from '../../../shared/store/monthUtils';
import Money from '../../../shared/components/Money';
import AccountRow from '../components/AccountRow';
import type { AccountsStackScreenProps } from '../../../navigation/types';

type Account = Awaited<ReturnType<typeof getAccountsWithBalances>>[number];

export default function AccountsListScreen({ navigation }: AccountsStackScreenProps<'AccountsList'>) {
  const { t } = useTranslation();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [deposits, setDeposits] = useState(new Map<number, DepositSummary>());
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [rows, summaries] = await Promise.all([getAccountsWithBalances(getDb()), getDepositSummaries(getDb(), currentDate())]);
    setAccounts(rows);
    setDeposits(summaries);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const netWorth = accounts.reduce((sum, a) => sum + (a.balance ?? 0), 0);
  const sections = [
    { title: t('accounts.groupCash'), data: accounts.filter((a) => a.type === 'cash' || a.type === 'card') },
    { title: t('accounts.groupDeposit'), data: accounts.filter((a) => a.type === 'deposit') },
  ].filter((s) => s.data.length > 0);

  const depositSubtitle = (id: number) => {
    const summary = deposits.get(id);
    if (!summary) return t('deposits.noTerms');
    return t('deposits.card', {
      rate: summary.rateBps != null ? formatRate(summary.rateBps) : '—',
      accrued: formatMoney(summary.accruedThisMonth),
    });
  };

  return (
    <View className="flex-1 bg-white dark:bg-slate-950">
      <SectionList
        sections={sections}
        keyExtractor={(item) => `account-${item.id}`}
        ListHeaderComponent={
          <View className="mb-2 mt-4 items-center gap-1 rounded-2xl border border-gray-100 bg-gray-50 p-6 dark:border-slate-800 dark:bg-slate-900">
            <Text className="text-sm text-gray-500 dark:text-slate-400">{t('accounts.netWorth')}</Text>
            <Money value={netWorth} className="text-4xl font-bold text-gray-900 dark:text-white" />
          </View>
        }
        renderItem={({ item }) => (
          <AccountRow
            name={item.name}
            type={item.type}
            balance={item.balance ?? 0}
            subtitle={item.type === 'deposit' ? depositSubtitle(item.id) : undefined}
            onPress={() =>
              item.type === 'deposit'
                ? navigation.navigate('DepositDetail', { accountId: item.id })
                : navigation.navigate('AccountForm', { id: item.id })
            }
          />
        )}
        renderSectionHeader={({ section }) => (
          <Text className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-slate-500">
            {section.title}
          </Text>
        )}
        ListFooterComponent={
          <TouchableOpacity onPress={() => navigation.navigate('DepositForm', undefined)} className="mt-2 self-start">
            <Text className="text-base font-semibold text-blue-600 dark:text-blue-400">+ {t('deposits.add')}</Text>
          </TouchableOpacity>
        }
        ListEmptyComponent={
          !loading ? (
            <Text className="mt-8 text-center text-gray-400 dark:text-slate-500">{t('accounts.empty')}</Text>
          ) : null
        }
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 96 }}
      />

      <TouchableOpacity
        onPress={() => navigation.navigate('AccountForm', undefined)}
        accessibilityLabel={t('accounts.addAccount')}
        className="absolute bottom-6 right-6 h-14 w-14 items-center justify-center rounded-full bg-blue-600 shadow-lg"
      >
        <Text className="text-3xl leading-none text-white">+</Text>
      </TouchableOpacity>
    </View>
  );
}
