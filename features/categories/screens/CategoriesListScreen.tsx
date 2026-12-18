import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { SectionList, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { getCategories } from '../../../db/queries';
import IconBadge from '../../../shared/components/IconBadge';
import { DEFAULT_CATEGORY_ICON, DEFAULT_CATEGORY_COLOR, type IoniconName } from '../../../shared/theme/categoryPresets';
import type { SettingsStackScreenProps } from '../../../navigation/types';

type Category = Awaited<ReturnType<typeof getCategories>>[number];

export default function CategoriesListScreen({ navigation }: SettingsStackScreenProps<'Categories'>) {
  const { t } = useTranslation();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const rows = await getCategories(getDb(), { includeArchived: true });
    setCategories(rows);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const sections = [
    { title: t('categories.groupExpense'), data: categories.filter((c) => c.type === 'expense') },
    { title: t('categories.groupIncome'), data: categories.filter((c) => c.type === 'income') },
  ].filter((s) => s.data.length > 0);

  return (
    <View className="flex-1 bg-white dark:bg-slate-950">
      <SectionList
        sections={sections}
        keyExtractor={(item) => `category-${item.id}`}
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => navigation.navigate('CategoryForm', { id: item.id })}
            className="mb-3 flex-row items-center gap-3 rounded-2xl border border-gray-100 bg-gray-50 p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <IconBadge
              icon={(item.icon as IoniconName) ?? DEFAULT_CATEGORY_ICON}
              color={item.color ?? DEFAULT_CATEGORY_COLOR}
              size={40}
            />
            <View className="flex-1 flex-row flex-wrap items-center gap-2">
              <Text className="text-base text-gray-900 dark:text-white">{item.name}</Text>
              {item.isSystem ? (
                <View className="rounded-full bg-gray-200 px-2 py-0.5 dark:bg-slate-700">
                  <Text className="text-xs text-gray-600 dark:text-slate-300">{t('categories.defaultBadge')}</Text>
                </View>
              ) : null}
              {item.isArchived ? (
                <View className="rounded-full bg-amber-100 px-2 py-0.5 dark:bg-amber-900">
                  <Text className="text-xs text-amber-800 dark:text-amber-200">{t('categories.archived')}</Text>
                </View>
              ) : null}
            </View>
          </TouchableOpacity>
        )}
        renderSectionHeader={({ section }) => (
          <Text className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-slate-500">
            {section.title}
          </Text>
        )}
        ListEmptyComponent={
          !loading ? (
            <Text className="mt-8 text-center text-gray-400 dark:text-slate-500">{t('categories.empty')}</Text>
          ) : null
        }
        contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
      />

      <TouchableOpacity
        onPress={() => navigation.navigate('CategoryForm', undefined)}
        accessibilityLabel={t('categories.addCategory')}
        className="absolute bottom-6 right-6 h-14 w-14 items-center justify-center rounded-full bg-blue-600 shadow-lg"
      >
        <Text className="text-3xl leading-none text-white">+</Text>
      </TouchableOpacity>
    </View>
  );
}
