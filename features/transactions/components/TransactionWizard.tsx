import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { BackHandler, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { categoryUsage, getAccountsWithBalances, getCategories, getDepositTerms, lastUsedAccounts } from '../../../db/queries';
import { createCategory, type NewTransactionInput } from '../../../db/writes';
import { formatMoney } from '../../../lib/money';
import PrimaryButton from '../../../shared/components/PrimaryButton';
import { currentDate, formatDayLabel, fromIso, shiftDays, toIso } from '../../../shared/store/monthUtils';
import type { IoniconName } from '../../../shared/theme/categoryPresets';
import { palette } from '../../../shared/theme/colors';
import { writeErrorText } from '../../../shared/writeErrorText';
import {
  canAdvance,
  initWizard,
  parseAmount,
  splitByUsage,
  toTransactionInput,
  wizardReducer,
  wizardSteps,
  type WizardAction,
  type WizardPreset,
} from '../wizard';
import CategoryGrid from './CategoryGrid';
import NumericKeypad from './NumericKeypad';
import WithdrawalNotice from './WithdrawalNotice';
import { groupDigits } from '../numericKeypadInput';

const USAGE_DAYS = 90;

const TYPES = [
  { value: 'expense', label: 'transactions.typeExpense', icon: 'arrow-down', color: palette.expense },
  { value: 'income', label: 'transactions.typeIncome', icon: 'arrow-up', color: palette.income },
  { value: 'transfer', label: 'transactions.typeTransfer', icon: 'swap-horizontal', color: palette.accent },
] as const satisfies { value: NewTransactionInput['type']; label: string; icon: IoniconName; color: string }[];

const STEP_TITLES = {
  amount: 'transactions.amount',
  account: 'transactions.account',
  category: 'transactions.category',
} as const;

type TransactionWizardProps = {
  preset?: WizardPreset;
  /** Writes the transaction and leaves the wizard; a rejection is shown and the choices stay. */
  onSubmit: (input: NewTransactionInput) => Promise<void>;
  onClose: () => void;
  /**
   * Set when the wizard files a bank statement row: what the row is, above the choices. The
   * statement's account is then the preset one and cannot be changed.
   */
  filing?: ReactNode;
};

async function loadWizardData() {
  const db = getDb();
  const today = currentDate();
  const since = shiftDays(today, -USAGE_DAYS);
  const [accounts, categories, deposits, lastUsed, expense, income] = await Promise.all([
    getAccountsWithBalances(db),
    getCategories(db),
    getDepositTerms(db),
    lastUsedAccounts(db),
    categoryUsage(db, 'expense', since),
    categoryUsage(db, 'income', since),
  ]);
  return { today, accounts, categories, deposits, lastUsed, usage: { expense, income } };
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

function Chip({ label, icon, active, disabled, onPress }: { label: string; icon: IoniconName; active?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      className={`h-11 flex-row items-center gap-2 rounded-full px-4 ${active ? 'bg-amber-100' : 'bg-gray-100'}`}
    >
      <Ionicons name={icon} size={18} color={active ? '#92400e' : '#374151'} />
      <Text className={`text-sm font-medium ${active ? 'text-amber-800' : 'text-gray-700'}`}>{label}</Text>
    </TouchableOpacity>
  );
}

type Account = WizardData['accounts'][number];

function AccountTiles({ accounts, selectedId, onSelect }: { accounts: Account[]; selectedId: number | null; onSelect: (id: number) => void }) {
  return (
    <View className="flex-row flex-wrap justify-between gap-y-3">
      {accounts.map((a) => {
        const active = a.id === selectedId;
        return (
          <TouchableOpacity
            key={a.id}
            onPress={() => onSelect(a.id)}
            className={`rounded-2xl border-2 px-4 py-4 ${active ? 'border-blue-600 bg-blue-50' : 'border-gray-100 bg-gray-50'}`}
            style={{ width: '48.5%' }}
          >
            <Text numberOfLines={1} className={`text-base font-semibold ${active ? 'text-blue-700' : 'text-gray-900'}`}>
              {a.name}
            </Text>
            <Text numberOfLines={1} className="mt-1 text-sm text-gray-500">
              {formatMoney(a.balance ?? 0)}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function WizardSteps({ preset, onSubmit, onClose, filing, data }: TransactionWizardProps & { data: WizardData }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { today, accounts, deposits, lastUsed, usage } = data;
  const [state, dispatch] = useReducer(wizardReducer, { preset, lastUsed, accounts, today }, initWizard);
  const [categories, setCategories] = useState(data.categories);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A ref, not state: it must stop a second tap that comes before the next render.
  const saving = useRef(false);

  const { step, type, date } = state;
  const { accountId, toAccountId } = state.accounts[type];
  const isFirst = step === wizardSteps(state)[0];
  const ready = canAdvance(state);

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

  /** Writes the transaction, first applying the tap that completes it, if there is one. */
  const finish = async (lastTap?: WizardAction) => {
    if (saving.current) return;
    if (lastTap) dispatch(lastTap);
    const input = toTransactionInput(lastTap ? wizardReducer(state, lastTap) : state);
    if (!input) return;
    setError(null);
    saving.current = true;
    try {
      // Stays blocked after success: a tap while the screen closes would write a duplicate.
      await onSubmit(input);
    } catch (e) {
      setError(writeErrorText(e, t) ?? String(e));
      saving.current = false;
    }
  };

  const amountStep = () => {
    const dateLabel =
      date === today
        ? t('transactions.today')
        : `${formatDayLabel(date)}${date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`}`;
    return (
      <View className="flex-1 gap-4 px-4">
        {showDatePicker ? (
          <DateTimePicker
            value={fromIso(date)}
            mode="date"
            onValueChange={(_event, selected) => {
              setShowDatePicker(false);
              dispatch({ type: 'setDate', date: toIso(selected) });
            }}
            onDismiss={() => setShowDatePicker(false)}
          />
        ) : null}

        <NumericKeypad
          fill
          value={state.amountText}
          onChange={(text) => dispatch({ type: 'setAmount', text })}
          accessory={
            <Chip
              icon="calendar-outline"
              label={dateLabel}
              disabled={preset?.date != null}
              onPress={() => setShowDatePicker(true)}
            />
          }
        />

        {preset?.type ? (
          <PrimaryButton label={t('common.next')} disabled={!ready} onPress={() => dispatch({ type: 'next' })} />
        ) : (
          <View className="flex-row gap-2">
            {TYPES.map(({ value, label, icon, color }) => (
              <TouchableOpacity
                key={value}
                onPress={() => dispatch({ type: 'pickType', value })}
                disabled={!ready}
                className="h-20 flex-1 items-center justify-center gap-1 rounded-2xl"
                style={{ backgroundColor: color, opacity: ready ? 1 : 0.35 }}
              >
                <Ionicons name={icon} size={24} color="#fff" />
                <Text className="text-base font-semibold text-white">{t(label)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
    );
  };

  const amountTitle = (
    <Text className="text-center text-4xl font-bold text-gray-900">{groupDigits(state.amountText)} ₸</Text>
  );
  const amount = parseAmount(state.amountText);
  const withdrawalNotice =
    !filing && type !== 'income' && amount != null && accounts.some((a) => a.id === accountId && a.type === 'deposit') ? (
      <WithdrawalNotice accountId={accountId!} amount={amount} date={date} isCash={type === 'transfer' && state.isCash} today={today} />
    ) : null;
  const errorLine = error ? <Text className="text-center text-base text-red-600">{error}</Text> : null;

  const transferStep = () => (
    <>
      {amountTitle}
      {filing && preset?.accountId != null ? null : (
        <View className="gap-2">
          <Text className="text-base font-medium text-gray-500">{t('transactions.fromAccount')}</Text>
          <AccountTiles accounts={accounts} selectedId={accountId} onSelect={(id) => dispatch({ type: 'pickAccount', id })} />
        </View>
      )}
      {filing && preset?.toAccountId != null ? null : (
        <View className="gap-2">
          <Text className="text-base font-medium text-gray-500">{t('transactions.toAccount')}</Text>
          <AccountTiles accounts={accounts} selectedId={toAccountId} onSelect={(id) => dispatch({ type: 'pickToAccount', id })} />
        </View>
      )}
      {accounts.length < 2 ? (
        <Text className="text-center text-base text-gray-500">{t('transactions.secondAccountNeeded')}</Text>
      ) : accountId != null && accountId === toAccountId ? (
        <Text className="text-center text-red-600">{t('transactions.sameAccountError')}</Text>
      ) : null}
      {!filing && accountId != null && (deposits.get(accountId)?.withdrawFeeBps ?? 0) > 0 ? (
        <View className="flex-row justify-center">
          <Chip
            icon={state.isCash ? 'checkmark-circle' : 'cash-outline'}
            label={t('transactions.inCash')}
            active={state.isCash}
            onPress={() => dispatch({ type: 'toggleCash' })}
          />
        </View>
      ) : null}
      {withdrawalNotice}
      {errorLine}
    </>
  );

  const accountStep = () => (
    <>
      {amountTitle}
      {accounts.length === 0 ? (
        <Text className="text-center text-base text-gray-500">{t('accounts.empty')}</Text>
      ) : (
        <AccountTiles accounts={accounts} selectedId={accountId} onSelect={(id) => dispatch({ type: 'pickAccount', id })} />
      )}
    </>
  );

  const categoryStep = (categoryType: 'income' | 'expense') => {
    const { frequent, rest } = splitByUsage(
      categories.filter((c) => c.type === categoryType),
      usage[categoryType]
    );
    const handleCreate = async (name: string) => {
      const created = await createCategory(getDb(), { name, type: categoryType });
      setCategories(await getCategories(getDb()));
      return created.id;
    };
    return (
      <>
        {amountTitle}
        <View className="flex-row flex-wrap justify-center gap-2">
          <Chip
            icon="wallet-outline"
            label={accounts.find((a) => a.id === accountId)?.name ?? ''}
            disabled={filing != null}
            onPress={() => dispatch({ type: 'openAccount' })}
          />
          {categoryType === 'expense' && !filing ? (
            <Chip
              icon={state.isUnplanned ? 'checkmark-circle' : 'alert-circle-outline'}
              label={t('transactions.unplannedShort')}
              active={state.isUnplanned}
              onPress={() => dispatch({ type: 'toggleUnplanned' })}
            />
          ) : null}
        </View>
        {withdrawalNotice}
        {errorLine}
        <CategoryGrid
          large
          categories={[...frequent, ...rest]}
          selectedId={state.categories[categoryType]}
          onSelect={(id) => finish({ type: 'pickCategory', id })}
          onCreate={handleCreate}
        />
      </>
    );
  };

  return (
    <View className="flex-1 bg-white" style={{ paddingTop: insets.top, paddingBottom: 16 }}>
      <View className="h-14 flex-row items-center px-2">
        <TouchableOpacity
          onPress={goBack}
          accessibilityLabel={isFirst ? t('common.close') : t('common.back')}
          className="h-11 w-11 items-center justify-center"
        >
          <Ionicons name={isFirst ? 'close' : 'arrow-back'} size={24} color="#111827" />
        </TouchableOpacity>
        <Text className="text-lg font-semibold text-gray-900">{t(STEP_TITLES[step])}</Text>
      </View>
      {filing}
      {step === 'amount' ? (
        amountStep()
      ) : (
        // Centred while it fits, scrolls when it does not. Keyed by step: each one starts at its top.
        <ScrollView key={step} contentContainerClassName="grow justify-center gap-6 px-4 py-2">
          {type === 'transfer' ? transferStep() : step === 'account' ? accountStep() : categoryStep(type)}
        </ScrollView>
      )}
      {step === 'account' && type === 'transfer' ? (
        <View className="px-4 pt-2">
          <PrimaryButton label={t('transactions.makeTransfer')} disabled={!ready} onPress={() => finish()} />
        </View>
      ) : null}
    </View>
  );
}
