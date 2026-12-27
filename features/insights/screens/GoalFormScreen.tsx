import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getAccountsWithBalances, getGoals } from '../../../db/queries';
import { createGoal, deleteGoal, updateGoal } from '../../../db/writes';
import { formatMoney, toMajorUnits, toMinorUnits } from '../../../lib/money';
import DateField from '../../../shared/components/DateField';
import PrimaryButton from '../../../shared/components/PrimaryButton';
import SelectField, { type SelectOption } from '../../../shared/components/SelectField';
import { currentDate } from '../../../shared/store/monthUtils';
import type { InsightsStackScreenProps } from '../../../navigation/types';

const INPUT = 'rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900';

export default function GoalFormScreen({ route, navigation }: InsightsStackScreenProps<'GoalForm'>) {
  const { t } = useTranslation();
  const id = route.params?.id;

  const [name, setName] = useState('');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [accounts, setAccounts] = useState<SelectOption<number>[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    navigation.setOptions({ title: t(id != null ? 'goals.edit' : 'goals.add') });
  }, [id, navigation, t]);

  useEffect(() => {
    (async () => {
      const [all, goals] = await Promise.all([getAccountsWithBalances(getDb()), getGoals(getDb(), currentDate())]);
      const goal = goals.find((g) => g.id === id);
      const taken = new Set(goals.filter((g) => g !== goal).map((g) => g.accountId));
      const free = all.filter((a) => !taken.has(a.id));
      const options = [...free.filter((a) => a.type === 'deposit'), ...free.filter((a) => a.type !== 'deposit')].map((a) => ({
        value: a.id,
        label: `${a.name} · ${formatMoney(a.balance ?? 0)}`,
      }));
      if (goal) {
        setName(goal.name);
        setAmountText(String(toMajorUnits(goal.targetAmount)).replace('.', ','));
        setDate(goal.targetDate);
        setAccountId(goal.accountId);
        // Archived since: still the goal's account until another one is picked.
        if (!options.some((o) => o.value === goal.accountId)) options.push({ value: goal.accountId, label: goal.accountName });
      }
      setAccounts(options);
      setLoading(false);
    })();
  }, [id]);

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
    let targetAmount = 0;
    try {
      targetAmount = toMinorUnits(amountText);
    } catch {
      // Reported below together with zero and negative amounts.
    }
    if (!name.trim()) return setError(t('goals.nameRequired'));
    if (targetAmount <= 0) return setError(t('transactions.amountRequired'));
    if (date == null) return setError(t('goals.dateRequired'));
    if (accountId == null) return setError(t('transactions.accountRequired'));

    const input = { name: name.trim(), targetAmount, targetDate: date, accountId };
    await write(() => (id != null ? updateGoal(getDb(), id, input) : createGoal(getDb(), input)));
  };

  const handleDelete = (goalId: number) =>
    Alert.alert(t('common.confirmDeleteTitle'), t('goals.deleteMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => void write(() => deleteGoal(getDb(), goalId)) },
    ]);

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text className="text-gray-400">{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1 bg-white">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4 p-4">
        <View>
          <Text className="mb-1 text-sm text-gray-500">{t('goals.name')}</Text>
          <TextInput value={name} onChangeText={setName} placeholder={t('goals.namePlaceholder')} placeholderTextColor="#9ca3af" className={INPUT} />
        </View>
        <View>
          <Text className="mb-1 text-sm text-gray-500">{t('goals.amount')}</Text>
          <TextInput value={amountText} onChangeText={setAmountText} keyboardType="decimal-pad" placeholder="0 ₸" placeholderTextColor="#9ca3af" className={INPUT} />
        </View>
        <DateField label={t('goals.date')} value={date} placeholder={t('goals.datePlaceholder')} onChange={setDate} />
        <View className="gap-1">
          <SelectField label={t('goals.account')} value={accountId} options={accounts} placeholder={t('goals.accountPlaceholder')} onChange={setAccountId} />
          <Text className="text-xs text-gray-500">{t('goals.accountHint')}</Text>
        </View>
        {id != null ? (
          <TouchableOpacity onPress={() => handleDelete(id)} disabled={saving} className="h-14 items-center justify-center rounded-2xl border border-red-300">
            <Text className="text-base font-semibold text-red-600">{t('common.delete')}</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
      <View className="gap-2 px-4 pb-4 pt-2">
        {error ? <Text className="text-center text-red-600">{error}</Text> : null}
        <PrimaryButton label={t('common.save')} disabled={saving} onPress={handleSave} />
      </View>
    </KeyboardAvoidingView>
  );
}
