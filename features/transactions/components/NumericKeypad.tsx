import type { ReactNode } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { appendKeypadInput, BACKSPACE, DECIMAL_SEPARATOR, groupDigits } from '../numericKeypadInput';

const KEYS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  [DECIMAL_SEPARATOR, '0', BACKSPACE],
];

type NumericKeypadProps = {
  value: string;
  onChange: (value: string) => void;
  /** Takes all the height it is given: a large amount in the free space, large keys under it. */
  fill?: boolean;
  /** With `fill`: shown between the amount and the keys, within reach of the thumb. */
  accessory?: ReactNode;
};

export default function NumericKeypad({ value, onChange, fill, accessory }: NumericKeypadProps) {
  return (
    <View className={fill ? 'flex-1' : ''}>
      {fill ? (
        <View className="flex-1 items-center justify-center">
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            className={`text-6xl font-bold ${value ? 'text-gray-900' : 'text-gray-300'}`}
          >
            {groupDigits(value) || '0'} ₸
          </Text>
        </View>
      ) : (
        <Text className="mb-2 text-center text-4xl font-bold text-gray-900">{value || '0'}</Text>
      )}
      {accessory ? <View className="mb-4 items-center">{accessory}</View> : null}
      <View className="gap-2">
        {KEYS.map((row) => (
          <View key={row.join('')} className="flex-row gap-2">
            {row.map((key) => (
              <TouchableOpacity
                key={key}
                onPress={() => onChange(appendKeypadInput(value, key))}
                className={`flex-1 items-center justify-center bg-gray-100 ${fill ? 'h-16 rounded-2xl' : 'rounded-xl py-3'}`}
              >
                <Text className={`font-semibold text-gray-900 ${fill ? 'text-2xl' : 'text-xl'}`}>{key}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}
