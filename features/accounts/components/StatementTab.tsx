import { useCallback, useMemo, useState } from 'react';
import { SectionList, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { signedEffectOnAccount } from '../../../db/balanceEffects';
import { getDb } from '../../../db/client';
import { getAccountTransactions, getCategories } from '../../../db/queries';
import { accounts } from '../../../db/schema';
import { formatMoney } from '../../../lib/money';
import { currentDate, formatDayLabel, formatFullDate } from '../../../shared/store/monthUtils';
import { rangeOf, type PeriodChoice } from '../../../shared/store/period';
import { useUndoStore } from '../../../shared/store/useUndoStore';
import TransactionRow from '../../transactions/components/TransactionRow';
import { groupByDate, operationView, statementTotals, type StatementContext } from '../statement';
import PeriodSelector from './PeriodSelector';

type StatementTabProps = {
  account: StatementContext['account'];
  period: PeriodChoice;
  onPeriodChange: (period: PeriodChoice) => void;
  onOpenTransaction: (id: number) => void;
};

async function loadStatement(accountId: number, period: PeriodChoice) {
  const db = getDb();
  const [rows, names, categories] = await Promise.all([
    getAccountTransactions(db, accountId, rangeOf(period, currentDate())),
    // Archived ones too: old operations still name them.
    db.select({ id: accounts.id, name: accounts.name }).from(accounts),
    getCategories(db, { includeArchived: true }),
  ]);
  return {
    rows,
    accountNames: new Map(names.map((a) => [a.id, a.name])),
    categories: new Map(categories.map((c) => [c.id, c])),
  };
}

export default function StatementTab({ account, period, onPeriodChange, onOpenTransaction }: StatementTabProps) {
  const { t } = useTranslation();
  const [data, setData] = useState<Awaited<ReturnType<typeof loadStatement>> | null>(null);

  const undone = useUndoStore((s) => s.undone);
  useFocusEffect(
    useCallback(() => {
      let stale = false;
      loadStatement(account.id, period).then((loaded) => {
        if (!stale) setData(loaded);
      });
      return () => {
        stale = true;
      };
    }, [account.id, period, undone])
  );

  const sections = useMemo(() => groupByDate(data?.rows ?? []), [data]);
  if (!data) return null;

  const context = { account, accountNames: data.accountNames, categories: data.categories };
  const { incoming, outgoing } = statementTotals(data.rows, account.id);
  const thisYear = currentDate().slice(0, 4);

  return (
    <SectionList
      sections={sections}
      keyExtractor={(row) => String(row.id)}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ paddingTop: 16, paddingBottom: 24 }}
      ListHeaderComponent={
        <View className="gap-3 pb-1">
          <PeriodSelector value={period} onChange={onPeriodChange} />
          <View className="flex-row items-center gap-3 px-4">
            <Text className="flex-1 text-lg font-bold text-gray-900">{t('statement.operations')}</Text>
            <View className="items-end">
              <Text className="text-sm font-semibold text-green-700">+{formatMoney(incoming)}</Text>
              <Text className="text-sm font-semibold text-red-600">−{formatMoney(outgoing)}</Text>
            </View>
          </View>
        </View>
      }
      renderSectionHeader={({ section: { date } }) => (
        <Text className="px-5 pb-2 pt-3 text-xs font-semibold uppercase text-slate-500">
          {date.slice(0, 4) === thisYear ? formatDayLabel(date) : formatFullDate(date)}
        </Text>
      )}
      renderItem={({ item }) => {
        const { kind, title, icon, color } = operationView(item, context);
        return (
          <TransactionRow
            label={title}
            subtitle={t(`statement.kind.${kind}`)}
            icon={icon}
            iconColor={color}
            amount={signedEffectOnAccount(item, account.id)}
            colorBySign
            isUnplanned={item.isUnplanned}
            onPress={() => onOpenTransaction(item.id)}
          />
        );
      }}
      ListEmptyComponent={<Text className="px-4 pt-8 text-center text-base text-gray-500">{t('statement.empty')}</Text>}
    />
  );
}
