import { Text, TouchableOpacity, View } from 'react-native';
import Money from '../../../shared/components/Money';
import IconBadge from '../../../shared/components/IconBadge';
import type { IoniconName } from '../../../shared/theme/categoryPresets';

type TransactionRowProps = {
  label: string;
  icon?: IoniconName;
  iconColor?: string;
  amount: number;
  colorBySign: boolean;
  isUnplanned: boolean;
  onPress: () => void;
};

export default function TransactionRow({ label, icon, iconColor, amount, colorBySign, isUnplanned, onPress }: TransactionRowProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      className="mx-4 mb-2 flex-row items-center gap-3 rounded-2xl bg-white px-3 py-3 dark:bg-slate-800"
      style={{ shadowColor: '#1e3a8a', shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 }}
    >
      {icon && iconColor ? <IconBadge icon={icon} color={iconColor} size={40} /> : null}
      <View className="flex-1 flex-row items-center gap-2">
        <Text className="flex-shrink text-base text-gray-900 dark:text-gray-100" numberOfLines={1}>
          {label}
        </Text>
        {isUnplanned ? (
          <View className="rounded-full bg-amber-100 px-2 py-0.5 dark:bg-amber-900">
            <Text className="text-xs text-amber-800 dark:text-amber-200">!</Text>
          </View>
        ) : null}
      </View>
      <Money
        value={amount}
        colorBySign={colorBySign}
        className={`text-base font-semibold ${colorBySign ? '' : 'text-gray-900 dark:text-gray-100'}`}
      />
    </TouchableOpacity>
  );
}
