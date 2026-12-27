import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { eq } from 'drizzle-orm';
import { getDb } from '../../../db/client';
import { accounts } from '../../../db/schema';
import { createAccount, updateAccount } from '../../../db/writes';
import { replanReminders } from '../../deposits/notifications';
import { writeErrorText } from '../../../shared/writeErrorText';
import { toMinorUnits, toMajorUnits } from '../../../lib/money';
import { currentDate } from '../../../shared/store/monthUtils';
import PrimaryButton from '../../../shared/components/PrimaryButton';
import AccountTypeSegmented, { type AccountType } from '../components/AccountTypeSegmented';
import type { AccountsStackScreenProps } from '../../../navigation/types';

export default function AccountFormScreen({ route, navigation }: AccountsStackScreenProps<'AccountForm'>) {
  const { t } = useTranslation();
  const id = route.params?.id;
  const isEdit = id != null;

  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('cash');
  const [openingBalanceText, setOpeningBalanceText] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [loading, setLoading] = useState(isEdit);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    navigation.setOptions({ title: isEdit ? t('accounts.editAccount') : t('accounts.addAccount') });
  }, [isEdit, navigation, t]);

  useEffect(() => {
    if (!isEdit) return;
    (async () => {
      const db = getDb();
      const [account] = await db.select().from(accounts).where(eq(accounts.id, id!));
      if (account) {
        setName(account.name);
        setType(account.type);
        setCardLast4(account.cardLast4 ?? '');
        setOpeningBalanceText(String(toMajorUnits(account.openingBalance)).replace('.', ','));
      }
      setLoading(false);
    })();
  }, [id, isEdit]);

  const handleSave = async () => {
    setError(null);
    if (!name.trim()) {
      setError(t('accounts.nameRequired'));
      return;
    }

    if (type === 'card' && cardLast4 && !/^\d{4}$/.test(cardLast4)) {
      setError(t('accounts.cardLast4Invalid'));
      return;
    }

    let openingBalance: number;
    try {
      openingBalance = toMinorUnits(openingBalanceText || '0');
    } catch {
      setError(t('transactions.amountRequired'));
      return;
    }

    const input = { name: name.trim(), type, openingBalance, cardLast4: cardLast4 || null };
    setSaving(true);
    try {
      if (isEdit) {
        await updateAccount(getDb(), id!, input, currentDate());
        // A reminder carries the deposit's name.
        void replanReminders();
      } else {
        await createAccount(getDb(), input);
      }
      navigation.goBack();
    } catch (e) {
      setError(writeErrorText(e, t) ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text className="text-gray-400">{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1 bg-white">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="grow justify-center gap-8 p-4">
        <View className="gap-2">
          <Text className="text-center text-base text-gray-500">{t('accounts.openingBalance')}</Text>
          <TextInput
            value={openingBalanceText}
            onChangeText={setOpeningBalanceText}
            keyboardType="decimal-pad"
            placeholder="0 ₸"
            placeholderTextColor="#d1d5db"
            className="text-center text-5xl font-bold text-gray-900"
          />
        </View>

        <AccountTypeSegmented value={type} onChange={setType} />

        <View className="gap-2">
          <Text className="text-center text-base text-gray-500">{t('accounts.name')}</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t('accounts.namePlaceholder')}
            placeholderTextColor="#9ca3af"
            className="h-16 rounded-2xl border-2 border-gray-100 bg-gray-50 px-4 text-center text-lg text-gray-900"
          />
        </View>

        {type === 'card' ? (
          <View className="gap-2">
            <Text className="text-center text-base text-gray-500">{t('accounts.cardLast4')}</Text>
            <TextInput
              value={cardLast4}
              onChangeText={setCardLast4}
              keyboardType="number-pad"
              maxLength={4}
              placeholder="1234"
              placeholderTextColor="#9ca3af"
              className="h-16 rounded-2xl border-2 border-gray-100 bg-gray-50 px-4 text-center text-lg text-gray-900"
            />
          </View>
        ) : null}

        {error ? <Text className="text-center text-red-600">{error}</Text> : null}
      </ScrollView>
      <View className="px-4 pb-4 pt-2">
        <PrimaryButton label={t('common.save')} disabled={saving} onPress={handleSave} />
      </View>
    </KeyboardAvoidingView>
  );
}
