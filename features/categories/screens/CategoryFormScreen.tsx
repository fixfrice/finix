import { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { eq } from 'drizzle-orm';
import { getDb } from '../../../db/client';
import { categories } from '../../../db/schema';
import { createCategory, updateCategory, deleteCategory, CategoryInUseError } from '../../../db/writes';
import {
  DEFAULT_CATEGORY_ICON,
  DEFAULT_CATEGORY_COLOR,
  type IoniconName,
} from '../../../shared/theme/categoryPresets';
import IconPicker from '../components/IconPicker';
import ColorPicker from '../components/ColorPicker';
import type { SettingsStackScreenProps } from '../../../navigation/types';

export default function CategoryFormScreen({ route, navigation }: SettingsStackScreenProps<'CategoryForm'>) {
  const { t } = useTranslation();
  const id = route.params?.id;
  const isEdit = id != null;

  const [name, setName] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [icon, setIcon] = useState<IoniconName>(DEFAULT_CATEGORY_ICON);
  const [color, setColor] = useState(DEFAULT_CATEGORY_COLOR);
  const [isSystem, setIsSystem] = useState(false);
  const [isArchived, setIsArchived] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    navigation.setOptions({ title: isEdit ? t('categories.editCategory') : t('categories.addCategory') });
  }, [isEdit, navigation, t]);

  useEffect(() => {
    if (!isEdit) return;
    (async () => {
      const db = getDb();
      const [row] = await db.select().from(categories).where(eq(categories.id, id!));
      if (row) {
        setName(row.name);
        setType(row.type);
        setIcon((row.icon as IoniconName) ?? DEFAULT_CATEGORY_ICON);
        setColor(row.color ?? DEFAULT_CATEGORY_COLOR);
        setIsSystem(row.isSystem);
        setIsArchived(row.isArchived);
      }
      setLoading(false);
    })();
  }, [id, isEdit]);

  const handleSave = async () => {
    setError(null);
    if (!name.trim()) {
      setError(t('categories.nameRequired'));
      return;
    }
    setSaving(true);
    try {
      if (isEdit) {
        await updateCategory(getDb(), id!, { name: name.trim(), icon, color });
      } else {
        await createCategory(getDb(), { name: name.trim(), type, icon, color });
      }
      navigation.goBack();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async () => {
    if (id == null) return;
    setSaving(true);
    try {
      await updateCategory(getDb(), id, { isArchived: !isArchived });
      setIsArchived(!isArchived);
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (id == null) return;
    const categoryId = id;
    Alert.alert(t('categories.confirmDeleteTitle'), t('categories.confirmDeleteMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteCategory(getDb(), categoryId);
            navigation.goBack();
          } catch (e) {
            if (e instanceof CategoryInUseError) {
              Alert.alert(
                t('categories.inUseTitle'),
                t('categories.inUseMessage', {
                  transactionCount: e.transactionCount,
                  budgetCount: e.budgetCount,
                }),
                [
                  { text: t('common.cancel'), style: 'cancel' },
                  {
                    text: t('categories.archive'),
                    onPress: async () => {
                      try {
                        await updateCategory(getDb(), categoryId, { isArchived: true });
                        navigation.goBack();
                      } catch (archiveError) {
                        setError(String(archiveError));
                      }
                    },
                  },
                ]
              );
            } else {
              setError(String(e));
            }
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-white dark:bg-slate-950">
        <Text className="text-gray-400 dark:text-slate-400">{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-white dark:bg-slate-950" contentContainerClassName="gap-4 p-4">
      <View>
        <View className="mb-1 flex-row items-center gap-2">
          <Text className="text-sm text-gray-500 dark:text-slate-400">{t('categories.name')}</Text>
          {isEdit && isSystem ? (
            <Text className="text-xs text-gray-400 dark:text-slate-500">· {t('categories.defaultBadge')}</Text>
          ) : null}
        </View>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={t('categories.namePlaceholder')}
          className="rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900 dark:border-slate-700 dark:text-white"
        />
      </View>

      <View>
        <Text className="mb-1 text-sm text-gray-500 dark:text-slate-400">{t('categories.type')}</Text>
        <View className="flex-row rounded-lg bg-gray-100 p-1 dark:bg-slate-800">
          {(['expense', 'income'] as const).map((opt) => {
            const active = type === opt;
            return (
              <TouchableOpacity
                key={opt}
                onPress={() => !isEdit && setType(opt)}
                disabled={isEdit}
                className={`flex-1 items-center rounded-md py-2 ${active ? 'bg-white dark:bg-slate-700' : ''}`}
              >
                <Text
                  className={
                    active
                      ? 'text-sm font-semibold text-gray-900 dark:text-white'
                      : 'text-sm text-gray-500 dark:text-slate-400'
                  }
                >
                  {opt === 'expense' ? t('transactions.typeExpense') : t('transactions.typeIncome')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View>
        <Text className="mb-1 text-sm text-gray-500 dark:text-slate-400">{t('categories.icon')}</Text>
        <IconPicker value={icon} color={color} onChange={setIcon} />
      </View>

      <View>
        <Text className="mb-1 text-sm text-gray-500 dark:text-slate-400">{t('categories.color')}</Text>
        <ColorPicker value={color} onChange={setColor} />
      </View>

      {error ? <Text className="text-red-600 dark:text-red-400">{error}</Text> : null}

      <TouchableOpacity
        onPress={handleSave}
        disabled={saving}
        className={`items-center rounded-lg py-3 ${saving ? 'bg-blue-300' : 'bg-blue-600'}`}
      >
        <Text className="text-base font-semibold text-white">{t('common.save')}</Text>
      </TouchableOpacity>

      {isEdit ? (
        <>
          <TouchableOpacity
            onPress={handleToggleArchive}
            disabled={saving}
            className="items-center rounded-lg border border-gray-300 py-3 dark:border-slate-700"
          >
            <Text className="text-base font-semibold text-gray-700 dark:text-slate-200">
              {isArchived ? t('categories.unarchive') : t('categories.archive')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleDelete}
            className="items-center rounded-lg border border-red-300 py-3 dark:border-red-800"
          >
            <Text className="text-base font-semibold text-red-600 dark:text-red-400">{t('common.delete')}</Text>
          </TouchableOpacity>
        </>
      ) : null}
    </ScrollView>
  );
}
