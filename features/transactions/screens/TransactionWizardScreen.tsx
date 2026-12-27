import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { getDb } from '../../../db/client';
import { createTransaction, type NewTransactionInput } from '../../../db/writes';
import { currentDate } from '../../../shared/store/monthUtils';
import type { TransactionWizardParams } from '../../../navigation/types';
import TransactionWizard from '../components/TransactionWizard';

// Registered in the Transactions and the Accounts stacks; it only reads params and goes back.
type Props = NativeStackScreenProps<{ TransactionWizard: TransactionWizardParams }, 'TransactionWizard'>;

export default function TransactionWizardScreen({ route, navigation }: Props) {
  const handleSubmit = async (input: NewTransactionInput) => {
    await createTransaction(getDb(), input, currentDate());
    navigation.goBack();
  };

  return <TransactionWizard preset={route.params} onSubmit={handleSubmit} onClose={navigation.goBack} />;
}
