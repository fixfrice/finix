import { useState } from 'react';
import { Switch, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NewTransactionInput } from '../../../db/writes';
import { formatDayLabel } from '../../../shared/store/monthUtils';
import type { WizardPreset } from '../../transactions/wizard';
import TransactionWizard from '../../transactions/components/TransactionWizard';
import type { ReviewedRow, Target } from '../plan';

type Props = {
  row: ReviewedRow;
  /** Rows of the merchant still without a category, this one included. */
  count: number;
  accountId: number;
  onFile: (target: Target, remember: boolean) => void;
  /** Absent when the user opened one row from the list. */
  onPostpone?: () => void;
  onClose: () => void;
};

/** Asks where a statement row goes with the wizard's own steps; amount, date and account are the statement's. */
export default function FilingStep({ row: reviewed, count, accountId, onFile, onPostpone, onClose }: Props) {
  const { t } = useTranslation();
  const { row, direction } = reviewed;
  const isOwnOperation = row.operation.includes('сво');
  const [isTransfer, setIsTransfer] = useState(reviewed.target?.type === 'transfer' || isOwnOperation);
  const [remember, setRemember] = useState(true);

  const side: WizardPreset = isTransfer && row.amount > 0 ? { toAccountId: accountId } : { accountId };
  const preset: WizardPreset = {
    ...side,
    type: isTransfer ? 'transfer' : direction === 'out' ? 'expense' : 'income',
    amount: Math.abs(row.amount),
    date: row.date,
  };

  const handleSubmit = async (input: NewTransactionInput) => {
    if (input.type !== 'transfer') return onFile({ type: input.type, categoryId: input.categoryId! }, remember);
    onFile({ type: 'transfer', accountId: input.accountId === accountId ? input.toAccountId! : input.accountId }, remember);
  };

  const isRefund = direction === 'out' && row.amount > 0;
  const header = (
    <View className="mx-4 gap-2 rounded-2xl bg-gray-50 px-4 py-3">
      <Text numberOfLines={2} className="text-lg font-semibold text-gray-900">
        {row.details || row.operation}
      </Text>
      <Text className="text-sm text-gray-500">
        {[
          formatDayLabel(row.date),
          isRefund ? t(row.isFxDifference ? 'import.fxDifference' : 'import.refund') : row.operation,
          row.original,
          count > 1 ? t('import.sameMerchant', { count }) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      <View className="min-h-11 flex-row items-center justify-between gap-3">
        <Text className="flex-1 text-sm text-gray-700">{t('import.remember')}</Text>
        <Switch value={remember} onValueChange={setRemember} />
      </View>
      <View className="flex-row flex-wrap gap-2">
        <TouchableOpacity onPress={() => setIsTransfer((v) => !v)} className="h-11 justify-center rounded-full bg-blue-50 px-4">
          <Text className="text-sm font-semibold text-blue-700">
            {t(isTransfer ? 'import.toCategory' : 'import.toOwnAccount')}
          </Text>
        </TouchableOpacity>
        {onPostpone ? (
          <TouchableOpacity onPress={onPostpone} className="h-11 justify-center rounded-full bg-gray-200 px-4">
            <Text className="text-sm font-semibold text-gray-700">{t('import.postpone')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );

  return (
    <TransactionWizard key={String(isTransfer)} preset={preset} filing={header} onSubmit={handleSubmit} onClose={onClose} />
  );
}
