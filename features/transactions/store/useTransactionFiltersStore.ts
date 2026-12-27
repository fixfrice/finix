import { create } from 'zustand';

export type TypeFilter = 'all' | 'expense' | 'income' | 'transfer';

type TransactionFiltersState = {
  accountId: number | null;
  categoryId: number | null;
  unplannedOnly: boolean;
  type: TypeFilter;
  setAccountId: (id: number | null) => void;
  setUnplannedOnly: (value: boolean) => void;
  setType: (type: TypeFilter) => void;
  /** Only this category, with every other filter off; null shows all categories again. */
  showCategory: (id: number | null) => void;
  /** Back to every transaction of the month: all types, accounts and categories, planned and unplanned. */
  reset: () => void;
};

export const useTransactionFiltersStore = create<TransactionFiltersState>((set) => ({
  accountId: null,
  categoryId: null,
  unplannedOnly: false,
  type: 'all',
  setAccountId: (accountId) => set({ accountId }),
  setUnplannedOnly: (unplannedOnly) => set({ unplannedOnly }),
  setType: (type) => set({ type }),
  showCategory: (categoryId) => set({ accountId: null, categoryId, unplannedOnly: false, type: 'all' }),
  reset: () => set({ accountId: null, categoryId: null, unplannedOnly: false, type: 'all' }),
}));
