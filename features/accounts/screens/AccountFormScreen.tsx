import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { eq } from 'drizzle-orm';
import { getDb } from '../../../db/client';
import { accounts } from '../../../db/schema';
import { createAccount, updateAccount } from '../../../db/writes';
import { writeErrorText } from '../../../shared/writeErrorText';
import { toMinorUnits, toMajorUnits } from '../../../lib/money';
import { currentDate } from '../../../shared/store/monthUtils';
import AccountTypeSegmented, { type AccountType } from '../components/AccountTypeSegmented';
import type { AccountsStackScreenProps } from '../../../navigation/types';

export default function AccountFormScreen({ route, navigation }: AccountsStackScreenProps<'AccountForm'>) {
  const { t } = useTranslation();
  const id = route.params?.id;
  const isEdit = id != null;

  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('cash');
  const [openingBalanceText, setOpeningBalanceText] = useState('0');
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

    let openingBalance: number;
    try {
      openingBalance = toMinorUnits(openingBalanceText || '0');
    } catch {
      setError(t('transactions.amountRequired'));
      return;
    }

    setSaving(true);
    try {
      if (isEdit) {
        await updateAccount(getDb(), id!, { name: name.trim(), type, openingBalance }, currentDate());
      } else {
        await createAccount(getDb(), { name: name.trim(), type, openingBalance });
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
      <View className="flex-1 items-center justify-center bg-white dark:bg-black">
        <Text className="text-gray-400">{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-white dark:bg-black" contentContainerClassName="gap-4 p-4">
      <View>
        <Text className="mb-1 text-sm text-gray-500 dark:text-gray-400">{t('accounts.name')}</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={t('accounts.namePlaceholder')}
          className="rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900 dark:border-gray-700 dark:text-gray-100"
        />
      </View>

      <View>
        <Text className="mb-1 text-sm text-gray-500 dark:text-gray-400">{t('accounts.type')}</Text>
        <AccountTypeSegmented value={type} onChange={setType} />
      </View>

      <View>
        <Text className="mb-1 text-sm text-gray-500 dark:text-gray-400">{t('accounts.openingBalance')}</Text>
        <TextInput
          value={openingBalanceText}
          onChangeText={setOpeningBalanceText}
          keyboardType="decimal-pad"
          placeholder="0,00"
          className="rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900 dark:border-gray-700 dark:text-gray-100"
        />
      </View>

      {error ? <Text className="text-red-600 dark:text-red-400">{error}</Text> : null}

      <TouchableOpacity
        onPress={handleSave}
        disabled={saving}
        className={`items-center rounded-lg py-3 ${saving ? 'bg-blue-300' : 'bg-blue-600'}`}
      >
        <Text className="text-base font-semibold text-white">{t('common.save')}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}
