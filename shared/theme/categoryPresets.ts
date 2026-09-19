import type { Ionicons } from '@expo/vector-icons';

export type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

// Curated icon choices for category icon-pickers -- bounded set, not free text, so every
// category renders a real icon and the picker stays visually scannable.
export const CATEGORY_ICONS: IoniconName[] = [
  'cart-outline',
  'car-outline',
  'home-outline',
  'restaurant-outline',
  'medkit-outline',
  'film-outline',
  'shirt-outline',
  'school-outline',
  'gift-outline',
  'briefcase-outline',
  'cash-outline',
  'airplane-outline',
  'fitness-outline',
  'paw-outline',
  'build-outline',
  'phone-portrait-outline',
  'game-controller-outline',
  'book-outline',
  'card-outline',
  'ellipsis-horizontal-outline',
];

export const DEFAULT_CATEGORY_ICON: IoniconName = 'pricetag-outline';

// Curated color palette for category badges -- bounded set for visual consistency, same
// spirit as the account-type badge colors in colors.ts.
export const CATEGORY_COLORS: string[] = [
  '#ef4444', // red-500
  '#f97316', // orange-500
  '#f59e0b', // amber-500
  '#84cc16', // lime-500
  '#10b981', // emerald-500
  '#06b6d4', // cyan-500
  '#3b82f6', // blue-500
  '#8b5cf6', // violet-500
  '#ec4899', // pink-500
  '#64748b', // slate-500
];

export const DEFAULT_CATEGORY_COLOR = '#64748b'; // slate-500

// Default icon/color assignments for the seeded default categories, keyed by exact RU name.
// Used both by db/seed.ts (fresh installs) and as a one-time backfill for already-seeded
// devices whose default categories predate this preset system (icon/color still NULL).
export const SEED_CATEGORY_PRESETS: Record<string, { icon: IoniconName; color: string }> = {
  // Expense
  'Продукты': { icon: 'cart-outline', color: '#10b981' },
  'Транспорт': { icon: 'car-outline', color: '#3b82f6' },
  'Жильё и коммуналка': { icon: 'home-outline', color: '#f59e0b' },
  'Рестораны и кафе': { icon: 'restaurant-outline', color: '#f97316' },
  'Здоровье': { icon: 'medkit-outline', color: '#ef4444' },
  'Развлечения': { icon: 'film-outline', color: '#8b5cf6' },
  'Одежда': { icon: 'shirt-outline', color: '#ec4899' },
  'Образование': { icon: 'school-outline', color: '#06b6d4' },
  // Income
  'Зарплата': { icon: 'cash-outline', color: '#10b981' },
  'Подработка': { icon: 'briefcase-outline', color: '#3b82f6' },
};

// "Подарки" and "Прочее" exist in both income and expense -- resolved by (name, type) below
// since the plain-name map above can't disambiguate them.
export const SEED_CATEGORY_PRESETS_BY_TYPE: Record<string, { icon: IoniconName; color: string }> = {
  'expense:Подарки': { icon: 'gift-outline', color: '#ec4899' },
  'income:Подарки': { icon: 'gift-outline', color: '#ec4899' },
  'expense:Прочее': { icon: 'ellipsis-horizontal-outline', color: '#64748b' },
  'income:Прочее': { icon: 'ellipsis-horizontal-outline', color: '#64748b' },
};

export function presetForCategory(name: string, type: 'income' | 'expense'): { icon: IoniconName; color: string } {
  return (
    SEED_CATEGORY_PRESETS_BY_TYPE[`${type}:${name}`] ??
    SEED_CATEGORY_PRESETS[name] ?? { icon: DEFAULT_CATEGORY_ICON, color: DEFAULT_CATEGORY_COLOR }
  );
}
