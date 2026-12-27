import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getAccountsWithBalances, getDepositDetails } from '../../../db/queries';
import { createDeposit, setDepositTerms, updateDepositTerms } from '../../../db/writes';
import { toMajorUnits, toMinorUnits } from '../../../lib/money';
import { writeErrorText } from '../../../shared/writeErrorText';
import DayCountField from '../components/DayCountField';
import type { DayCount } from '../interest';
import { enableReminders, replanReminders } from '../notifications';
import { parseConditions, parseTerms, withdrawalMode, type WithdrawalMode } from '../termsForm';
import { currentDate, formatFullDate } from '../../../shared/store/monthUtils';
import { nextRenewal } from '../schedule';
import DateField from '../../../shared/components/DateField';
import Segmented from '../../../shared/components/Segmented';
import SelectField from '../../../shared/components/SelectField';
import type { AccountsStackScreenProps } from '../../../navigation/types';

const inputClass =
  'rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View>
      <Text className="mb-1 text-sm text-gray-500">{label}</Text>
      {children}
    </View>
  );
}

const decimal = (value: number) => String(value).replace('.', ',');
const money = (tiyn: number | null) => (tiyn == null ? '' : decimal(toMajorUnits(tiyn)));

export default function DepositFormScreen({ route, navigation }: AccountsStackScreenProps<'DepositForm'>) {
  const { t } = useTranslation();
  const existingId = route.params?.accountId;

  const [name, setName] = useState('');
  const [rateText, setRateText] = useState('');
  const [capitalization, setCapitalization] = useState<'monthly' | 'none'>('monthly');
  const [dayCount, setDayCount] = useState<DayCount>(360);
  const [openedAt, setOpenedAt] = useState(currentDate());
  const [accrualDayText, setAccrualDayText] = useState('');
  const [maturesAt, setMaturesAt] = useState<string | null>(null);
  const [termMonthsText, setTermMonthsText] = useState('');
  const [autoRenew, setAutoRenew] = useState(true);
  const [withdrawal, setWithdrawal] = useState<WithdrawalMode>('free');
  const [feeText, setFeeText] = useState('');
  const [feeFreeDaysText, setFeeFreeDaysText] = useState('');
  const [minOpeningText, setMinOpeningText] = useState('');
  const [minBalanceText, setMinBalanceText] = useState('');
  const [amountText, setAmountText] = useState('');
  const [fromAccountId, setFromAccountId] = useState<number | null>(null);
  const [sources, setSources] = useState<{ value: number; label: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Terms already set are edited; the rate then has its own history and is not asked.
  const [editing, setEditing] = useState(false);
  const [loaded, setLoaded] = useState(existingId == null);

  useEffect(() => {
    navigation.setOptions({ title: t(editing ? 'deposits.editTerms' : existingId != null ? 'deposits.setTerms' : 'deposits.add') });
  }, [editing, existingId, navigation, t]);

  useEffect(() => {
    if (existingId == null) return;
    (async () => {
      const terms = (await getDepositDetails(getDb(), existingId, currentDate()))?.terms;
      if (terms) {
        setEditing(true);
        setCapitalization(terms.capitalization);
        setDayCount(terms.dayCount);
        setOpenedAt(terms.openedAt);
        setAccrualDayText(String(terms.accrualDay));
        setTermMonthsText(terms.termMonths == null ? '' : String(terms.termMonths));
        if (terms.termMonths != null) setAutoRenew(terms.autoRenew);
        setMaturesAt(terms.maturesAt);
        setWithdrawal(withdrawalMode(terms));
        if (terms.withdrawFeeBps > 0) {
          setFeeText(decimal(terms.withdrawFeeBps / 100));
          setFeeFreeDaysText(String(terms.feeFreeDays));
        }
        setMinBalanceText(money(terms.minBalance));
        setMinOpeningText(money(terms.minOpeningAmount));
      }
      setLoaded(true);
    })();
  }, [existingId]);

  useEffect(() => {
    if (existingId != null) return;
    (async () => {
      const accounts = await getAccountsWithBalances(getDb());
      setSources(accounts.filter((a) => a.type !== 'deposit').map((a) => ({ value: a.id, label: a.name })));
    })();
  }, [existingId]);

  const fields = {
    capitalization,
    openedAt,
    accrualDay: accrualDayText,
    termMonths: termMonthsText,
    autoRenew,
    maturesAt,
    withdrawal,
    fee: feeText,
    feeFreeDays: feeFreeDaysText,
    minBalance: minBalanceText,
    minOpeningAmount: minOpeningText,
    dayCount,
  };
  const hasTerm = termMonthsText.trim() !== '';
  const conditions = parseConditions(fields);
  const termEnd = hasTerm && typeof conditions !== 'string' ? nextRenewal({ ...conditions, maturesAt: conditions.maturesAt ?? null }, openedAt) : null;

  const save = async (write: () => Promise<unknown>) => {
    setSaving(true);
    try {
      await write();
      const ends = typeof conditions !== 'string' && (conditions.autoRenew || conditions.maturesAt != null);
      void (ends ? enableReminders() : replanReminders());
      navigation.goBack();
    } catch (e) {
      console.warn('[deposits] save failed', e);
      setError(writeErrorText(e, t) ?? t('common.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    setError(null);
    if (existingId != null && editing) {
      if (typeof conditions === 'string') return setError(t(conditions));
      return save(() => updateDepositTerms(getDb(), existingId, conditions, currentDate()));
    }
    const terms = parseTerms({ ...fields, rate: rateText });
    if (typeof terms === 'string') return setError(t(terms));
    if (existingId != null) return save(() => setDepositTerms(getDb(), existingId, terms, currentDate()));

    let initial: { amount: number; fromAccountId: number } | undefined;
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
    if ((terms.minBalance ?? 0) > (initial?.amount ?? 0)) return setError(t('deposits.minBalanceAboveInitial'));
    return save(() => createDeposit(getDb(), { ...terms, name: name.trim(), initial }, currentDate()));
  };

  if (!loaded) return null;

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="gap-4 p-4">
      {existingId == null ? (
        <Field label={t('accounts.name')}>
          <TextInput value={name} onChangeText={setName} placeholder={t('accounts.namePlaceholder')} className={inputClass} />
        </Field>
      ) : null}

      {editing ? (
        <Text className="text-sm text-gray-500">{t('deposits.editTermsHint')}</Text>
      ) : (
        <Field label={t('deposits.rate')}>
          <TextInput
            value={rateText}
            onChangeText={setRateText}
            keyboardType="decimal-pad"
            placeholder={t('deposits.ratePlaceholder')}
            className={inputClass}
          />
        </Field>
      )}

      <Field label={t('deposits.capitalization')}>
        <Segmented
          value={capitalization}
          options={[
            { value: 'monthly', label: t('deposits.capitalizationMonthly') },
            { value: 'none', label: t('deposits.capitalizationNone') },
          ]}
          onChange={setCapitalization}
        />
      </Field>

      <Field label={t('deposits.dayCount')}>
        <DayCountField value={dayCount} onChange={setDayCount} />
        <Text className="mt-1 text-xs text-gray-400">{t('deposits.dayCountHint')}</Text>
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

      <Field label={t('deposits.termMonths')}>
        <TextInput
          value={termMonthsText}
          onChangeText={setTermMonthsText}
          keyboardType="number-pad"
          placeholder={t('deposits.optional')}
          className={inputClass}
        />
        {hasTerm ? null : <Text className="mt-1 text-xs text-gray-400">{t('deposits.termMonthsHint')}</Text>}
      </Field>

      {hasTerm ? (
        <>
          <View className="flex-row items-center justify-between">
            <Text className="flex-1 text-sm text-gray-700">{t('deposits.autoRenew')}</Text>
            <Switch value={autoRenew} onValueChange={setAutoRenew} />
          </View>
          {termEnd ? (
            <Text className="text-sm text-gray-500">
              {t(autoRenew ? 'deposits.renewsOn' : 'deposits.maturesAt')}: {formatFullDate(termEnd)}
            </Text>
          ) : null}
        </>
      ) : (
        <DateField
          label={t('deposits.maturesAt')}
          value={maturesAt}
          placeholder={t('deposits.noMaturity')}
          onChange={setMaturesAt}
          onClear={() => setMaturesAt(null)}
        />
      )}

      <Field label={t('deposits.withdrawal')}>
        <Segmented
          value={withdrawal}
          options={(['free', 'loss', 'none'] as const).map((value) => ({ value, label: t(`deposits.withdrawalModes.${value}`) }))}
          onChange={setWithdrawal}
        />
        <Text className="mt-1 text-xs text-gray-400">{t(`deposits.withdrawalHints.${withdrawal}`)}</Text>
      </Field>

      <Field label={t('deposits.fee')}>
        <TextInput
          value={feeText}
          onChangeText={setFeeText}
          keyboardType="decimal-pad"
          placeholder={t('deposits.optional')}
          className={inputClass}
        />
        <Text className="mt-1 text-xs text-gray-400">{t('deposits.feeHint')}</Text>
      </Field>
      {feeText.trim() ? (
        <Field label={t('deposits.feeFreeDays')}>
          <TextInput value={feeFreeDaysText} onChangeText={setFeeFreeDaysText} keyboardType="number-pad" placeholder="15" className={inputClass} />
        </Field>
      ) : null}

      <Field label={t('deposits.minOpening')}>
        <TextInput
          value={minOpeningText}
          onChangeText={setMinOpeningText}
          keyboardType="decimal-pad"
          placeholder={t('deposits.optional')}
          className={inputClass}
        />
      </Field>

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

      {error ? <Text className="text-red-600">{error}</Text> : null}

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
