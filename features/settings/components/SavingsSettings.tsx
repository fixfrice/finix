import { useCallback, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { readSavingsSettings, saveSavingsSettings, type SavingsSettings as Values } from '../../../db/savingsSettings';
import { enableReminders } from '../../deposits/notifications';
import { palette } from '../../../shared/theme/colors';

type StepperProps = { label: string; value: number; min: number; max: number; onChange: (value: number) => void };

function Stepper({ label, value, min, max, onChange }: StepperProps) {
  const { t } = useTranslation();
  const button = (icon: 'remove' | 'add', next: number) => {
    const disabled = next < min || next > max;
    return (
      <TouchableOpacity
        onPress={() => onChange(next)}
        disabled={disabled}
        accessibilityLabel={`${label}: ${t(icon === 'add' ? 'common.more' : 'common.less')}`}
        className={`h-11 w-11 items-center justify-center rounded-full bg-blue-50 ${disabled ? 'opacity-40' : ''}`}
      >
        <Ionicons name={icon} size={22} color={palette.accent} />
      </TouchableOpacity>
    );
  };
  return (
    <View className="flex-row items-center gap-3">
      <Text className="flex-1 text-sm text-gray-700">{label}</Text>
      {button('remove', value - 1)}
      <Text className="w-8 text-center text-lg font-semibold text-gray-900">{value}</Text>
      {button('add', value + 1)}
    </View>
  );
}

export default function SavingsSettings() {
  const { t } = useTranslation();
  const [values, setValues] = useState<Values | null>(null);

  // Read on focus: restoring a backup brings its own settings.
  useFocusEffect(useCallback(() => setValues(readSavingsSettings(getDb())), []));

  if (!values) return null;
  const change = (update: Partial<Values>) => {
    saveSavingsSettings(getDb(), update);
    setValues({ ...values, ...update });
    if (update.remindDaysBefore != null) void enableReminders();
  };
  return (
    <>
      <Text className="mt-4 self-start text-base font-semibold text-gray-900">{t('cushion.settingsTitle')}</Text>
      <View className="w-full gap-3">
        <Stepper label={t('cushion.months')} value={values.cushionMonths} min={1} max={24} onChange={(cushionMonths) => change({ cushionMonths })} />
        <Stepper label={t('cushion.remindDays')} value={values.remindDaysBefore} min={0} max={30} onChange={(remindDaysBefore) => change({ remindDaysBefore })} />
      </View>
    </>
  );
}
