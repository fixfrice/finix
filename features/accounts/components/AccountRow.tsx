import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Money from '../../../shared/components/Money';
import { accountTypeBadge } from '../../../shared/theme/colors';
import type { IoniconName } from '../../../shared/theme/categoryPresets';
import type { AccountType } from './AccountTypeSegmented';

const ICON_BY_TYPE: Record<AccountType, IoniconName> = {
  cash: 'cash-outline',
  card: 'card-outline',
  deposit: 'trending-up-outline',
};

type AccountRowProps = {
  name: string;
  type: AccountType;
  balance: number;
  subtitle: string;
  onPress: () => void;
};

export default function AccountRow({ name, type, balance, subtitle, onPress }: AccountRowProps) {
  return (
    <TouchableOpacity onPress={onPress} className="flex-row items-center gap-3 px-4 py-3">
      <View className="h-11 w-11 items-center justify-center rounded-xl" style={{ backgroundColor: accountTypeBadge[type] }}>
        <Ionicons name={ICON_BY_TYPE[type]} size={22} color="#fff" />
      </View>
      <View className="flex-1">
        <Text className="text-base font-medium text-gray-900" numberOfLines={1}>
          {name}
        </Text>
        <Text className="text-sm text-gray-500" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Money value={balance} className={`text-base font-semibold ${balance < 0 ? 'text-red-600' : 'text-gray-900'}`} />
    </TouchableOpacity>
  );
}
