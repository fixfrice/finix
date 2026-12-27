import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { DepositYield, Terms } from '../../../db/queries';
import { formatMoney, formatRate } from '../../../lib/money';
import { InfoCard, InfoRow } from '../../accounts/components/InfoCard';
import { parseRate, parseTermMonths } from '../termsForm';
import { effectiveRate, expectedIncome } from '../yield';

const inputClass = 'flex-1 rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900';

type YieldCardProps = { accountId: number; terms: Terms; balance: number; yields: DepositYield[] };

/** What this deposit really brings, next to the others and to terms the user is offered elsewhere. */
export default function YieldCard({ accountId, terms, balance, yields }: YieldCardProps) {
  const { t } = useTranslation();
  const [rateText, setRateText] = useState('');
  const [monthsText, setMonthsText] = useState('');

  const own = yields.find((y) => y.accountId === accountId);
  const { capitalization, dayCount } = terms;
  const rate = parseRate(rateText);
  const months = parseTermMonths(monthsText);

  return (
    <InfoCard title={t('deposits.yield.title')}>
      {own ? <InfoRow label={t('deposits.yield.effective')} value={formatRate(own.effectiveBps)} /> : null}

      {yields.length > 0 ? (
        <>
          <Text className="text-sm font-semibold text-gray-900">{t('deposits.yield.compare', { amount: formatMoney(balance) })}</Text>
          {yields.map((y) => (
            <InfoRow
              key={y.accountId}
              label={y.accountId === accountId ? t('deposits.yield.this', { name: y.name }) : y.name}
              value={t('deposits.yield.value', { rate: formatRate(y.effectiveBps), income: formatMoney(y.yearIncome) })}
            />
          ))}
        </>
      ) : null}

      <View>
        <Text className="text-sm font-semibold text-gray-900">{t('deposits.yield.whatIf')}</Text>
        <Text className="text-xs text-gray-400">{t('deposits.yield.whatIfHint')}</Text>
      </View>
      <View className="flex-row gap-3">
        <TextInput
          value={rateText}
          onChangeText={setRateText}
          keyboardType="decimal-pad"
          placeholder={t('deposits.rate')}
          placeholderTextColor="#9ca3af"
          className={inputClass}
        />
        <TextInput
          value={monthsText}
          onChangeText={setMonthsText}
          keyboardType="number-pad"
          placeholder={t('deposits.termMonths')}
          placeholderTextColor="#9ca3af"
          className={inputClass}
        />
      </View>
      {typeof rate === 'number' ? (
        <InfoRow label={t('deposits.yield.effective')} value={formatRate(effectiveRate(rate, capitalization, dayCount))} />
      ) : null}
      {typeof rate === 'number' && months != null ? (
        <InfoRow
          label={t('deposits.yield.income', { months })}
          value={formatMoney(expectedIncome({ annualRateBps: rate, capitalization, dayCount }, balance, months))}
        />
      ) : null}
    </InfoCard>
  );
}
