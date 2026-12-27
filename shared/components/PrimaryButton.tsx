import { Text, TouchableOpacity } from 'react-native';

type PrimaryButtonProps = { label: string; disabled?: boolean; onPress: () => void };

/** The main action of a screen, sized for a thumb. */
export default function PrimaryButton({ label, disabled = false, onPress }: PrimaryButtonProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      className={`h-16 items-center justify-center rounded-2xl ${disabled ? 'bg-blue-300' : 'bg-blue-600'}`}
    >
      <Text className="text-lg font-semibold text-white">{label}</Text>
    </TouchableOpacity>
  );
}
