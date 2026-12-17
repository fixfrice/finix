import { create } from 'zustand';
import type { ForeignKeyViolation } from '../../db/pragmas';

type IntegrityState = {
  violations: ForeignKeyViolation[];
  setViolations: (violations: ForeignKeyViolation[]) => void;
};

// Result of the last foreign key check (startup migration or backup restore), shown in Settings.
export const useIntegrityStore = create<IntegrityState>((set) => ({
  violations: [],
  setViolations: (violations) => set({ violations }),
}));
