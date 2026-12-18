import { useEffect, useState } from 'react';
import { Alert, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { eq } from 'drizzle-orm';
import DateTimePicker from '@react-native-community/datetimepicker';
import { getDb } from '../../../db/client';
import { transactions } from '../../../db/schema';
import { getAccountsWithBalances, getCategories, getLastUsedCategoryId } from '../../../db/queries';
import {
  createTransaction,
  updateTransaction,
  deleteTransaction,
  createCategory,
  InsufficientFundsError,
  DepositTermsError,
} from '../../../db/writes';
import { toMinorUnits, toMajorUnits } from '../../../lib/money';
import { selectDefaultAccount } from '../accountSelection';
import TransactionTypeSegmented, { type TransactionType } from '../components/TransactionTypeSegmented';
import NumericKeypad from '../components/NumericKeypad';
import CategoryGrid from '../components/CategoryGrid';
import SelectField from '../../../shared/components/SelectField';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { TransactionFormParams } from '../../../navigation/types';

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Avoids new Date("YYYY-MM-DD") being parsed as UTC midnight, which can display as the
// previous day in negative-UTC-offset timezones.
function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function writeErrorKey(e: unknown): string | null {
  if (e instanceof InsufficientFundsError) return 'common.insufficientFunds';
  if (e instanceof DepositTermsError) return e.reason === 'no-withdrawal' ? 'deposits.noWithdrawal' : 'deposits.belowMinBalance';
  return null;
}

// Registered in the Transactions and the Accounts stacks; it only reads params and goes back.
type Props = NativeStackScreenProps<{ TransactionForm: TransactionFormParams }, 'TransactionForm'>;

export default function TransactionFormScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const id = route.params?.id;
  const errorText = (e: unknown) => {
    const key = writeErrorKey(e);
    return key ? t(key) : String(e);
  };
  const isEdit = id != null;

  const [type, setType] = useState<TransactionType>('expense');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(todayIso());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [toAccountId, setToAccountId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [isUnplanned, setIsUnplanned] = useState(false);
  const [showAccountChips, setShowAccountChips] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [isAccrual, setIsAccrual] = useState(false);

  const [accounts, setAccounts] = useState<Awaited<ReturnType<typeof getAccountsWithBalances>>>([]);
  const [categories, setCategories] = useState<Awaited<ReturnType<typeof getCategories>>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    navigation.setOptions({ title: isEdit ? t('transactions.edit') : t('transactions.add') });
  }, [isEdit, navigation, t]);

  useEffect(() => {
    (async () => {
      const [acc, cat] = await Promise.all([getAccountsWithBalances(getDb()), getCategories(getDb())]);
      setAccounts(acc);
      setCategories(cat);

      if (isEdit) {
        const db = getDb();
        const [tx] = await db.select().from(transactions).where(eq(transactions.id, id!));
        if (tx) {
          setType(tx.type);
          setAmountText(String(toMajorUnits(tx.amount)).replace('.', ','));
          setDate(tx.date);
          setAccountId(tx.accountId);
          setToAccountId(tx.toAccountId);
          setCategoryId(tx.categoryId);
          setNote(tx.note ?? '');
          setIsUnplanned(tx.isUnplanned);
          setIsAccrual(tx.source === 'interest');
        }
        setShowAccountChips(true); // editing is deliberate -- always show the full picker
      } else if (route.params?.type) {
        setType(route.params.type);
        setAccountId(route.params.accountId ?? null);
        setToAccountId(route.params.toAccountId ?? null);
      } else if (acc.length > 0) {
        const defaultId = selectDefaultAccount(acc);
        if (defaultId != null) {
          setAccountId(defaultId);
          setShowAccountChips(false);
        } else {
          setShowAccountChips(true);
        }
      }
      setLoading(false);
    })();
  }, [id, isEdit]);

  // Pre-select the most-recently-used category for this account+type combo (derived from
  // transaction history, not a stored preference). Only for add mode -- editing loads the
  // transaction's actual saved category above and shouldn't be second-guessed here. Re-runs
  // only when account or type actually change, so a manual category pick in between sticks.
  useEffect(() => {
    if (isEdit || loading) return;
    if (type === 'transfer' || accountId == null) {
      setCategoryId(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const lastId = await getLastUsedCategoryId(getDb(), accountId, type);
      if (!cancelled) setCategoryId(lastId);
    })();
    return () => {
      cancelled = true;
    };
  }, [accountId, type, isEdit, loading]);

  const categoryOptions = categories.filter((c) => c.type === (type === 'income' ? 'income' : 'expense'));
  const accountOptions = accounts.map((a) => ({ value: a.id, label: a.name }));
  const selectedAccountName = accounts.find((a) => a.id === accountId)?.name ?? null;

  const handleCreateCategory = async (name: string): Promise<number> => {
    const created = await createCategory(getDb(), { name, type: type === 'income' ? 'income' : 'expense' });
    const fresh = await getCategories(getDb());
    setCategories(fresh);
    return created.id;
  };

  const handleSave = async () => {
    setError(null);

    let amount: number;
    try {
      amount = toMinorUnits(amountText);
      if (!(amount > 0)) throw new Error('must be positive');
    } catch {
      setError(t('transactions.amountRequired'));
      return;
    }

    if (accountId == null) {
      setError(t('transactions.accountRequired'));
      return;
    }
    if (type === 'transfer') {
      if (toAccountId == null) {
        setError(t('transactions.toAccountRequired'));
        return;
      }
      if (toAccountId === accountId) {
        setError(t('transactions.sameAccountError'));
        return;
      }
    } else if (categoryId == null) {
      setError(t('transactions.categoryRequired'));
      return;
    }

    setSaving(true);
    try {
      const input = {
        date,
        amount,
        type,
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : null,
        categoryId: type === 'transfer' ? null : categoryId,
        isUnplanned: type === 'expense' ? isUnplanned : false,
        note: note.trim() || null,
      };
      if (isEdit) {
        await updateTransaction(getDb(), id!, input);
      } else {
        await createTransaction(getDb(), input);
      }
      navigation.goBack();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    Alert.alert(t('common.confirmDeleteTitle'), t('common.confirmDeleteMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteTransaction(getDb(), id!);
            navigation.goBack();
          } catch (e) {
            setError(errorText(e));
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-white dark:bg-slate-950">
        <Text className="text-gray-400 dark:text-slate-400">{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-white dark:bg-slate-950" contentContainerClassName="gap-5 p-4">
      {isAccrual ? (
        <Text className="text-sm text-gray-500 dark:text-slate-400">{t('deposits.interestEditHint')}</Text>
      ) : (
        <TransactionTypeSegmented value={type} onChange={setType} />
      )}

      <NumericKeypad value={amountText} onChange={setAmountText} />

      {isAccrual ? null : (
        <>
          <TouchableOpacity
            onPress={() => setShowDatePicker(true)}
            className="self-center rounded-full bg-gray-100 px-4 py-1.5 dark:bg-slate-800"
          >
            <Text className="text-sm text-gray-700 dark:text-slate-300">{date}</Text>
          </TouchableOpacity>
          {showDatePicker ? (
            <DateTimePicker
              value={parseIsoDate(date)}
              mode="date"
              onChange={(_event, selectedDate) => {
                setShowDatePicker(false);
                if (selectedDate) {
                  const d = selectedDate;
                  setDate(
                    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
                  );
                }
              }}
            />
          ) : null}

          {type === 'transfer' ? (
            <>
              <SelectField
                label={t('transactions.fromAccount')}
                value={accountId}
                options={accountOptions}
                placeholder={t('transactions.account')}
                onChange={setAccountId}
              />
              <SelectField
                label={t('transactions.toAccount')}
                value={toAccountId}
                options={accountOptions}
                placeholder={t('transactions.account')}
                onChange={setToAccountId}
              />
            </>
          ) : (
            <>
              <View>
                <Text className="mb-1 text-sm text-gray-500 dark:text-slate-400">{t('transactions.account')}</Text>
                {showAccountChips ? (
                  <View className="flex-row flex-wrap gap-2">
                    {accounts.map((a) => {
                      const active = a.id === accountId;
                      return (
                        <TouchableOpacity
                          key={a.id}
                          onPress={() => setAccountId(a.id)}
                          className={`rounded-full px-3 py-1.5 ${active ? 'bg-blue-600' : 'bg-gray-100 dark:bg-slate-800'}`}
                        >
                          <Text className={active ? 'text-sm text-white' : 'text-sm text-gray-700 dark:text-slate-300'}>
                            {a.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ) : (
                  <View className="flex-row items-center gap-2">
                    <Text className="text-base text-gray-900 dark:text-white">{selectedAccountName}</Text>
                    <TouchableOpacity onPress={() => setShowAccountChips(true)}>
                      <Text className="text-sm text-blue-600 dark:text-blue-400">{t('common.edit')}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              <View>
                <Text className="mb-1 text-sm text-gray-500 dark:text-slate-400">{t('transactions.category')}</Text>
                <CategoryGrid
                  categories={categoryOptions}
                  selectedId={categoryId}
                  onSelect={setCategoryId}
                  onCreate={handleCreateCategory}
                />
              </View>
            </>
          )}
        </>
      )}

      <TouchableOpacity onPress={() => setShowMore((v) => !v)}>
        <Text className="text-sm text-blue-600 dark:text-blue-400">
          {showMore ? `▴ ${t('transactions.more')}` : `▾ ${t('transactions.more')}`}
        </Text>
      </TouchableOpacity>

      {showMore ? (
        <>
          <View>
            <Text className="mb-1 text-sm text-gray-500 dark:text-slate-400">{t('transactions.note')}</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={t('transactions.notePlaceholder')}
              className="rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900 dark:border-slate-700 dark:text-white"
            />
          </View>

          {type === 'expense' ? (
            <View className="flex-row items-center justify-between">
              <Text className="text-sm text-gray-700 dark:text-slate-300">{t('transactions.unplanned')}</Text>
              <Switch value={isUnplanned} onValueChange={setIsUnplanned} />
            </View>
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

      {isEdit && !isAccrual ? (
        <TouchableOpacity
          onPress={handleDelete}
          className="items-center rounded-lg border border-red-300 py-3 dark:border-red-800"
        >
          <Text className="text-base font-semibold text-red-600 dark:text-red-400">{t('common.delete')}</Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  );
}
