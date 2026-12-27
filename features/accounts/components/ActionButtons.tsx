import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { IoniconName } from '../../../shared/theme/categoryPresets';
import { palette } from '../../../shared/theme/colors';

export type AccountAction = { icon: IoniconName; label: string; onPress: () => void };

export default function ActionButtons({ actions }: { actions: AccountAction[] }) {
  return (
    <View className="flex-row gap-3">
      {actions.map(({ icon, label, onPress }) => (
        <TouchableOpacity key={label} onPress={onPress} className="h-28 flex-1 items-center justify-center gap-2 rounded-2xl bg-white">
          <View className="h-12 w-12 items-center justify-center rounded-full bg-blue-50">
            <Ionicons name={icon} size={24} color={palette.accent} />
          </View>
          <Text className="text-sm font-medium text-gray-900">{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}
