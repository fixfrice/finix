import { useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Cushion } from '../../../db/queries';
import { formatMoney, formatRate } from '../../../lib/money';
import SelectField from '../../../shared/components/SelectField';
import { InfoButton } from '../../accounts/components/InfoCard';
import type { WizardPreset } from '../../transactions/wizard';

type CushionCardProps = {
  cushion: Cushion;
  onTransfer: (preset: WizardPreset) => void;
  onOpenDeposit: () => void;
  onAddObligations: () => void;
};

/** How much of the cushion is there, and what to do with the money above it. */
export default function CushionCard({ cushion, onTransfer, onOpenDeposit, onAddObligations }: CushionCardProps) {
  const { t } = useTranslation();
  const { months, plan, savers, source } = cushion;
  const [pickedId, setPickedId] = useState<number | null>(null);
  const target = savers.find((s) => s.accountId === pickedId) ?? savers[0];

  const surplusPart = (surplus: number) => (
    <>
      <Text className="text-sm text-gray-700">{t('cushion.surplus', { amount: formatMoney(surplus) })}</Text>
      {target && source ? (
        <>
          <SelectField
            label={t('cushion.target')}
            value={target.accountId}
            options={savers.map((s) => ({ value: s.accountId, label: t('cushion.option', { name: s.name, rate: formatRate(s.effectiveBps) }) }))}
            placeholder={t('cushion.target')}
            onChange={setPickedId}
          />
          <InfoButton
            label={t('cushion.transfer')}
            onPress={() =>
              onTransfer({
                type: 'transfer',
                accountId: source.accountId,
                toAccountId: target.accountId,
                suggestedAmount: Math.min(surplus, source.available),
              })
            }
          />
        </>
      ) : (
        <InfoButton label={t('cushion.openDeposit')} onPress={onOpenDeposit} />
      )}
    </>
  );

  return (
    <View className="gap-3 bg-white p-4">
      <Text className="text-lg font-bold text-gray-900">{t('cushion.title')}</Text>
      {plan ? (
        <>
          <View className="h-2.5 overflow-hidden rounded-full bg-gray-100">
            <View className="h-2.5 rounded-full bg-green-500" style={{ width: `${(plan.covered / plan.target) * 100}%` }} />
          </View>
          <View>
            <Text className="text-base font-semibold text-gray-900">
              {t('cushion.progress', { covered: formatMoney(plan.covered), target: formatMoney(plan.target) })}
            </Text>
            <Text className="text-sm text-gray-500">{t('cushion.goal', { count: months })}</Text>
          </View>
          {plan.surplus > 0 ? surplusPart(plan.surplus) : null}
          {plan.covered < plan.target ? (
            <Text className="text-sm text-gray-700">{t('cushion.missing', { amount: formatMoney(plan.target - plan.covered) })}</Text>
          ) : null}
        </>
      ) : (
        <>
          <Text className="text-sm text-gray-500">{t('cushion.noObligations')}</Text>
          <InfoButton label={t('cushion.addObligations')} onPress={onAddObligations} />
        </>
      )}
    </View>
  );
}
