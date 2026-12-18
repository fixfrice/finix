import { create } from 'zustand';
import type { ForeignKeyViolation } from '../../db/pragmas';
import type { DepositViolation } from '../../db/interest';

type IntegrityState = {
  violations: ForeignKeyViolation[];
  depositViolations: DepositViolation[];
  setViolations: (violations: ForeignKeyViolation[]) => void;
  setDepositViolations: (depositViolations: DepositViolation[]) => void;
};

// Shown in Settings: the last foreign key check (startup migration or backup restore) and the
// deposits left below their limits by the last interest catch-up.
export const useIntegrityStore = create<IntegrityState>((set) => ({
  violations: [],
  depositViolations: [],
  setViolations: (violations) => set({ violations }),
  setDepositViolations: (depositViolations) => set({ depositViolations }),
}));
