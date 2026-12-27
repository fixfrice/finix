import { create } from 'zustand';

type UndoState = {
  /** The transaction just written from the wizard, while it can still be taken back. */
  entry: { id: number; amount: number; subject: string } | null;
  /** Grows with every undo; screens reload on it, as undoing does not change the focus. */
  undone: number;
  show: (entry: NonNullable<UndoState['entry']>) => void;
  dismiss: () => void;
  markUndone: () => void;
};

export const useUndoStore = create<UndoState>((set) => ({
  entry: null,
  undone: 0,
  show: (entry) => set({ entry }),
  dismiss: () => set({ entry: null }),
  markUndone: () => set((s) => ({ undone: s.undone + 1 })),
}));
