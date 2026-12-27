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
  /** Creates a new category (of the form's current type) and returns its id; without it there is no «new» tile. */
  onCreate?: (name: string) => Promise<number>;
  /** Four big tiles across the full width. */
  large?: boolean;
};

export default function CategoryGrid({ categories, selectedId, onSelect, onCreate, large }: CategoryGridProps) {
  const { t } = useTranslation();
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const tileWidth = large ? '25%' : 72;
  const iconSize = large ? 60 : 48;

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name || !onCreate) return;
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
    <View className={`flex-row flex-wrap ${large ? 'gap-y-5' : 'gap-3'}`}>
      {categories.map((c) => {
        const active = c.id === selectedId;
        return (
          <TouchableOpacity key={c.id} onPress={() => onSelect(c.id)} className="items-center" style={{ width: tileWidth }}>
            <View
              className={`rounded-full ${active ? 'border-2 border-blue-500' : 'border-2 border-transparent'}`}
              style={{ padding: 2 }}
            >
              <IconBadge
                icon={(c.icon as IoniconName) ?? DEFAULT_CATEGORY_ICON}
                color={c.color ?? DEFAULT_CATEGORY_COLOR}
                size={iconSize}
              />
            </View>
            <Text
              numberOfLines={1}
              className={`mt-1 text-xs ${active ? 'font-semibold text-blue-600' : 'text-gray-600'}`}
            >
              {c.name}
            </Text>
          </TouchableOpacity>
        );
      })}

      {onCreate ? (
        <TouchableOpacity onPress={() => setShowCreate(true)} className="items-center" style={{ width: tileWidth }}>
          <View
            className="items-center justify-center rounded-full border-2 border-dashed border-gray-300"
            style={{ width: iconSize, height: iconSize, margin: 4 }}
          >
            <Ionicons name="add" size={22} color="#94a3b8" />
          </View>
          <Text numberOfLines={1} className="mt-1 text-xs text-gray-500">
            {t('transactions.newCategory')}
          </Text>
        </TouchableOpacity>
      ) : null}

      <Modal visible={showCreate} transparent animationType="fade" onRequestClose={() => setShowCreate(false)}>
        <Pressable className="flex-1 items-center justify-center bg-black/40 p-6" onPress={() => setShowCreate(false)}>
          <Pressable className="w-full rounded-2xl bg-white p-4">
            <Text className="mb-2 text-base font-semibold text-gray-900">
              {t('transactions.newCategory')}
            </Text>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder={t('accounts.namePlaceholder')}
              autoFocus
              className="rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900"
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
