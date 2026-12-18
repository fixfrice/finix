import { create } from 'zustand';

export type TypeFilter = 'all' | 'expense' | 'income' | 'transfer';

type TransactionFiltersState = {
  accountId: number | null;
  unplannedOnly: boolean;
  type: TypeFilter;
  setAccountId: (id: number | null) => void;
  setUnplannedOnly: (value: boolean) => void;
  setType: (type: TypeFilter) => void;
  /** Back to every transaction of the month: all types, all accounts, planned and unplanned. */
  reset: () => void;
};

export const useTransactionFiltersStore = create<TransactionFiltersState>((set) => ({
  accountId: null,
  unplannedOnly: false,
  type: 'all',
  setAccountId: (accountId) => set({ accountId }),
  setUnplannedOnly: (unplannedOnly) => set({ unplannedOnly }),
  setType: (type) => set({ type }),
  reset: () => set({ accountId: null, unplannedOnly: false, type: 'all' }),
}));
