import { useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { upsertBudget } from '../../../db/writes';
import { toMinorUnits, toMajorUnits } from '../../../lib/money';
import PrimaryButton from '../../../shared/components/PrimaryButton';
import { formatMonthName } from '../../../shared/store/monthUtils';
import NumericKeypad from '../../transactions/components/NumericKeypad';
import type { BudgetsStackScreenProps } from '../../../navigation/types';

export default function BudgetCategoryFormScreen({ route, navigation }: BudgetsStackScreenProps<'BudgetCategoryForm'>) {
  const { t } = useTranslation();
  const { categoryId, categoryName, month, currentPlanned } = route.params;

  const [amountText, setAmountText] = useState(currentPlanned > 0 ? String(toMajorUnits(currentPlanned)).replace('.', ',') : '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setError(null);
    let amount: number;
    try {
      amount = toMinorUnits(amountText.replace(/,$/, '') || '0');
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
    <View className="flex-1 gap-4 bg-white p-4">
      <View className="items-center gap-1 pt-2">
        <Text className="text-xl font-semibold text-gray-900">{categoryName}</Text>
        <Text className="text-sm text-gray-500">{t('budgets.limitFor', { month: formatMonthName(month, 'accusative') })}</Text>
      </View>
      <NumericKeypad fill value={amountText} onChange={setAmountText} />
      {error ? <Text className="text-center text-red-600">{error}</Text> : null}
      <PrimaryButton label={t('common.save')} disabled={saving} onPress={handleSave} />
    </View>
  );
}
