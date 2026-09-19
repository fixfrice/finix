import { Text, type TextProps } from 'react-native';
import { formatMoney } from '../../lib/money';

type MoneyProps = Omit<TextProps, 'children'> & {
  /** Amount in minor units. */
  value: number;
  signDisplay?: 'auto' | 'always' | 'never';
  /** Colors the text green/red by sign -- used for transaction rows, not static labels. */
  colorBySign?: boolean;
  className?: string;
};

export default function Money({ value, signDisplay = 'auto', colorBySign = false, className, ...rest }: MoneyProps) {
  const signClass = colorBySign
    ? value > 0
      ? 'text-green-700 dark:text-emerald-400'
      : value < 0
        ? 'text-red-600 dark:text-red-400'
        : ''
    : '';
  return (
    <Text className={[signClass, className].filter(Boolean).join(' ')} {...rest}>
      {formatMoney(value, { signDisplay })}
    </Text>
  );
}
