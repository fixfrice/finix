import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { accountTypeBadge } from '../../../shared/theme/colors';
import type { IoniconName } from '../../../shared/theme/categoryPresets';

export type AccountType = 'cash' | 'card' | 'deposit';

type AccountTypeSegmentedProps = {
  value: AccountType;
  onChange: (value: AccountType) => void;
};

export default function AccountTypeSegmented({ value, onChange }: AccountTypeSegmentedProps) {
  const { t } = useTranslation();
  const options: { key: AccountType; label: string; icon: IoniconName }[] = [
    { key: 'cash', label: t('accounts.typeCash'), icon: 'cash-outline' },
    { key: 'card', label: t('accounts.typeCard'), icon: 'card-outline' },
    { key: 'deposit', label: t('accounts.typeDeposit'), icon: 'trending-up-outline' },
  ];

  return (
    <View className="flex-row gap-3">
      {options.map((opt) => {
        const active = value === opt.key;
        return (
          <TouchableOpacity
            key={opt.key}
            onPress={() => onChange(opt.key)}
            className={`h-28 flex-1 items-center justify-center gap-2 rounded-2xl border-2 ${
              active ? 'border-blue-600 bg-blue-50' : 'border-gray-100 bg-gray-50'
            }`}
          >
            <Ionicons name={opt.icon} size={32} color={accountTypeBadge[opt.key]} />
            <Text className={`text-base ${active ? 'font-semibold text-blue-700' : 'text-gray-700'}`}>{opt.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
