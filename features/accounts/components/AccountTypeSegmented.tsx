import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';

export type AccountType = 'cash' | 'card' | 'deposit';

type AccountTypeSegmentedProps = {
  value: AccountType;
  onChange: (value: AccountType) => void;
};

export default function AccountTypeSegmented({ value, onChange }: AccountTypeSegmentedProps) {
  const { t } = useTranslation();
  const options: { key: AccountType; label: string }[] = [
    { key: 'cash', label: t('accounts.typeCash') },
    { key: 'card', label: t('accounts.typeCard') },
    { key: 'deposit', label: t('accounts.typeDeposit') },
  ];

  return (
    <View className="flex-row rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
      {options.map((opt) => {
        const active = value === opt.key;
        return (
          <TouchableOpacity
            key={opt.key}
            onPress={() => onChange(opt.key)}
            className={`flex-1 items-center rounded-md py-2 ${active ? 'bg-white dark:bg-gray-700' : ''}`}
          >
            <Text
              className={
                active
                  ? 'text-sm font-semibold text-gray-900 dark:text-gray-100'
                  : 'text-sm text-gray-500 dark:text-gray-400'
              }
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
