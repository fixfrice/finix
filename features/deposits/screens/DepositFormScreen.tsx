import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getAccountsWithBalances } from '../../../db/queries';
import { createDeposit, setDepositTerms, InsufficientFundsError, type DepositTermsInput } from '../../../db/writes';
import { toBasisPoints, toMinorUnits } from '../../../lib/money';
import { currentDate } from '../../../shared/store/monthUtils';
import DateField from '../../../shared/components/DateField';
import SelectField from '../../../shared/components/SelectField';
import type { AccountsStackScreenProps } from '../../../navigation/types';

const inputClass =
  'rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900 dark:border-gray-700 dark:text-gray-100';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View>
      <Text className="mb-1 text-sm text-gray-500 dark:text-gray-400">{label}</Text>
      {children}
    </View>
  );
}

export default function DepositFormScreen({ route, navigation }: AccountsStackScreenProps<'DepositForm'>) {
  const { t } = useTranslation();
  const existingId = route.params?.accountId;

  const [name, setName] = useState('');
  const [rateText, setRateText] = useState('');
  const [capitalization, setCapitalization] = useState<'monthly' | 'none'>('monthly');
  const [openedAt, setOpenedAt] = useState(currentDate());
  const [accrualDayText, setAccrualDayText] = useState('');
  const [maturesAt, setMaturesAt] = useState<string | null>(null);
  const [canWithdraw, setCanWithdraw] = useState(true);
  const [minBalanceText, setMinBalanceText] = useState('');
  const [amountText, setAmountText] = useState('');
  const [fromAccountId, setFromAccountId] = useState<number | null>(null);
  const [sources, setSources] = useState<{ value: number; label: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    navigation.setOptions({ title: existingId != null ? t('deposits.setTerms') : t('deposits.add') });
  }, [existingId, navigation, t]);

  useEffect(() => {
    if (existingId != null) return;
    (async () => {
      const accounts = await getAccountsWithBalances(getDb());
      setSources(accounts.filter((a) => a.type !== 'deposit').map((a) => ({ value: a.id, label: a.name })));
    })();
  }, [existingId]);

  const parseTerms = (): DepositTermsInput | string => {
    let annualRateBps: number;
    try {
      annualRateBps = toBasisPoints(rateText);
    } catch {
      return t('deposits.rateRequired');
    }
    const accrualDay = accrualDayText.trim() ? Number(accrualDayText) : Number(openedAt.slice(8, 10));
    if (!Number.isInteger(accrualDay) || accrualDay < 1 || accrualDay > 31) return t('deposits.accrualDayInvalid');
    let minBalance: number | null = null;
    try {
      if (minBalanceText.trim()) minBalance = toMinorUnits(minBalanceText);
    } catch {
      return t('transactions.amountRequired');
    }
    return { openedAt, maturesAt, capitalization, accrualDay, canWithdraw, minBalance, annualRateBps };
  };

  const handleSave = async () => {
    setError(null);
    const terms = parseTerms();
    if (typeof terms === 'string') return setError(terms);

    let initial: { amount: number; fromAccountId: number } | undefined;
    if (existingId == null) {
      if (!name.trim()) return setError(t('accounts.nameRequired'));
      if (amountText.trim()) {
        let amount: number;
        try {
          amount = toMinorUnits(amountText);
          if (!(amount > 0)) throw new Error('must be positive');
        } catch {
          return setError(t('transactions.amountRequired'));
        }
        if (fromAccountId == null) return setError(t('deposits.initialFromRequired'));
        initial = { amount, fromAccountId };
      }
    }

    setSaving(true);
    try {
      if (existingId != null) {
        await setDepositTerms(getDb(), existingId, terms);
      } else {
        await createDeposit(getDb(), { ...terms, name: name.trim(), initial });
      }
      navigation.goBack();
    } catch (e) {
      setError(e instanceof InsufficientFundsError ? t('common.insufficientFunds') : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView className="flex-1 bg-white dark:bg-black" contentContainerClassName="gap-4 p-4">
      {existingId == null ? (
        <Field label={t('accounts.name')}>
          <TextInput value={name} onChangeText={setName} placeholder={t('accounts.namePlaceholder')} className={inputClass} />
        </Field>
      ) : null}

      <Field label={t('deposits.rate')}>
        <TextInput
          value={rateText}
          onChangeText={setRateText}
          keyboardType="decimal-pad"
          placeholder={t('deposits.ratePlaceholder')}
          className={inputClass}
        />
      </Field>

      <Field label={t('deposits.capitalization')}>
        <View className="flex-row rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
          {(['monthly', 'none'] as const).map((key) => {
            const active = capitalization === key;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => setCapitalization(key)}
                className={`flex-1 items-center rounded-md py-2 ${active ? 'bg-white dark:bg-gray-700' : ''}`}
              >
                <Text className={active ? 'text-sm font-semibold text-gray-900 dark:text-gray-100' : 'text-sm text-gray-500 dark:text-gray-400'}>
                  {t(key === 'monthly' ? 'deposits.capitalizationMonthly' : 'deposits.capitalizationNone')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Field>

      <DateField label={t('deposits.openedAt')} value={openedAt} onChange={setOpenedAt} />

      <Field label={t('deposits.accrualDay')}>
        <TextInput
          value={accrualDayText}
          onChangeText={setAccrualDayText}
          keyboardType="number-pad"
          placeholder={String(Number(openedAt.slice(8, 10)))}
          className={inputClass}
        />
        <Text className="mt-1 text-xs text-gray-400">{t('deposits.accrualDayHint')}</Text>
      </Field>

      <DateField
        label={t('deposits.maturesAt')}
        value={maturesAt}
        placeholder={t('deposits.noMaturity')}
        onChange={setMaturesAt}
        onClear={() => setMaturesAt(null)}
      />

      <View className="flex-row items-center justify-between">
        <Text className="flex-1 text-sm text-gray-700 dark:text-gray-300">{t('deposits.canWithdraw')}</Text>
        <Switch value={canWithdraw} onValueChange={setCanWithdraw} />
      </View>

      <Field label={t('deposits.minBalance')}>
        <TextInput
          value={minBalanceText}
          onChangeText={setMinBalanceText}
          keyboardType="decimal-pad"
          placeholder={t('deposits.optional')}
          className={inputClass}
        />
      </Field>

      {existingId == null ? (
        <>
          <Field label={t('deposits.initialAmount')}>
            <TextInput
              value={amountText}
              onChangeText={setAmountText}
              keyboardType="decimal-pad"
              placeholder={t('deposits.optional')}
              className={inputClass}
            />
          </Field>
          {amountText.trim() ? (
            <SelectField
              label={t('deposits.initialFrom')}
              value={fromAccountId}
              options={sources}
              placeholder={t('transactions.account')}
              onChange={setFromAccountId}
            />
          ) : null}
        </>
      ) : null}

      {error ? <Text className="text-red-600 dark:text-red-400">{error}</Text> : null}

      <TouchableOpacity
        onPress={handleSave}
        disabled={saving}
        className={`items-center rounded-lg py-3 ${saving ? 'bg-blue-300' : 'bg-blue-600'}`}
      >
        <Text className="text-base font-semibold text-white">{t('common.save')}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}
