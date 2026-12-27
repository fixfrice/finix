import { create } from 'zustand';
import type { ForeignKeyViolation } from '../../db/pragmas';
import type { DepositViolation } from '../../db/interest';
import type { CategoryMismatch } from '../../db/queries';

type IntegrityState = {
  violations: ForeignKeyViolation[];
  depositViolations: DepositViolation[];
  categoryMismatches: CategoryMismatch[];
  setViolations: (violations: ForeignKeyViolation[]) => void;
  setDepositViolations: (depositViolations: DepositViolation[]) => void;
  setCategoryMismatches: (categoryMismatches: CategoryMismatch[]) => void;
};

// Shown in Settings: the last foreign key check (startup migration or backup restore), the
// deposits left below their limits by the last interest catch-up, and transactions whose category
// is of the other type.
export const useIntegrityStore = create<IntegrityState>((set) => ({
  violations: [],
  depositViolations: [],
  categoryMismatches: [],
  setViolations: (violations) => set({ violations }),
  setDepositViolations: (depositViolations) => set({ depositViolations }),
  setCategoryMismatches: (categoryMismatches) => set({ categoryMismatches }),
}));
