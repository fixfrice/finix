import { DefaultTheme, DarkTheme, type Theme } from '@react-navigation/native';
import { palette } from '../shared/theme/colors';

export const navLightTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: palette.light.accent,
    background: palette.light.background,
    card: palette.light.surface,
    text: palette.light.textPrimary,
    border: palette.light.border,
  },
};

export const navDarkTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: palette.dark.accent,
    background: palette.dark.background,
    card: palette.dark.surface,
    text: palette.dark.textPrimary,
    border: palette.dark.border,
  },
};
