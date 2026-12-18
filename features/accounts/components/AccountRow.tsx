import { Text, TouchableOpacity, View } from 'react-native';
import Money from '../../../shared/components/Money';
import IconBadge from '../../../shared/components/IconBadge';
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
  subtitle?: string;
  onPress: () => void;
};

export default function AccountRow({ name, type, balance, subtitle, onPress }: AccountRowProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      className="mb-3 flex-row items-center gap-3 rounded-2xl border border-gray-100 bg-gray-50 p-4 dark:border-slate-800 dark:bg-slate-900"
    >
      <IconBadge icon={ICON_BY_TYPE[type]} color={accountTypeBadge[type]} size={44} />
      <View className="flex-1">
        <Text className="text-base font-medium text-gray-900 dark:text-white">{name}</Text>
        {subtitle ? <Text className="text-xs text-gray-500 dark:text-slate-400">{subtitle}</Text> : null}
      </View>
      <Money value={balance} colorBySign className="text-base font-semibold" />
    </TouchableOpacity>
  );
}
