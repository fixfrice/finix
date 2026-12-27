import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { InfoCard } from '../../accounts/components/InfoCard';

type InsightCardProps = {
  title: string;
  /** The card's one number and what it is; null when there is nothing to count from. */
  headline: { value: string; caption: string; isBad?: boolean } | null;
  children?: ReactNode;
};

export default function InsightCard({ title, headline, children }: InsightCardProps) {
  return (
    <InfoCard title={title}>
      {headline ? (
        <View>
          <Text numberOfLines={1} adjustsFontSizeToFit className={`text-3xl font-bold ${headline.isBad ? 'text-red-600' : 'text-gray-900'}`}>
            {headline.value}
          </Text>
          <Text className="text-sm text-gray-500">{headline.caption}</Text>
        </View>
      ) : null}
      {children}
    </InfoCard>
  );
}
