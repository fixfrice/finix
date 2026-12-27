import { Text, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatFullDate } from '../../../shared/store/monthUtils';
import type { DepositEnd } from '../reminders';

export default function EndBanner({ end, onPress }: { end: DepositEnd; onPress?: () => void }) {
  const { t } = useTranslation();
  return (
    <TouchableOpacity onPress={onPress} disabled={!onPress} className="gap-1 rounded-2xl bg-amber-50 p-4">
      <Text className="text-base font-semibold text-amber-900">{t(`deposits.reminder.${end.kind}Title`, { name: end.name })}</Text>
      <Text className="text-sm text-amber-800">{t(`deposits.reminder.${end.kind}Text`, { date: formatFullDate(end.date) })}</Text>
    </TouchableOpacity>
  );
}
