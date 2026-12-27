import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getAccountsWithBalances, getCushion, getDepositTerms, getUpcomingEnds, type Cushion, type Terms } from '../../../db/queries';
import Money from '../../../shared/components/Money';
import { currentDate, formatFullDate } from '../../../shared/store/monthUtils';
import { useUndoStore } from '../../../shared/store/useUndoStore';
import { palette } from '../../../shared/theme/colors';
import { nextRenewal } from '../../deposits/schedule';
import CushionCard from '../../deposits/components/CushionCard';
import EndBanner from '../../deposits/components/EndBanner';
import type { DepositEnd } from '../../deposits/reminders';
import AccountRow from '../components/AccountRow';
import type { AccountsStackScreenProps } from '../../../navigation/types';

type Account = Awaited<ReturnType<typeof getAccountsWithBalances>>[number];

export default function AccountsListScreen({ navigation }: AccountsStackScreenProps<'AccountsList'>) {
  const { t } = useTranslation();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [terms, setTerms] = useState(new Map<number, Terms>());

  const [ends, setEnds] = useState<DepositEnd[]>([]);
  const [cushion, setCushion] = useState<Cushion | null>(null);

  const undone = useUndoStore((s) => s.undone);
  const load = useCallback(async () => {
    const db = getDb();
    const today = currentDate();
    const [rows, depositTerms, upcoming, plan] = await Promise.all([
      getAccountsWithBalances(db),
      getDepositTerms(db),
      getUpcomingEnds(db, today),
      getCushion(db, today),
    ]);
    setAccounts(rows);
    setTerms(depositTerms);
    setEnds(upcoming);
    setCushion(plan);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, undone])
  );

  const subtitleOf = (account: Account) => {
    if (account.type === 'cash') return t('accounts.typeCash');
    if (account.type === 'card') return account.cardLast4 ? `*${account.cardLast4}` : t('accounts.typeCard');
    const deposit = terms.get(account.id);
    if (!deposit) return t('deposits.noTermsShort');
    const { autoRenew, maturesAt } = deposit;
    if (autoRenew) return t('deposits.renewsShort', { date: formatFullDate(nextRenewal(deposit, currentDate())!) });
    return maturesAt ? t('deposits.until', { date: formatFullDate(maturesAt) }) : t('deposits.noMaturity');
  };

  const groups = [
    {
      title: t('accounts.groupCash'),
      data: accounts.filter((a) => a.type !== 'deposit'),
      open: (accountId: number) => navigation.navigate('AccountDetail', { accountId }),
      addLabel: t('accounts.addAccount'),
      add: () => navigation.navigate('AccountForm'),
    },
    {
      title: t('accounts.groupDeposit'),
      data: accounts.filter((a) => a.type === 'deposit'),
      open: (accountId: number) => navigation.navigate('DepositDetail', { accountId }),
      addLabel: t('deposits.open'),
      add: () => navigation.navigate('DepositForm'),
    },
  ];

  return (
    <ScrollView style={{ backgroundColor: palette.background }} contentContainerClassName="gap-3 pb-6">
      <View className="items-center gap-1 bg-white px-4 py-5">
        <Text className="text-sm text-gray-500">{t('accounts.netWorth')}</Text>
        <Money
          value={accounts.reduce((sum, a) => sum + (a.balance ?? 0), 0)}
          className="text-4xl font-bold text-gray-900"
          numberOfLines={1}
          adjustsFontSizeToFit
        />
      </View>

      {ends.length > 0 ? (
        <View className="gap-2 px-4">
          {ends.map((end) => (
            <EndBanner key={end.accountId} end={end} onPress={() => navigation.navigate('DepositDetail', { accountId: end.accountId })} />
          ))}
        </View>
      ) : null}

      {groups.map((group) => (
        <View key={group.title} className="bg-white pb-1 pt-4">
          <Text className="px-4 pb-1 text-lg font-bold text-gray-900">{group.title}</Text>
          {group.data.map((account) => (
            <AccountRow
              key={account.id}
              name={account.name}
              type={account.type}
              balance={account.balance ?? 0}
              subtitle={subtitleOf(account)}
              onPress={() => group.open(account.id)}
            />
          ))}
          <TouchableOpacity onPress={group.add} className="flex-row items-center gap-3 px-4 py-3">
            <View className="h-11 w-11 items-center justify-center rounded-xl bg-blue-50">
              <Ionicons name="add" size={24} color={palette.accent} />
            </View>
            <Text className="text-base font-medium text-blue-600">{group.addLabel}</Text>
          </TouchableOpacity>
        </View>
      ))}

      {cushion && accounts.length > 0 ? (
        <CushionCard
          cushion={cushion}
          onTransfer={(preset) => navigation.navigate('TransactionWizard', preset)}
          onOpenDeposit={() => navigation.navigate('DepositForm')}
          onAddObligations={() => navigation.navigate('BudgetsTab', { screen: 'BudgetOverview' })}
        />
      ) : null}
    </ScrollView>
  );
}
