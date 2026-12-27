import { useEffect } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { deleteTransaction } from '../../../db/writes';
import { formatMoney } from '../../../lib/money';
import { currentDate } from '../../../shared/store/monthUtils';
import { useUndoStore } from '../../../shared/store/useUndoStore';
import { writeErrorText } from '../../../shared/writeErrorText';

const VISIBLE_MS = 5000;

export default function UndoBar({ bottom }: { bottom: number }) {
  const { t } = useTranslation();
  const { entry, dismiss, markUndone } = useUndoStore();

  useEffect(() => {
    if (!entry) return;
    const timer = setTimeout(dismiss, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [entry, dismiss]);

  if (!entry) return null;

  const handleUndo = async () => {
    dismiss();
    try {
      await deleteTransaction(getDb(), entry.id, currentDate());
      markUndone();
    } catch (e) {
      Alert.alert(t('transactions.undoFailed'), writeErrorText(e, t) ?? String(e));
    }
  };

  return (
    <View
      accessibilityLiveRegion="polite"
      className="absolute left-4 right-4 flex-row items-center rounded-2xl bg-gray-900 pl-4"
      style={{ bottom, elevation: 10 }}
    >
      <Text numberOfLines={2} className="flex-1 py-3 text-base text-white">
        {t('transactions.recorded', { amount: formatMoney(entry.amount), subject: entry.subject })}
      </Text>
      <TouchableOpacity onPress={handleUndo} className="h-14 justify-center px-4">
        <Text className="text-base font-semibold text-blue-300">{t('transactions.undo')}</Text>
      </TouchableOpacity>
    </View>
  );
}
