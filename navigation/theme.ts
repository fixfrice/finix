import { DefaultTheme, type Theme } from '@react-navigation/native';
import { palette } from '../shared/theme/colors';

export const navTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: palette.accent,
    background: palette.background,
    card: palette.surface,
    text: palette.textPrimary,
    border: palette.border,
  },
};
