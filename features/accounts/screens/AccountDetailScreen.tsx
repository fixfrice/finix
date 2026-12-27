import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getAccountsWithBalances } from '../../../db/queries';
import { formatMoney } from '../../../lib/money';
import { useUndoStore } from '../../../shared/store/useUndoStore';
import type { AccountsStackScreenProps } from '../../../navigation/types';
import AccountLayout from '../components/AccountLayout';
import ActionButtons, { type AccountAction } from '../components/ActionButtons';
import { InfoButton, InfoCard, InfoRow } from '../components/InfoCard';

type Account = Awaited<ReturnType<typeof getAccountsWithBalances>>[number];

/** A card or cash; a deposit has its own screen. */
export default function AccountDetailScreen({ route, navigation }: AccountsStackScreenProps<'AccountDetail'>) {
  const { t } = useTranslation();
  const { accountId } = route.params;
  const [accounts, setAccounts] = useState<Account[]>([]);

  const undone = useUndoStore((s) => s.undone);
  useFocusEffect(
    useCallback(() => {
      getAccountsWithBalances(getDb()).then((rows) => {
        // The form may have just turned it into a deposit.
        if (rows.find((a) => a.id === accountId)?.type === 'deposit') navigation.replace('DepositDetail', { accountId });
        else setAccounts(rows);
      });
    }, [accountId, navigation, undone])
  );

  const account = accounts.find((a) => a.id === accountId);
  if (!account) return null;

  const transfer = (sides: { accountId?: number; toAccountId?: number }) =>
    navigation.navigate('TransactionWizard', { type: 'transfer', ...sides });
  const cash = accounts.filter((a) => a.type === 'cash');
  const actions: AccountAction[] = [
    { icon: 'add', label: t('accounts.topUp'), onPress: () => transfer({ toAccountId: accountId }) },
    { icon: 'swap-horizontal', label: t('accounts.transfer'), onPress: () => transfer({ accountId }) },
  ];
  // With several cash accounts «Снять» could not tell which one, and «Перевести» asks anyway.
  if (account.type === 'card' && cash.length === 1) {
    actions.push({ icon: 'cash-outline', label: t('accounts.withdraw'), onPress: () => transfer({ accountId, toAccountId: cash[0].id }) });
  }

  return (
    <AccountLayout
      account={account}
      balance={account.balance ?? 0}
      onOpenTransaction={(id) => navigation.navigate('TransactionForm', { id })}
      actions={<ActionButtons actions={actions} />}
      info={
        <>
          <InfoCard>
            <InfoRow label={t('accounts.type')} value={t(account.type === 'card' ? 'accounts.typeCard' : 'accounts.typeCash')} />
            {account.cardLast4 ? <InfoRow label={t('accounts.cardNumber')} value={`*${account.cardLast4}`} /> : null}
            <InfoRow label={t('accounts.openingBalance')} value={formatMoney(account.openingBalance)} />
          </InfoCard>
          <InfoButton label={t('accounts.editAccount')} onPress={() => navigation.navigate('AccountForm', { id: accountId })} />
        </>
      }
    />
  );
}
