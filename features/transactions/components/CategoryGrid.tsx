import { useState } from 'react';
import { Modal, Pressable, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import IconBadge from '../../../shared/components/IconBadge';
import { DEFAULT_CATEGORY_ICON, DEFAULT_CATEGORY_COLOR, type IoniconName } from '../../../shared/theme/categoryPresets';

type CategoryOption = { id: number; name: string; icon: string | null; color: string | null };

type CategoryGridProps = {
  categories: CategoryOption[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  /** Creates a new category (of the form's current type) and returns its id. */
  onCreate: (name: string) => Promise<number>;
};

export default function CategoryGrid({ categories, selectedId, onSelect, onCreate }: CategoryGridProps) {
  const { t } = useTranslation();
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    try {
      const id = await onCreate(name);
      onSelect(id);
      setShowCreate(false);
      setNewName('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <View className="flex-row flex-wrap gap-3">
      {categories.map((c) => {
        const active = c.id === selectedId;
        return (
          <TouchableOpacity key={c.id} onPress={() => onSelect(c.id)} className="items-center" style={{ width: 72 }}>
            <View
              className={`rounded-full ${active ? 'border-2 border-blue-500' : 'border-2 border-transparent'}`}
              style={{ padding: 2 }}
            >
              <IconBadge
                icon={(c.icon as IoniconName) ?? DEFAULT_CATEGORY_ICON}
                color={c.color ?? DEFAULT_CATEGORY_COLOR}
                size={48}
              />
            </View>
            <Text
              numberOfLines={1}
              className={`mt-1 text-xs ${active ? 'font-semibold text-blue-600 dark:text-blue-400' : 'text-gray-600 dark:text-slate-400'}`}
            >
              {c.name}
            </Text>
          </TouchableOpacity>
        );
      })}

      <TouchableOpacity onPress={() => setShowCreate(true)} className="items-center" style={{ width: 72 }}>
        <View className="h-12 w-12 items-center justify-center rounded-full border-2 border-dashed border-gray-300 dark:border-slate-700">
          <Ionicons name="add" size={22} color="#94a3b8" />
        </View>
        <Text numberOfLines={1} className="mt-1 text-xs text-gray-500 dark:text-slate-400">
          {t('transactions.newCategory')}
        </Text>
      </TouchableOpacity>

      <Modal visible={showCreate} transparent animationType="fade" onRequestClose={() => setShowCreate(false)}>
        <Pressable className="flex-1 items-center justify-center bg-black/40 p-6" onPress={() => setShowCreate(false)}>
          <Pressable className="w-full rounded-2xl bg-white p-4 dark:bg-slate-900">
            <Text className="mb-2 text-base font-semibold text-gray-900 dark:text-white">
              {t('transactions.newCategory')}
            </Text>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder={t('accounts.namePlaceholder')}
              autoFocus
              className="rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900 dark:border-slate-700 dark:text-white"
            />
            <TouchableOpacity
              onPress={handleCreate}
              disabled={creating || !newName.trim()}
              className={`mt-3 items-center rounded-lg py-3 ${creating || !newName.trim() ? 'bg-blue-300' : 'bg-blue-600'}`}
            >
              <Text className="text-base font-semibold text-white">{t('common.save')}</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
