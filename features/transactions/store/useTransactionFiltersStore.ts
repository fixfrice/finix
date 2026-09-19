import { create } from 'zustand';

type TransactionFiltersState = {
  accountId: number | null;
  unplannedOnly: boolean;
  setAccountId: (id: number | null) => void;
  setUnplannedOnly: (value: boolean) => void;
};

export const useTransactionFiltersStore = create<TransactionFiltersState>((set) => ({
  accountId: null,
  unplannedOnly: false,
  setAccountId: (accountId) => set({ accountId }),
  setUnplannedOnly: (unplannedOnly) => set({ unplannedOnly }),
}));
