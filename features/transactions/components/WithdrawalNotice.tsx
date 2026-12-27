import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getWithdrawalPreview } from '../../../db/queries';
import { formatMoney } from '../../../lib/money';
import { formatFullDate } from '../../../shared/store/monthUtils';
import type { WithdrawalPreview } from '../../deposits/withdrawal';

type WithdrawalNoticeProps = { accountId: number; amount: number; date: string; isCash: boolean; today: string };

/** What the withdrawal will cost, before it is made; nothing when it is free. */
export default function WithdrawalNotice({ accountId, amount, date, isCash, today }: WithdrawalNoticeProps) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState<WithdrawalPreview | null>(null);

  useEffect(() => {
    let stale = false;
    setPreview(null);
    getWithdrawalPreview(getDb(), accountId, { amount, date, isCash }, today)
      .then((result) => {
        if (!stale) setPreview(result);
      })
      .catch((e) => console.warn('[deposits] withdrawal preview failed', e));
    return () => {
      stale = true;
    };
  }, [accountId, amount, date, isCash, today]);

  if (!preview || (preview.interestLost === 0 && preview.fee === 0)) return null;
  const { interestLost, fee, freeOn, balanceAfter } = preview;
  const kind = interestLost > 0 && fee > 0 ? 'both' : fee > 0 ? 'fee' : 'interest';
  return (
    <View className="gap-1 rounded-2xl bg-amber-50 p-4">
      <Text className="text-base font-semibold text-amber-900">
        {t(`deposits.withdrawalCost.${kind}`, { interest: formatMoney(interestLost), fee: formatMoney(fee) })}
      </Text>
      {freeOn ? <Text className="text-sm text-amber-800">{t('deposits.withdrawalCost.freeOn', { date: formatFullDate(freeOn) })}</Text> : null}
      <Text className="text-sm text-amber-800">{t('deposits.withdrawalCost.balanceAfter', { balance: formatMoney(balanceAfter) })}</Text>
    </View>
  );
}
