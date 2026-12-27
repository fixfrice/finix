import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getAccountsWithBalances, getDepositDetails, getTransactionsForMonth } from '../../../db/queries';
import { setDepositRate } from '../../../db/writes';
import { formatMoney, formatRate } from '../../../lib/money';
import { writeErrorText } from '../../../shared/writeErrorText';
import { parseRate } from '../termsForm';
import { currentDate } from '../../../shared/store/monthUtils';
import Money from '../../../shared/components/Money';
import DateField from '../../../shared/components/DateField';
import TransactionRow from '../../transactions/components/TransactionRow';
import { displayAmount } from '../../transactions/displayAmount';
import { historyKind } from '../history';
import { useUndoStore } from '../../../shared/store/useUndoStore';
import type { AccountsStackScreenProps } from '../../../navigation/types';

type Details = NonNullable<Awaited<ReturnType<typeof getDepositDetails>>>;
type HistoryRow = Awaited<ReturnType<typeof getTransactionsForMonth>>[number];

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="flex-row items-center justify-between">
      <Text className="text-sm text-gray-500">{label}</Text>
      {children}
    </View>
  );
}

export default function DepositDetailScreen({ route, navigation }: AccountsStackScreenProps<'DepositDetail'>) {
  const { t } = useTranslation();
  const { accountId } = route.params;
  const [details, setDetails] = useState<Details | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [names, setNames] = useState(new Map<number, string>());
  const [rateText, setRateText] = useState('');
  const [rateFrom, setRateFrom] = useState(currentDate());
  const [error, setError] = useState<string | null>(null);

  const undone = useUndoStore((s) => s.undone);
  const load = useCallback(async () => {
    const db = getDb();
    const [d, rows, accounts] = await Promise.all([
      getDepositDetails(db, accountId, currentDate()),
      getTransactionsForMonth(db, { accountId }),
      getAccountsWithBalances(db),
    ]);
    setDetails(d);
    setHistory(rows);
    setNames(new Map(accounts.map((a) => [a.id, a.name])));
  }, [accountId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, undone])
  );

  useEffect(() => {
    navigation.setOptions({
      title: details?.account.name ?? '',
      headerRight: () => (
        <TouchableOpacity onPress={() => navigation.navigate('AccountForm', { id: accountId })}>
          <Text className="text-base text-blue-600">{t('common.edit')}</Text>
        </TouchableOpacity>
      ),
    });
  }, [accountId, details?.account.name, navigation, t]);

  const handleRateChange = async () => {
    setError(null);
    const bps = parseRate(rateText);
    if (typeof bps === 'string') return setError(t(bps));
    try {
      await setDepositRate(getDb(), accountId, rateFrom, bps, currentDate());
    } catch (e) {
      console.warn('[deposits] rate change failed', e);
      return setError(writeErrorText(e, t) ?? t('common.saveFailed'));
    }
    setRateText('');
    load();
  };

  const labelFor = (row: HistoryRow) => {
    const kind = historyKind(row, accountId);
    if (kind === 'topUp') return `${t('deposits.topUpLabel')} · ${names.get(row.accountId) ?? '?'}`;
    if (kind === 'withdraw') return `${t('deposits.withdrawLabel')} · ${names.get(row.toAccountId!) ?? '?'}`;
    if (kind === 'interest') return `${t('deposits.interestLabel')} · ${row.date}`;
    return row.note ?? row.date;
  };

  if (!details) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text className="text-gray-400">{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="gap-4 p-4">
      <View className="gap-2 rounded-2xl border border-gray-100 bg-gray-50 p-4">
        <Stat label={t('deposits.balance')}>
          <Money value={details.balance} className="text-2xl font-bold text-gray-900" />
        </Stat>
        {details.terms ? (
          <>
            <Stat label={t('deposits.currentRate')}>
              <Text className="text-base text-gray-900">
                {details.currentRateBps != null ? formatRate(details.currentRateBps) : '—'}
              </Text>
            </Stat>
            <Stat label={t('deposits.accruedTotal')}>
              <Money value={details.accruedTotal} className="text-base text-gray-900" />
            </Stat>
            {details.nextAccrual ? (
              <Stat label={t('deposits.nextAccrual')}>
                <Text className="text-base text-gray-900">
                  {formatMoney(details.nextAccrual.amount)}, {details.nextAccrual.date}
                </Text>
              </Stat>
            ) : null}
            <Stat label={t('deposits.forecast')}>
              <Money value={details.forecast} className="text-base text-gray-900" />
            </Stat>
          </>
        ) : (
          <>
            <Text className="text-sm text-gray-500">{t('deposits.noTerms')}</Text>
            <TouchableOpacity onPress={() => navigation.navigate('DepositForm', { accountId })}>
              <Text className="text-base font-semibold text-blue-600">{t('deposits.setTerms')}</Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      <View className="flex-row gap-3">
        <TouchableOpacity
          onPress={() => navigation.navigate('TransactionWizard', { type: 'transfer', toAccountId: accountId })}
          className="flex-1 items-center rounded-lg bg-blue-600 py-3"
        >
          <Text className="text-base font-semibold text-white">{t('deposits.topUp')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => navigation.navigate('TransactionWizard', { type: 'transfer', accountId })}
          className="flex-1 items-center rounded-lg border border-blue-600 py-3"
        >
          <Text className="text-base font-semibold text-blue-600">{t('deposits.withdraw')}</Text>
        </TouchableOpacity>
      </View>

      {details.terms ? (
        <View className="gap-2">
          <Text className="text-xs font-semibold uppercase tracking-wide text-gray-400">
            {t('deposits.rates')}
          </Text>
          {details.rates.map((r) => (
            <Text key={r.id} className="text-sm text-gray-700">
              {r.validFrom} — {formatRate(r.annualRateBps)}
            </Text>
          ))}
          <TextInput
            value={rateText}
            onChangeText={setRateText}
            keyboardType="decimal-pad"
            placeholder={t('deposits.ratePlaceholder')}
            className="rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900"
          />
          <DateField label={t('deposits.rateFrom')} value={rateFrom} onChange={setRateFrom} />
          {error ? <Text className="text-red-600">{error}</Text> : null}
          <TouchableOpacity onPress={handleRateChange} className="items-center rounded-lg border border-gray-300 py-2">
            <Text className="text-base text-gray-900">{t('deposits.changeRate')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View>
        <Text className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
          {t('deposits.history')}
        </Text>
        {history.length === 0 ? (
          <Text className="text-sm text-gray-400">{t('deposits.historyEmpty')}</Text>
        ) : (
          history.map((row) => {
            const { value, signed } = displayAmount(row, accountId);
            return (
              <TransactionRow
                key={row.id}
                label={labelFor(row)}
                amount={value}
                colorBySign={signed}
                isUnplanned={row.isUnplanned}
                onPress={() => navigation.navigate('TransactionForm', { id: row.id })}
              />
            );
          })
        )}
      </View>
    </ScrollView>
  );
}
