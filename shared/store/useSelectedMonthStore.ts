import { create } from 'zustand';
import { currentMonth, shiftMonth } from './monthUtils';

type SelectedMonthState = {
  month: string;
  setMonth: (month: string) => void;
  nextMonth: () => void;
  prevMonth: () => void;
};

// Shared between Budgets and the Transactions list's month scope. Not persisted -- resets to
// the current real month on each app launch.
export const useSelectedMonthStore = create<SelectedMonthState>((set, get) => ({
  month: currentMonth(),
  setMonth: (month) => set({ month }),
  nextMonth: () => set({ month: shiftMonth(get().month, 1) }),
  prevMonth: () => set({ month: shiftMonth(get().month, -1) }),
}));
