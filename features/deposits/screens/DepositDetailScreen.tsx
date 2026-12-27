import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getDepositDetails, getDepositYields, getUpcomingEnds, type DepositYield } from '../../../db/queries';
import { setDepositDayCount, setDepositRate } from '../../../db/writes';
import { formatMoney, formatRate } from '../../../lib/money';
import DateField from '../../../shared/components/DateField';
import { currentDate, formatFullDate } from '../../../shared/store/monthUtils';
import { useUndoStore } from '../../../shared/store/useUndoStore';
import { writeErrorText } from '../../../shared/writeErrorText';
import type { AccountsStackScreenProps } from '../../../navigation/types';
import AccountLayout from '../../accounts/components/AccountLayout';
import ActionButtons from '../../accounts/components/ActionButtons';
import { InfoButton, InfoCard, InfoRow } from '../../accounts/components/InfoCard';
import DayCountField from '../components/DayCountField';
import EndBanner from '../components/EndBanner';
import YieldCard from '../components/YieldCard';
import type { DepositEnd } from '../reminders';
import { nextRenewal } from '../schedule';
import { parseRate, withdrawalMode } from '../termsForm';

type Details = NonNullable<Awaited<ReturnType<typeof getDepositDetails>>>;
type ReportedError = { on: 'dayCount' | 'rate'; text: string };

export default function DepositDetailScreen({ route, navigation }: AccountsStackScreenProps<'DepositDetail'>) {
  const { t } = useTranslation();
  const { accountId } = route.params;
  const [details, setDetails] = useState<Details | null>(null);
  const [yields, setYields] = useState<DepositYield[]>([]);
  const [end, setEnd] = useState<DepositEnd | null>(null);
  const [rateText, setRateText] = useState('');
  const [rateFrom, setRateFrom] = useState(currentDate());
  const [error, setError] = useState<ReportedError | null>(null);

  const undone = useUndoStore((s) => s.undone);
  const load = useCallback(async () => {
    const loaded = await getDepositDetails(getDb(), accountId, currentDate());
    // Without terms the form can turn it into a card or cash.
    if (loaded && loaded.account.type !== 'deposit') navigation.replace('AccountDetail', { accountId });
    else {
      setYields(await getDepositYields(getDb(), loaded?.balance ?? 0, currentDate()));
      setEnd((await getUpcomingEnds(getDb(), currentDate())).find((e) => e.accountId === accountId) ?? null);
      setDetails(loaded);
    }
  }, [accountId, navigation]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, undone])
  );

  const save = async (on: ReportedError['on'], write: () => Promise<void>) => {
    setError(null);
    try {
      await write();
    } catch (e) {
      console.warn(`[deposits] ${on} change failed`, e);
      return setError({ on, text: writeErrorText(e, t) ?? t('common.saveFailed') });
    }
    if (on === 'rate') setRateText('');
    load();
  };

  const handleRateChange = () => {
    const bps = parseRate(rateText);
    if (typeof bps === 'string') return setError({ on: 'rate', text: t(bps) });
    return save('rate', () => setDepositRate(getDb(), accountId, rateFrom, bps, currentDate()));
  };

  if (!details) return null;
  const { account, terms, rates, nextAccrual } = details;
  const errorOn = (on: ReportedError['on']) => (error?.on === on ? <Text className="text-red-600">{error.text}</Text> : null);

  const renewal = terms?.autoRenew ? nextRenewal(terms, currentDate()) : null;

  const termsInfo = terms ? (
    <>
      <InfoCard title={t('deposits.interest')}>
        <InfoRow label={t('deposits.currentRate')} value={details.currentRateBps != null ? formatRate(details.currentRateBps) : '—'} />
        <InfoRow label={t('deposits.accruedTotal')} value={formatMoney(details.accruedTotal)} />
        {details.interestLostTotal > 0 ? (
          <InfoRow label={t('deposits.interestLostTotal')} value={formatMoney(details.interestLostTotal)} />
        ) : null}
        {nextAccrual ? (
          <InfoRow label={`${t('deposits.nextAccrual')}, ${formatFullDate(nextAccrual.date)}`} value={formatMoney(nextAccrual.amount)} />
        ) : null}
        <InfoRow label={t('deposits.forecast')} value={formatMoney(details.forecast)} />
      </InfoCard>

      <YieldCard accountId={accountId} terms={terms} balance={details.balance} yields={yields} />

      <InfoCard title={t('deposits.terms')}>
        <InfoRow label={t('deposits.openedAt')} value={formatFullDate(terms.openedAt)} />
        {terms.termMonths != null ? (
          <InfoRow label={t('deposits.termMonths')} value={t('deposits.termValue', { months: terms.termMonths })} />
        ) : null}
        {renewal ? (
          <InfoRow label={t('deposits.renewsOn')} value={formatFullDate(renewal)} />
        ) : (
          <InfoRow label={t('deposits.maturesAt')} value={terms.maturesAt ? formatFullDate(terms.maturesAt) : t('deposits.noMaturity')} />
        )}
        <InfoRow
          label={t('deposits.capitalization')}
          value={t(terms.capitalization === 'monthly' ? 'deposits.capitalizationMonthly' : 'deposits.capitalizationNone')}
        />
        <InfoRow label={t('deposits.accrualDay')} value={String(terms.accrualDay)} />
        <InfoRow label={t('deposits.withdrawal')} value={t(`deposits.withdrawalModes.${withdrawalMode(terms)}`)} />
        {terms.withdrawFeeBps > 0 ? (
          <InfoRow
            label={t('deposits.fee')}
            value={t('deposits.feeValue', { rate: formatRate(terms.withdrawFeeBps), days: terms.feeFreeDays })}
          />
        ) : null}
        {terms.minOpeningAmount != null ? <InfoRow label={t('deposits.minOpening')} value={formatMoney(terms.minOpeningAmount)} /> : null}
        {terms.minBalance != null ? <InfoRow label={t('deposits.minBalance')} value={formatMoney(terms.minBalance)} /> : null}
        <View className="gap-1">
          <Text className="text-sm text-gray-500">{t('deposits.dayCount')}</Text>
          <DayCountField
            value={terms.dayCount}
            onChange={(dayCount) => {
              if (dayCount !== terms.dayCount) save('dayCount', () => setDepositDayCount(getDb(), accountId, dayCount, currentDate()));
            }}
          />
          <Text className="text-xs text-gray-400">{t('deposits.dayCountChangeHint')}</Text>
        </View>
        {errorOn('dayCount')}
        <InfoButton label={t('deposits.editTerms')} onPress={() => navigation.navigate('DepositForm', { accountId })} />
      </InfoCard>

      <InfoCard title={t('deposits.rates')}>
        {rates.map((r) => (
          <InfoRow key={r.id} label={t('deposits.rateSince', { date: formatFullDate(r.validFrom) })} value={formatRate(r.annualRateBps)} />
        ))}
        <TextInput
          value={rateText}
          onChangeText={setRateText}
          keyboardType="decimal-pad"
          placeholder={t('deposits.ratePlaceholder')}
          placeholderTextColor="#9ca3af"
          className="rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900"
        />
        <DateField label={t('deposits.rateFrom')} value={rateFrom} onChange={setRateFrom} />
        {errorOn('rate')}
        <InfoButton label={t('deposits.changeRate')} onPress={handleRateChange} />
      </InfoCard>
    </>
  ) : (
    <InfoCard>
      <Text className="text-sm text-gray-500">{t('deposits.noTerms')}</Text>
      <InfoButton label={t('deposits.setTerms')} onPress={() => navigation.navigate('DepositForm', { accountId })} />
    </InfoCard>
  );

  return (
    <AccountLayout
      account={account}
      balance={details.balance}
      onOpenTransaction={(id) => navigation.navigate('TransactionForm', { id })}
      actions={
        <>
          {end ? <EndBanner end={end} /> : null}
          <ActionButtons
            actions={[
              {
                icon: 'add',
                label: t('accounts.topUp'),
                onPress: () => navigation.navigate('TransactionWizard', { type: 'transfer', toAccountId: accountId }),
              },
              {
                icon: 'arrow-up',
                label: t('accounts.withdraw'),
                onPress: () => navigation.navigate('TransactionWizard', { type: 'transfer', accountId }),
              },
            ]}
          />
        </>
      }
      info={
        <>
          {termsInfo}
          <InfoButton label={t('accounts.editAccount')} onPress={() => navigation.navigate('AccountForm', { id: accountId })} />
        </>
      }
    />
  );
}
