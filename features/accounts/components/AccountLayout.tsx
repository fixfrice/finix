import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import Money from '../../../shared/components/Money';
import { currentMonth } from '../../../shared/store/monthUtils';
import type { PeriodChoice } from '../../../shared/store/period';
import { accountTypeHeader, palette } from '../../../shared/theme/colors';
import type { AccountType } from './AccountTypeSegmented';
import StatementTab from './StatementTab';

const TABS = ['actions', 'info', 'statement'] as const;

type AccountLayoutProps = {
  account: { id: number; name: string; type: AccountType };
  balance: number;
  actions: ReactNode;
  info: ReactNode;
  onOpenTransaction: (id: number) => void;
};

/** What an account and a deposit share: a header in the type's colour, three tabs and the statement. */
export default function AccountLayout({ account, balance, actions, info, onOpenTransaction }: AccountLayoutProps) {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<(typeof TABS)[number]>('actions');
  // Kept here, so that leaving the statement tab does not forget the period.
  const [period, setPeriod] = useState<PeriodChoice>({ kind: 'month', month: currentMonth() });

  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1" style={{ backgroundColor: palette.background }}>
      {focused ? <StatusBar style="light" /> : null}
      <View className="px-4 pb-6" style={{ backgroundColor: accountTypeHeader[account.type], paddingTop: insets.top }}>
        <View className="h-14 flex-row items-center">
          <TouchableOpacity
            onPress={navigation.goBack}
            accessibilityLabel={t('common.back')}
            className="-ml-2 h-11 w-11 items-center justify-center"
          >
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text className="flex-1 text-lg font-semibold text-white" numberOfLines={1}>
            {account.name}
          </Text>
        </View>
        <Text className="mt-2 text-sm text-white/90">
          {t(account.type === 'deposit' ? 'accounts.saved' : 'accounts.available')}
        </Text>
        <Money value={balance} className="text-4xl font-bold text-white" numberOfLines={1} adjustsFontSizeToFit />
      </View>

      <View className="flex-row border-b border-gray-200 bg-white">
        {TABS.map((key) => {
          const active = key === tab;
          return (
            <TouchableOpacity
              key={key}
              onPress={() => setTab(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              className={`h-12 flex-1 items-center justify-center border-b-2 ${active ? 'border-blue-600' : 'border-transparent'}`}
            >
              <Text className={active ? 'text-base font-semibold text-blue-600' : 'text-base text-gray-500'}>
                {t(`accounts.tabs.${key}`)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {tab === 'statement' ? (
        <StatementTab account={account} period={period} onPeriodChange={setPeriod} onOpenTransaction={onOpenTransaction} />
      ) : (
        <ScrollView key={tab} keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4 p-4">
          {tab === 'actions' ? actions : info}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
