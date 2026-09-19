import { useState } from 'react';
import { FlatList, Modal, Pressable, Text, TouchableOpacity, View } from 'react-native';

export type SelectOption<T> = { value: T; label: string };

type SelectFieldProps<T extends string | number> = {
  label: string;
  value: T | null;
  options: SelectOption<T>[];
  placeholder: string;
  onChange: (value: T) => void;
};

export default function SelectField<T extends string | number>({
  label,
  value,
  options,
  placeholder,
  onChange,
}: SelectFieldProps<T>) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  return (
    <View>
      <Text className="mb-1 text-sm text-gray-500 dark:text-gray-400">{label}</Text>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        className="rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700"
      >
        <Text className={selected ? 'text-base text-gray-900 dark:text-gray-100' : 'text-base text-gray-400'}>
          {selected ? selected.label : placeholder}
        </Text>
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable className="flex-1 justify-end bg-black/40" onPress={() => setOpen(false)}>
          <Pressable className="max-h-96 rounded-t-2xl bg-white p-2 dark:bg-gray-900">
            <FlatList
              data={options}
              keyExtractor={(item) => String(item.value)}
              renderItem={({ item }) => (
                <TouchableOpacity
                  onPress={() => {
                    onChange(item.value);
                    setOpen(false);
                  }}
                  className="px-4 py-3"
                >
                  <Text className="text-base text-gray-900 dark:text-gray-100">{item.label}</Text>
                </TouchableOpacity>
              )}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
