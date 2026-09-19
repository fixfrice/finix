import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { IoniconName } from '../theme/categoryPresets';

type IconBadgeProps = {
  icon: IoniconName;
  color: string;
  size?: number;
};

export default function IconBadge({ icon, color, size = 44 }: IconBadgeProps) {
  return (
    <View
      className="items-center justify-center rounded-full"
      style={{ backgroundColor: color, width: size, height: size }}
    >
      <Ionicons name={icon} size={Math.round(size * 0.45)} color="#fff" />
    </View>
  );
}
