import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { Obligation } from '../../../db/queries';
import { formatMoney } from '../../../lib/money';
import IconBadge from '../../../shared/components/IconBadge';
import { formatDayLabel } from '../../../shared/store/monthUtils';
import { DEFAULT_CATEGORY_COLOR, DEFAULT_CATEGORY_ICON, type IoniconName } from '../../../shared/theme/categoryPresets';
import { dueDate, obligationStatus, summarizeObligations } from '../obligations';

const STATUS_COLOR = { paid: 'text-green-700', due: 'text-gray-500', overdue: 'text-red-600' };

type Props = {
  obligations: Obligation[];
  month: string;
  today: string;
  onToggle: (obligation: Obligation) => void;
  onEdit: (id: number) => void;
  onAdd: () => void;
};

export default function ObligationsBlock({ obligations, month, today, onToggle, onEdit, onAdd }: Props) {
  const { t } = useTranslation();
  const { total, paid, left } = summarizeObligations(obligations);

  return (
    <View className="mx-4 mb-2 rounded-3xl bg-white py-4">
      <View className="flex-row items-center justify-between pl-5 pr-2">
        <Text className="text-base font-semibold text-gray-900">{t('recurring.title')}</Text>
        <TouchableOpacity onPress={onAdd} className="h-11 justify-center px-3">
          <Text className="text-sm font-semibold text-blue-600">{t('common.add')}</Text>
        </TouchableOpacity>
      </View>

      {obligations.length === 0 ? (
        <Text className="px-5 text-sm text-gray-600">{t('recurring.emptyHint')}</Text>
      ) : (
        <View className="px-5 pb-2">
          <Text className="text-2xl font-bold text-gray-900">
            {left > 0 ? t('recurring.left', { amount: formatMoney(left) }) : t('recurring.allPaid')}
          </Text>
          <Text className="text-sm text-gray-600">
            {t('recurring.paidOf', { paid: formatMoney(paid), total: formatMoney(total) })}
          </Text>
        </View>
      )}

      {obligations.map((o) => {
        const isPaid = o.paidAmount != null;
        const due = dueDate(o.dayOfMonth, month);
        const status = obligationStatus(due, isPaid, today);
        return (
          <View key={o.id} className="flex-row items-center">
            <TouchableOpacity onPress={() => onEdit(o.id)} className="flex-1 flex-row items-center gap-3 py-2 pl-5">
              <IconBadge
                icon={(o.icon as IoniconName | null) ?? DEFAULT_CATEGORY_ICON}
                color={o.color ?? DEFAULT_CATEGORY_COLOR}
                size={40}
              />
              <View className="flex-1">
                <Text numberOfLines={1} className="text-base font-semibold text-gray-900">
                  {o.name}
                </Text>
                <Text className={`text-sm ${STATUS_COLOR[status]}`}>
                  {t(`recurring.status.${status}`, { date: formatDayLabel(due) })}
                </Text>
              </View>
              <Text className="text-base font-semibold text-gray-900">{formatMoney(o.paidAmount ?? o.amount)}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onToggle(o)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isPaid }}
              accessibilityLabel={t('recurring.markPaid', { name: o.name })}
              className="h-14 w-16 items-center justify-center"
            >
              <Ionicons
                name={isPaid ? 'checkmark-circle' : 'ellipse-outline'}
                size={32}
                color={isPaid ? '#16a34a' : '#94a3b8'}
              />
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
}
