import type { ReactNode } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

export function InfoCard({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View className="gap-3 rounded-2xl bg-white p-4">
      {title ? <Text className="text-lg font-bold text-gray-900">{title}</Text> : null}
      {children}
    </View>
  );
}

export function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center justify-between gap-4">
      <Text className="flex-1 text-sm text-gray-500">{label}</Text>
      <Text className="text-base text-gray-900">{value}</Text>
    </View>
  );
}

export function InfoButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} className="h-12 items-center justify-center rounded-2xl border border-blue-600 bg-white">
      <Text className="text-base font-semibold text-blue-600">{label}</Text>
    </TouchableOpacity>
  );
}
