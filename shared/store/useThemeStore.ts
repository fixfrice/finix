import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'system' | 'light' | 'dark';

type ThemeState = {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
};

// The one UI store worth persisting -- theme choice should survive app restarts.
// Defaults to 'dark': dark is the app's primary designed look, not just a toggle option.
export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: 'dark',
      setTheme: (theme) => set({ theme }),
    }),
    {
      name: 'fnix-theme',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
