import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { fromIso, toIso } from '../store/monthUtils';

type DateFieldProps = {
  label: string;
  value: string | null; // 'YYYY-MM-DD'
  placeholder?: string;
  onChange: (value: string) => void;
  onClear?: () => void;
};

export default function DateField({ label, value, placeholder, onChange, onClear }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Text className="mb-1 text-sm text-gray-500">{label}</Text>
      <View className="flex-row items-center gap-3">
        <TouchableOpacity
          onPress={() => setOpen(true)}
          className="flex-1 rounded-lg border border-gray-200 px-3 py-2"
        >
          <Text className={value ? 'text-base text-gray-900' : 'text-base text-gray-400'}>
            {value ?? placeholder}
          </Text>
        </TouchableOpacity>
        {value && onClear ? (
          <TouchableOpacity onPress={onClear}>
            <Text className="text-sm text-blue-600">✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {open ? (
        <DateTimePicker
          value={value ? fromIso(value) : new Date()}
          mode="date"
          onChange={(_event, selected) => {
            setOpen(false);
            if (selected) onChange(toIso(selected));
          }}
        />
      ) : null}
    </View>
  );
}
