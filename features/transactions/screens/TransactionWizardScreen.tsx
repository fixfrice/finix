import { useEffect } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { getDb } from '../../../db/client';
import { getTransactionSubject } from '../../../db/queries';
import { createTransaction, type NewTransactionInput } from '../../../db/writes';
import { currentDate } from '../../../shared/store/monthUtils';
import { useUndoStore } from '../../../shared/store/useUndoStore';
import type { TransactionWizardParams } from '../../../navigation/types';
import TransactionWizard from '../components/TransactionWizard';

// Registered in the Transactions, Accounts and Insights stacks; it only reads params and goes back.
type Props = NativeStackScreenProps<{ TransactionWizard: TransactionWizardParams }, 'TransactionWizard'>;

export default function TransactionWizardScreen({ route, navigation }: Props) {
  const { show, dismiss } = useUndoStore.getState();

  // The bar of the previous entry would lie over the keypad.
  useEffect(() => dismiss(), [dismiss]);

  const handleSubmit = async (input: NewTransactionInput) => {
    const id = await createTransaction(getDb(), input, currentDate());
    navigation.goBack();
    show({ id, amount: input.amount, subject: await getTransactionSubject(getDb(), id) });
  };

  return <TransactionWizard preset={route.params} onSubmit={handleSubmit} onClose={navigation.goBack} />;
}
