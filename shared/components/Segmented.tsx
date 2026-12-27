import { Text, TouchableOpacity, View } from 'react-native';

type SegmentedProps<T extends string | number> = {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
};

export default function Segmented<T extends string | number>({ value, options, onChange }: SegmentedProps<T>) {
  return (
    <View className="flex-row rounded-lg bg-gray-100 p-1">
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <TouchableOpacity
            key={opt.value}
            onPress={() => onChange(opt.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            className={`flex-1 items-center rounded-md py-2 ${active ? 'bg-white' : ''}`}
          >
            <Text className={active ? 'text-sm font-semibold text-gray-900' : 'text-sm text-gray-500'}>{opt.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
