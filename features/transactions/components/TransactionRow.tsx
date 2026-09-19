import { Text, TouchableOpacity, View } from 'react-native';
import Money from '../../../shared/components/Money';
import type { TransactionType } from './TransactionTypeSegmented';

type TransactionRowProps = {
  label: string;
  amount: number;
  type: TransactionType;
  isUnplanned: boolean;
  onPress: () => void;
};

export default function TransactionRow({ label, amount, type, isUnplanned, onPress }: TransactionRowProps) {
  const displayAmount = type === 'income' ? amount : type === 'expense' ? -amount : amount;

  return (
    <TouchableOpacity
      onPress={onPress}
      className="flex-row items-center justify-between border-b border-gray-100 px-4 py-3 dark:border-gray-800"
    >
      <View className="mr-2 flex-1 flex-row items-center gap-2">
        <Text className="text-base text-gray-900 dark:text-gray-100">{label}</Text>
        {isUnplanned ? (
          <View className="rounded-full bg-amber-100 px-2 py-0.5 dark:bg-amber-900">
            <Text className="text-xs text-amber-800 dark:text-amber-200">!</Text>
          </View>
        ) : null}
      </View>
      <Money value={displayAmount} colorBySign={type !== 'transfer'} className="text-base font-medium" />
    </TouchableOpacity>
  );
}
