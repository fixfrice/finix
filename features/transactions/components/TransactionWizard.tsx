import { useCallback, useEffect, useReducer, useState } from 'react';
import { BackHandler, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { categoryUsage, getAccountsWithBalances, getCategories, lastUsedAccounts } from '../../../db/queries';
import { createCategory, type NewTransactionInput } from '../../../db/writes';
import { formatMoney } from '../../../lib/money';
import SelectField from '../../../shared/components/SelectField';
import { currentDate, formatDayLabel, fromIso, shiftDays, toIso } from '../../../shared/store/monthUtils';
import type { IoniconName } from '../../../shared/theme/categoryPresets';
import { writeErrorText } from '../../../shared/writeErrorText';
import {
  canAdvance,
  initWizard,
  splitByUsage,
  toTransactionInput,
  wizardReducer,
  wizardSteps,
  type WizardPreset,
} from '../wizard';
import CategoryGrid from './CategoryGrid';
import NumericKeypad from './NumericKeypad';

const USAGE_DAYS = 90;

const TYPES = [
  { value: 'expense', label: 'transactions.typeExpense', icon: 'arrow-down' },
  { value: 'income', label: 'transactions.typeIncome', icon: 'arrow-up' },
  { value: 'transfer', label: 'transactions.typeTransfer', icon: 'swap-horizontal' },
] as const satisfies { value: NewTransactionInput['type']; label: string; icon: IoniconName }[];

const STEP_TITLES = {
  amount: 'transactions.amount',
  account: 'transactions.account',
  category: 'transactions.category',
  details: 'transactions.details',
} as const;

type TransactionWizardProps = {
  preset?: WizardPreset;
  /** Writes the transaction and leaves the wizard; a rejection is shown on the last step. */
  onSubmit: (input: NewTransactionInput) => Promise<void>;
  onClose: () => void;
};

async function loadWizardData() {
  const db = getDb();
  const today = currentDate();
  const since = shiftDays(today, -USAGE_DAYS);
  const [accounts, categories, lastUsed, expense, income] = await Promise.all([
    getAccountsWithBalances(db),
    getCategories(db),
    lastUsedAccounts(db),
    categoryUsage(db, 'expense', since),
    categoryUsage(db, 'income', since),
  ]);
  return { today, accounts, categories, lastUsed, usage: { expense, income } };
}

type WizardData = Awaited<ReturnType<typeof loadWizardData>>;

export default function TransactionWizard(props: TransactionWizardProps) {
  const { t } = useTranslation();
  const [data, setData] = useState<WizardData | null>(null);

  useEffect(() => {
    loadWizardData().then(setData);
  }, []);

  if (!data) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text className="text-gray-400">{t('common.loading')}</Text>
      </View>
    );
  }
  return <WizardSteps {...props} data={data} />;
}

function PrimaryButton({ label, disabled, onPress }: { label: string; disabled: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      className={`items-center rounded-lg py-3 ${disabled ? 'bg-blue-300' : 'bg-blue-600'}`}
    >
      <Text className="text-base font-semibold text-white">{label}</Text>
    </TouchableOpacity>
  );
}

function Chip({ label, icon, disabled, onPress }: { label: string; icon: IoniconName; disabled?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      className="flex-row items-center gap-1.5 self-start rounded-full bg-gray-100 px-4 py-2"
    >
      <Ionicons name={icon} size={16} color="#374151" />
      <Text className="text-sm text-gray-700">{label}</Text>
      {disabled ? null : <Ionicons name="chevron-down" size={14} color="#6b7280" />}
    </TouchableOpacity>
  );
}

function WizardSteps({ preset, onSubmit, onClose, data }: TransactionWizardProps & { data: WizardData }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { today, accounts, lastUsed, usage } = data;
  const [state, dispatch] = useReducer(wizardReducer, { preset, lastUsed, accounts, today }, initWizard);
  const [categories, setCategories] = useState(data.categories);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { step, type, date } = state;
  const { accountId, toAccountId } = state.accounts[type];
  const isFirst = step === wizardSteps(state)[0];
  const accountName = (id: number | null) => accounts.find((a) => a.id === id)?.name ?? '';

  const goBack = useCallback(() => {
    setError(null);
    if (isFirst) onClose();
    else dispatch({ type: 'back' });
  }, [isFirst, onClose]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        goBack();
        return true;
      });
      return () => subscription.remove();
    }, [goBack])
  );

  const handleSave = async () => {
    const input = toTransactionInput(state);
    if (!input) return;
    setError(null);
    setSaving(true);
    try {
      // Stays disabled after success: a second tap while the screen closes would write a duplicate.
      await onSubmit(input);
    } catch (e) {
      setError(writeErrorText(e, t) ?? String(e));
      setSaving(false);
    }
  };

  const amountStep = () => (
    <>
      <NumericKeypad value={state.amountText} onChange={(text) => dispatch({ type: 'setAmount', text })} />
      {preset?.type ? (
        <PrimaryButton label={t('common.next')} disabled={!canAdvance(state)} onPress={() => dispatch({ type: 'next' })} />
      ) : (
        <View className="flex-row gap-2">
          {TYPES.map(({ value, label, icon }) => (
            <TouchableOpacity
              key={value}
              onPress={() => dispatch({ type: 'pickType', value })}
              disabled={!canAdvance(state)}
              className={`flex-1 items-center gap-1 rounded-xl py-4 ${canAdvance(state) ? 'bg-blue-600' : 'bg-blue-300'}`}
            >
              <Ionicons name={icon} size={22} color="#fff" />
              <Text className="text-sm font-semibold text-white">{t(label)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </>
  );

  const transferStep = () => {
    const options = accounts.map((a) => ({ value: a.id, label: `${a.name} · ${formatMoney(a.balance ?? 0)}` }));
    return (
      <>
        <SelectField
          label={t('transactions.fromAccount')}
          value={accountId}
          options={options}
          placeholder={t('transactions.accountRequired')}
          onChange={(id) => dispatch({ type: 'pickAccount', id })}
        />
        <SelectField
          label={t('transactions.toAccount')}
          value={toAccountId}
          options={options}
          placeholder={t('transactions.toAccountRequired')}
          onChange={(id) => dispatch({ type: 'pickToAccount', id })}
        />
        {accountId != null && accountId === toAccountId ? (
          <Text className="text-red-600">{t('transactions.sameAccountError')}</Text>
        ) : null}
        <PrimaryButton label={t('common.next')} disabled={!canAdvance(state)} onPress={() => dispatch({ type: 'next' })} />
      </>
    );
  };

  const accountStep = () =>
    accounts.length === 0 ? (
      <Text className="text-center text-gray-500">{t('accounts.empty')}</Text>
    ) : (
      <View className="gap-2">
        {accounts.map((a) => (
          <TouchableOpacity
            key={a.id}
            onPress={() => dispatch({ type: 'pickAccount', id: a.id })}
            className={`flex-row items-center justify-between rounded-xl border px-4 py-4 ${
              a.id === accountId ? 'border-blue-600 bg-blue-50' : 'border-gray-200'
            }`}
          >
            <Text className="text-base text-gray-900">{a.name}</Text>
            <Text className="text-sm text-gray-500">{formatMoney(a.balance ?? 0)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    );

  const categoryStep = (categoryType: 'income' | 'expense') => {
    const { frequent, rest } = splitByUsage(
      categories.filter((c) => c.type === categoryType),
      usage[categoryType]
    );
    const grid = {
      selectedId: state.categories[categoryType],
      onSelect: (id: number) => dispatch({ type: 'pickCategory', id }),
    };
    const handleCreate = async (name: string) => {
      const created = await createCategory(getDb(), { name, type: categoryType });
      setCategories(await getCategories(getDb()));
      return created.id;
    };
    return (
      <>
        <Chip icon="wallet-outline" label={accountName(accountId)} onPress={() => dispatch({ type: 'openAccount' })} />
        {frequent.length > 0 ? (
          <View className="gap-2">
            <Text className="text-sm text-gray-500">{t('transactions.frequentCategories')}</Text>
            <CategoryGrid categories={frequent} {...grid} />
          </View>
        ) : null}
        <View className="gap-2">
          {frequent.length > 0 ? (
            <Text className="text-sm text-gray-500">{t('transactions.otherCategories')}</Text>
          ) : null}
          <CategoryGrid categories={rest} {...grid} onCreate={handleCreate} />
        </View>
      </>
    );
  };

  const detailsStep = () => {
    const input = toTransactionInput(state);
    const subject =
      type === 'transfer'
        ? `${accountName(accountId)} → ${accountName(toAccountId)}`
        : `${categories.find((c) => c.id === input?.categoryId)?.name ?? ''} · ${accountName(accountId)}`;
    const dateLabel =
      date === today
        ? t('transactions.today')
        : `${formatDayLabel(date)}${date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`}`;
    return (
      <>
        <View className="items-center gap-1">
          <Text className="text-sm text-gray-500">{t(TYPES.find((o) => o.value === type)!.label)}</Text>
          <Text className="text-3xl font-bold text-gray-900">{formatMoney(input?.amount ?? 0)}</Text>
          <Text className="text-center text-base text-gray-700">{subject}</Text>
        </View>

        <Chip
          icon="calendar-outline"
          label={dateLabel}
          disabled={preset?.date != null}
          onPress={() => setShowDatePicker(true)}
        />
        {showDatePicker ? (
          <DateTimePicker
            value={fromIso(date)}
            mode="date"
            onValueChange={(_event, selected) => {
              setShowDatePicker(false);
              dispatch({ type: 'setDetails', details: { date: toIso(selected) } });
            }}
            onDismiss={() => setShowDatePicker(false)}
          />
        ) : null}

        <View>
          <Text className="mb-1 text-sm text-gray-500">{t('transactions.note')}</Text>
          <TextInput
            value={state.note}
            onChangeText={(note) => dispatch({ type: 'setDetails', details: { note } })}
            placeholder={t('transactions.notePlaceholder')}
            className="rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900"
          />
        </View>

        {type === 'expense' ? (
          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-gray-700">{t('transactions.unplanned')}</Text>
            <Switch
              value={state.isUnplanned}
              onValueChange={(isUnplanned) => dispatch({ type: 'setDetails', details: { isUnplanned } })}
            />
          </View>
        ) : null}

        {error ? <Text className="text-red-600">{error}</Text> : null}
        <PrimaryButton label={t('common.save')} disabled={saving || !input} onPress={handleSave} />
      </>
    );
  };

  const content = () => {
    switch (step) {
      case 'amount':
        return amountStep();
      case 'account':
        return type === 'transfer' ? transferStep() : accountStep();
      case 'category':
        return type === 'transfer' ? null : categoryStep(type);
      case 'details':
        return detailsStep();
    }
  };

  return (
    <View className="flex-1 bg-white" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <TouchableOpacity
          onPress={goBack}
          disabled={saving}
          accessibilityLabel={isFirst ? t('common.close') : t('common.back')}
          className="h-11 w-11 items-center justify-center"
        >
          <Ionicons name={isFirst ? 'close' : 'arrow-back'} size={24} color="#111827" />
        </TouchableOpacity>
        <Text className="text-lg font-semibold text-gray-900">{t(STEP_TITLES[step])}</Text>
      </View>
      {/* Keyed by step: each one starts scrolled to its top. */}
      <ScrollView
        key={step}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-5 p-4"
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
      >
        {content()}
      </ScrollView>
    </View>
  );
}
