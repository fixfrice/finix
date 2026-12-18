import { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { upsertBudget } from '../../../db/writes';
import { toMinorUnits, toMajorUnits } from '../../../lib/money';
import type { BudgetsStackScreenProps } from '../../../navigation/types';

export default function BudgetCategoryFormScreen({ route, navigation }: BudgetsStackScreenProps<'BudgetCategoryForm'>) {
  const { t } = useTranslation();
  const { categoryId, categoryName, month, currentPlanned } = route.params;

  const [amountText, setAmountText] = useState(String(toMajorUnits(currentPlanned)).replace('.', ','));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setError(null);
    let amount: number;
    try {
      amount = toMinorUnits(amountText || '0');
      if (amount < 0) throw new Error('negative');
    } catch {
      setError(t('transactions.amountRequired'));
      return;
    }

    setSaving(true);
    try {
      await upsertBudget(getDb(), categoryId, month, amount);
      navigation.goBack();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View className="flex-1 gap-4 bg-white p-4 dark:bg-black">
      <Text className="text-lg font-semibold text-gray-900 dark:text-gray-100">{categoryName}</Text>

      <View>
        <Text className="mb-1 text-sm text-gray-500 dark:text-gray-400">{t('budgets.budgetAmount')}</Text>
        <TextInput
          value={amountText}
          onChangeText={setAmountText}
          keyboardType="decimal-pad"
          autoFocus
          className="rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900 dark:border-gray-700 dark:text-gray-100"
        />
      </View>

      {error ? <Text className="text-red-600 dark:text-red-400">{error}</Text> : null}

      <TouchableOpacity
        onPress={handleSave}
        disabled={saving}
        className={`items-center rounded-lg py-3 ${saving ? 'bg-blue-300' : 'bg-blue-600'}`}
      >
        <Text className="text-base font-semibold text-white">{t('common.save')}</Text>
      </TouchableOpacity>
    </View>
  );
}
