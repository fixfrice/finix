import { eq, and, isNull } from 'drizzle-orm';
import { getDb } from './client';
import { categories } from './schema';
import { presetForCategory } from '../shared/theme/categoryPresets';

const DEFAULT_EXPENSE_CATEGORIES = [
  'Продукты',
  'Транспорт',
  'Жильё и коммуналка',
  'Рестораны и кафе',
  'Здоровье',
  'Развлечения',
  'Одежда',
  'Образование',
  'Подарки',
  'Прочее',
];

const DEFAULT_INCOME_CATEGORIES = ['Зарплата', 'Подработка', 'Подарки', 'Прочее'];

/**
 * Idempotent: only inserts default rows if the categories table is completely empty, so it
 * never overwrites or duplicates a user's own data on subsequent app launches (or after a
 * backup restore). Also backfills icon/color on already-seeded default categories that predate
 * the icon/color preset system (so an existing dev install picks them up too, not just fresh
 * installs).
 */
export async function seedDefaultCategories(): Promise<void> {
  const db = getDb();
  const existing = await db.select({ id: categories.id }).from(categories).limit(1);

  if (existing.length === 0) {
    await db.transaction(async (tx) => {
      for (const [i, name] of DEFAULT_EXPENSE_CATEGORIES.entries()) {
        const preset = presetForCategory(name, 'expense');
        await tx
          .insert(categories)
          .values({ name, type: 'expense', isSystem: true, sortOrder: i, icon: preset.icon, color: preset.color });
      }
      for (const [i, name] of DEFAULT_INCOME_CATEGORIES.entries()) {
        const preset = presetForCategory(name, 'income');
        await tx
          .insert(categories)
          .values({ name, type: 'income', isSystem: true, sortOrder: i, icon: preset.icon, color: preset.color });
      }
    });
    return;
  }

  await backfillDefaultCategoryPresets();
}

async function backfillDefaultCategoryPresets(): Promise<void> {
  const db = getDb();
  const rows = await db
    .select()
    .from(categories)
    .where(and(eq(categories.isSystem, true), isNull(categories.icon)));
  if (rows.length === 0) return;

  await db.transaction(async (tx) => {
    for (const row of rows) {
      const preset = presetForCategory(row.name, row.type);
      await tx.update(categories).set({ icon: preset.icon, color: preset.color }).where(eq(categories.id, row.id));
    }
  });
}
