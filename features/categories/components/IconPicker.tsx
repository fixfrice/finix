import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CATEGORY_ICONS, type IoniconName } from '../../../shared/theme/categoryPresets';

type IconPickerProps = {
  value: IoniconName;
  color: string;
  onChange: (icon: IoniconName) => void;
};

export default function IconPicker({ value, color, onChange }: IconPickerProps) {
  return (
    <View className="flex-row flex-wrap gap-3">
      {CATEGORY_ICONS.map((icon) => {
        const active = icon === value;
        return (
          <TouchableOpacity
            key={icon}
            onPress={() => onChange(icon)}
            className={`h-12 w-12 items-center justify-center rounded-full border-2 ${
              active ? 'border-blue-500' : 'border-transparent bg-gray-200 dark:bg-slate-700'
            }`}
            style={active ? { backgroundColor: color } : undefined}
          >
            <Ionicons name={icon} size={20} color={active ? '#fff' : '#6b7280'} />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
