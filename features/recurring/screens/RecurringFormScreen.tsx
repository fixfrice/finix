import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { eq } from 'drizzle-orm';
import { getDb } from '../../../db/client';
import { recurringExpenses } from '../../../db/schema';
import { getAccountsWithBalances, getCategories, lastUsedAccounts } from '../../../db/queries';
import { createCategory, createRecurring, updateRecurring } from '../../../db/writes';
import { toMajorUnits, toMinorUnits } from '../../../lib/money';
import PrimaryButton from '../../../shared/components/PrimaryButton';
import { selectDefaultAccount } from '../../transactions/accountSelection';
import CategoryGrid from '../../transactions/components/CategoryGrid';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RecurringFormParams } from '../../../navigation/types';

// Registered in the Budgets and Insights stacks; it only reads params and goes back.
type Props = NativeStackScreenProps<{ RecurringForm: RecurringFormParams }, 'RecurringForm'>;

const INPUT = 'h-16 rounded-2xl border-2 border-gray-100 bg-gray-50 px-4 text-center text-lg text-gray-900';

export default function RecurringFormScreen({ route, navigation }: Props) {
  const { t } = useTranslation();
  const { id, from } = route.params ?? {};
  const isEdit = id != null;

  const [amountText, setAmountText] = useState('');
  const [name, setName] = useState('');
  const [dayText, setDayText] = useState('');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [isArchived, setIsArchived] = useState(false);

  const [accounts, setAccounts] = useState<Awaited<ReturnType<typeof getAccountsWithBalances>>>([]);
  const [categories, setCategories] = useState<Awaited<ReturnType<typeof getCategories>>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    navigation.setOptions({ title: t(isEdit ? 'recurring.edit' : 'recurring.add') });
  }, [isEdit, navigation, t]);

  useEffect(() => {
    (async () => {
      const db = getDb();
      const [acc, cat, last] = await Promise.all([
        getAccountsWithBalances(db),
        getCategories(db, { includeArchived: true }),
        lastUsedAccounts(db),
      ]);
      setAccounts(acc);
      setCategories(cat);
      const template = isEdit ? db.select().from(recurringExpenses).where(eq(recurringExpenses.id, id)).get() : undefined;
      const known = template ?? (from && { ...from, dayOfMonth: Number(from.date.slice(8)) });
      if (known) {
        setAmountText(String(toMajorUnits(known.amount)).replace('.', ','));
        setName(known.name);
        setDayText(String(known.dayOfMonth));
        setCategoryId(known.categoryId);
      }
      setIsArchived(template?.isArchived ?? false);
      // A new template cannot take an archived account: it is not among the choices.
      const fromAccountId = acc.find((a) => a.id === from?.accountId)?.id;
      setAccountId(template?.accountId ?? fromAccountId ?? last.expense ?? selectDefaultAccount(acc));
      setLoading(false);
    })();
  }, [id, isEdit, from]);

  const categoryOptions = categories.filter((c) => c.type === 'expense' && (!c.isArchived || c.id === categoryId));

  const handleCreateCategory = async (categoryName: string): Promise<number> => {
    const created = await createCategory(getDb(), { name: categoryName, type: 'expense' });
    setCategories(await getCategories(getDb(), { includeArchived: true }));
    return created.id;
  };

  const write = async (action: () => Promise<unknown>) => {
    setSaving(true);
    try {
      await action();
      navigation.goBack();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    setError(null);
    let amount = 0;
    try {
      amount = toMinorUnits(amountText);
    } catch {
      // Reported below together with zero and negative amounts.
    }
    const dayOfMonth = /^\d{1,2}$/.test(dayText.trim()) ? Number(dayText) : 0;

    if (amount <= 0) return setError(t('transactions.amountRequired'));
    if (!name.trim()) return setError(t('recurring.nameRequired'));
    if (dayOfMonth < 1 || dayOfMonth > 31) return setError(t('recurring.dayInvalid'));
    if (accountId == null) return setError(t('transactions.accountRequired'));
    if (categoryId == null) return setError(t('transactions.categoryRequired'));

    const input = { name: name.trim(), amount, dayOfMonth, accountId, categoryId };
    await write(() => (isEdit ? updateRecurring(getDb(), id, input) : createRecurring(getDb(), input, from?.transactionIds)));
  };

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text className="text-gray-400">{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1 bg-white">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-6 p-4">
        <View className="gap-2">
          <Text className="text-center text-base text-gray-500">{t('recurring.amount')}</Text>
          <TextInput
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="decimal-pad"
            placeholder="0 ₸"
            placeholderTextColor="#d1d5db"
            className="text-center text-5xl font-bold text-gray-900"
          />
        </View>

        <View className="flex-row gap-3">
          <View className="flex-1 gap-2">
            <Text className="text-center text-base text-gray-500">{t('recurring.name')}</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={t('recurring.namePlaceholder')}
              placeholderTextColor="#9ca3af"
              className={INPUT}
            />
          </View>
          <View className="w-28 gap-2">
            <Text className="text-center text-base text-gray-500">{t('recurring.day')}</Text>
            <TextInput
              value={dayText}
              onChangeText={setDayText}
              keyboardType="number-pad"
              maxLength={2}
              placeholder="1–31"
              placeholderTextColor="#9ca3af"
              className={INPUT}
            />
          </View>
        </View>
        <Text className="-mt-4 text-center text-xs text-gray-400">{t('recurring.dayHint')}</Text>

        <View className="gap-2">
          <Text className="text-base text-gray-500">{t('transactions.account')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {accounts.map((a) => {
              const active = a.id === accountId;
              return (
                <TouchableOpacity
                  key={a.id}
                  onPress={() => setAccountId(a.id)}
                  className={`h-12 justify-center rounded-full px-5 ${active ? 'bg-blue-600' : 'bg-gray-100'}`}
                >
                  <Text className={`text-base ${active ? 'text-white' : 'text-gray-700'}`}>{a.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View className="gap-3">
          <Text className="text-base text-gray-500">{t('transactions.category')}</Text>
          <CategoryGrid
            large
            categories={categoryOptions}
            selectedId={categoryId}
            onSelect={setCategoryId}
            onCreate={handleCreateCategory}
          />
        </View>

        {isEdit ? (
          <View className="gap-2">
            <TouchableOpacity
              onPress={() => write(() => updateRecurring(getDb(), id, { isArchived: !isArchived }))}
              disabled={saving}
              className="h-14 items-center justify-center rounded-2xl border border-gray-300"
            >
              <Text className="text-base font-semibold text-gray-700">
                {t(isArchived ? 'recurring.unarchive' : 'recurring.archive')}
              </Text>
            </TouchableOpacity>
            {isArchived ? null : (
              <Text className="text-center text-xs text-gray-400">{t('recurring.archiveHint')}</Text>
            )}
          </View>
        ) : null}
      </ScrollView>
      <View className="gap-2 px-4 pb-4 pt-2">
        {error ? <Text className="text-center text-red-600">{error}</Text> : null}
        <PrimaryButton label={t('common.save')} disabled={saving} onPress={handleSave} />
      </View>
    </KeyboardAvoidingView>
  );
}
