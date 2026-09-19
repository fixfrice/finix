import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CATEGORY_COLORS } from '../../../shared/theme/categoryPresets';

type ColorPickerProps = {
  value: string;
  onChange: (color: string) => void;
};

export default function ColorPicker({ value, onChange }: ColorPickerProps) {
  return (
    <View className="flex-row flex-wrap gap-3">
      {CATEGORY_COLORS.map((color) => {
        const active = color === value;
        return (
          <TouchableOpacity
            key={color}
            onPress={() => onChange(color)}
            className="h-10 w-10 items-center justify-center rounded-full"
            style={{ backgroundColor: color }}
          >
            {active ? <Ionicons name="checkmark" size={18} color="#fff" /> : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
