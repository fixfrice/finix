import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import DateField from '../../../shared/components/DateField';
import MonthSelector from '../../../shared/components/MonthSelector';
import Segmented from '../../../shared/components/Segmented';
import { currentDate, currentMonth, shiftMonth } from '../../../shared/store/monthUtils';
import { formatRange, rangeOf, type PeriodChoice } from '../../../shared/store/period';

const KINDS = ['month', 'threeMonths', 'year', 'custom'] as const satisfies PeriodChoice['kind'][];

type PeriodSelectorProps = { value: PeriodChoice; onChange: (value: PeriodChoice) => void };

export default function PeriodSelector({ value, onChange }: PeriodSelectorProps) {
  const { t } = useTranslation();
  const range = rangeOf(value, currentDate());

  const pickKind = (kind: PeriodChoice['kind']) => {
    if (kind === 'month') onChange({ kind, month: currentMonth() });
    // Starts from what is on screen, so only the wrong end needs changing.
    else if (kind === 'custom') onChange({ kind, ...range });
    else onChange({ kind });
  };

  return (
    <View className="gap-2">
      <View className="px-4">
        <Segmented value={value.kind} options={KINDS.map((kind) => ({ value: kind, label: t(`period.${kind}`) }))} onChange={pickKind} />
      </View>
      {value.kind === 'month' ? (
        <MonthSelector
          month={value.month}
          onPrev={() => onChange({ kind: 'month', month: shiftMonth(value.month, -1) })}
          onNext={() => onChange({ kind: 'month', month: shiftMonth(value.month, 1) })}
          onPressMonth={() => onChange({ kind: 'month', month: currentMonth() })}
          monthAccessibilityLabel={t('transactions.currentMonth')}
        />
      ) : value.kind === 'custom' ? (
        <View className="flex-row gap-3 px-4">
          <View className="flex-1">
            <DateField label={t('period.from')} value={value.start} onChange={(start) => onChange({ ...value, start })} />
          </View>
          <View className="flex-1">
            <DateField label={t('period.to')} value={value.end} onChange={(end) => onChange({ ...value, end })} />
          </View>
        </View>
      ) : (
        <Text className="py-2 text-center text-base font-semibold text-gray-900">{formatRange(range)}</Text>
      )}
    </View>
  );
}
