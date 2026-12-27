import { useEffect, useState } from 'react';
import { Alert, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { eq } from 'drizzle-orm';
import DateTimePicker from '@react-native-community/datetimepicker';
import { getDb } from '../../../db/client';
import { categories as categoriesTable, transactions } from '../../../db/schema';
import { DERIVED_SOURCES, getAccountsWithBalances, getCategories, getDepositTerms } from '../../../db/queries';
import {
  updateTransaction,
  deleteTransaction,
  createCategory,
} from '../../../db/writes';
import { writeErrorText } from '../../../shared/writeErrorText';
import { toMinorUnits, toMajorUnits } from '../../../lib/money';
import { categoryFor, initialChoice, NO_CATEGORY, pickCategory } from '../categoryChoice';
import { currentDate, fromIso, toIso } from '../../../shared/store/monthUtils';
import TransactionTypeSegmented, { type TransactionType } from '../components/TransactionTypeSegmented';
import NumericKeypad from '../components/NumericKeypad';
import CategoryGrid from '../components/CategoryGrid';
import SelectField from '../../../shared/components/SelectField';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { TransactionFormParams } from '../../../navigation/types';

// Registered in the Transactions, Accounts and Settings stacks; it only reads params and goes back.
type Props = NativeStackScreenProps<{ TransactionForm: TransactionFormParams }, 'TransactionForm'>;

export default function TransactionFormScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const { id } = route.params;
  const errorText = (e: unknown) => writeErrorText(e, t) ?? String(e);

  const [type, setType] = useState<TransactionType>('expense');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(currentDate());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [toAccountId, setToAccountId] = useState<number | null>(null);
  const [categoryChoice, setCategoryChoice] = useState(NO_CATEGORY);
  const [note, setNote] = useState('');
  const [isUnplanned, setIsUnplanned] = useState(false);
  const [isCash, setIsCash] = useState(false);
  const [feeAccounts, setFeeAccounts] = useState(new Set<number>());
  const [showMore, setShowMore] = useState(false);
  // Written by the app from a deposit's terms: only the amount and note can be corrected.
  const [derived, setDerived] = useState<'interest' | 'cost' | null>(null);
  // An expense with a negative amount, from a bank statement: the form shows and edits it without the sign.
  const [isRefund, setIsRefund] = useState(false);

  const [accounts, setAccounts] = useState<Awaited<ReturnType<typeof getAccountsWithBalances>>>([]);
  const [categories, setCategories] = useState<Awaited<ReturnType<typeof getCategories>>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [acc, cat, deposits] = await Promise.all([getAccountsWithBalances(getDb()), getCategories(getDb()), getDepositTerms(getDb())]);
      setFeeAccounts(new Set([...deposits.values()].filter((d) => d.withdrawFeeBps > 0).map((d) => d.accountId)));
      setAccounts(acc);
      setCategories(cat);

      const [row] = await getDb()
        .select({ tx: transactions, categoryType: categoriesTable.type })
        .from(transactions)
        .leftJoin(categoriesTable, eq(categoriesTable.id, transactions.categoryId))
        .where(eq(transactions.id, id));
      if (row) {
        const { tx, categoryType } = row;
        setType(tx.type);
        setAmountText(String(toMajorUnits(Math.abs(tx.amount))).replace('.', ','));
        setDate(tx.date);
        setAccountId(tx.accountId);
        setToAccountId(tx.toAccountId);
        setCategoryChoice(initialChoice(tx, categoryType));
        setNote(tx.note ?? '');
        setIsUnplanned(tx.isUnplanned);
        setIsCash(tx.isCash);
        if (DERIVED_SOURCES.includes(tx.source)) setDerived(tx.source === 'interest' ? 'interest' : 'cost');
        setIsRefund(tx.amount < 0);
      }
      setLoading(false);
    })();
  }, [id]);

  const categoryType = type === 'income' ? 'income' : 'expense';
  const categoryId = categoryFor(categoryChoice, type);
  const categoryOptions = categories.filter((c) => c.type === categoryType);
  const canBeCash = type === 'transfer' && accountId != null && feeAccounts.has(accountId);
  const accountOptions = accounts.map((a) => ({ value: a.id, label: a.name }));

  const handleCreateCategory = async (name: string): Promise<number> => {
    const created = await createCategory(getDb(), { name, type: categoryType });
    const fresh = await getCategories(getDb());
    setCategories(fresh);
    return created.id;
  };

  const handleSave = async () => {
    setError(null);

    let amount: number;
    try {
      amount = toMinorUnits(amountText);
      // 0: the bank did not charge what the terms say.
      if (!(amount > 0 || (derived === 'cost' && amount === 0))) throw new Error('must be positive');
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
        amount: isRefund ? -amount : amount,
        type,
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : null,
        categoryId,
        isUnplanned: type === 'expense' ? isUnplanned : false,
        isCash: canBeCash && isCash,
        note: note.trim() || null,
      };
      await updateTransaction(getDb(), id, input, currentDate());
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
            await deleteTransaction(getDb(), id, currentDate());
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
      <View className="flex-1 items-center justify-center bg-white">
        <Text className="text-gray-400">{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="gap-5 p-4">
      {derived ? (
        <Text className="text-sm text-gray-500">{t(derived === 'interest' ? 'deposits.interestEditHint' : 'deposits.costEditHint')}</Text>
      ) : isRefund ? (
        <Text className="text-sm text-gray-500">{t('transactions.refundHint')}</Text>
      ) : (
        <TransactionTypeSegmented value={type} onChange={setType} />
      )}

      <NumericKeypad value={amountText} onChange={setAmountText} />

      {derived ? null : (
        <>
          <TouchableOpacity
            onPress={() => setShowDatePicker(true)}
            className="self-center rounded-full bg-gray-100 px-4 py-1.5"
          >
            <Text className="text-sm text-gray-700">{date}</Text>
          </TouchableOpacity>
          {showDatePicker ? (
            <DateTimePicker
              value={fromIso(date)}
              mode="date"
              onChange={(_event, selectedDate) => {
                setShowDatePicker(false);
                if (selectedDate) setDate(toIso(selectedDate));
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
              {canBeCash ? (
                <View className="flex-row items-center justify-between">
                  <Text className="text-sm text-gray-700">{t('transactions.inCash')}</Text>
                  <Switch value={isCash} onValueChange={setIsCash} />
                </View>
              ) : null}
            </>
          ) : (
            <>
              <View>
                <Text className="mb-1 text-sm text-gray-500">{t('transactions.account')}</Text>
                <View className="flex-row flex-wrap gap-2">
                  {accounts.map((a) => {
                    const active = a.id === accountId;
                    return (
                      <TouchableOpacity
                        key={a.id}
                        onPress={() => setAccountId(a.id)}
                        className={`rounded-full px-3 py-1.5 ${active ? 'bg-blue-600' : 'bg-gray-100'}`}
                      >
                        <Text className={active ? 'text-sm text-white' : 'text-sm text-gray-700'}>
                          {a.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View>
                <Text className="mb-1 text-sm text-gray-500">{t('transactions.category')}</Text>
                <CategoryGrid
                  categories={categoryOptions}
                  selectedId={categoryId}
                  onSelect={(picked) => setCategoryChoice((prev) => pickCategory(prev, type, picked))}
                  onCreate={handleCreateCategory}
                />
              </View>
            </>
          )}
        </>
      )}

      <TouchableOpacity onPress={() => setShowMore((v) => !v)}>
        <Text className="text-sm text-blue-600">
          {showMore ? `▴ ${t('transactions.more')}` : `▾ ${t('transactions.more')}`}
        </Text>
      </TouchableOpacity>

      {showMore ? (
        <>
          <View>
            <Text className="mb-1 text-sm text-gray-500">{t('transactions.note')}</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={t('transactions.notePlaceholder')}
              className="rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900"
            />
          </View>

          {type === 'expense' ? (
            <View className="flex-row items-center justify-between">
              <Text className="text-sm text-gray-700">{t('transactions.unplanned')}</Text>
              <Switch value={isUnplanned} onValueChange={setIsUnplanned} />
            </View>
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

      {!derived ? (
        <TouchableOpacity
          onPress={handleDelete}
          className="items-center rounded-lg border border-red-300 py-3"
        >
          <Text className="text-base font-semibold text-red-600">{t('common.delete')}</Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  );
}
