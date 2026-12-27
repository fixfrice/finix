import type { NewTransactionInput } from '../../db/writes';

type TransactionType = NewTransactionInput['type'];
export type CategoryType = 'income' | 'expense';

/** The picked category of each type: changing the type never carries a category over, and changing it back restores it. */
export type CategoryChoice = Record<CategoryType, number | null>;

export const NO_CATEGORY: CategoryChoice = { income: null, expense: null };

/**
 * The choice an existing transaction starts from. A category of the other type is filed under its
 * own type, so such a transaction opens with none picked and cannot be saved until one is.
 */
export function initialChoice(
  tx: { type: TransactionType; categoryId: number | null },
  categoryType: CategoryType | null
): CategoryChoice {
  if (tx.type === 'transfer') return NO_CATEGORY;
  return { ...NO_CATEGORY, [categoryType ?? tx.type]: tx.categoryId };
}

export function pickCategory(choice: CategoryChoice, type: TransactionType, id: number): CategoryChoice {
  return type === 'transfer' ? choice : { ...choice, [type]: id };
}

export function categoryFor(choice: CategoryChoice, type: TransactionType): number | null {
  return type === 'transfer' ? null : choice[type];
}
