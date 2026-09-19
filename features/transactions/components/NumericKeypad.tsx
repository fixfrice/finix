import { Text, TouchableOpacity, View } from 'react-native';
import { appendKeypadInput, BACKSPACE, DECIMAL_SEPARATOR } from '../numericKeypadInput';

const KEYS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  [DECIMAL_SEPARATOR, '0', BACKSPACE],
];

type NumericKeypadProps = {
  value: string;
  onChange: (value: string) => void;
};

export default function NumericKeypad({ value, onChange }: NumericKeypadProps) {
  return (
    <View>
      <Text className="mb-2 text-center text-4xl font-bold text-gray-900 dark:text-white">{value || '0'}</Text>
      <View className="gap-2">
        {KEYS.map((row) => (
          <View key={row.join('')} className="flex-row gap-2">
            {row.map((key) => (
              <TouchableOpacity
                key={key}
                onPress={() => onChange(appendKeypadInput(value, key))}
                className="flex-1 items-center justify-center rounded-xl bg-gray-100 py-3 dark:bg-slate-800"
              >
                <Text className="text-xl font-semibold text-gray-900 dark:text-white">{key}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}
