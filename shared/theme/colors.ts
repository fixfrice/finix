// Raw hex tokens, mirroring the Tailwind classes used throughout the app (slate/blue/emerald/
// red scale). Needed separately from NativeWind's className system because React Navigation's
// header/tab-bar styling takes real color values (headerStyle, tabBarStyle, theme.colors), not
// classNames -- this is the one place those two styling systems have to agree on the same
// palette by hand.

export const palette = {
  dark: {
    background: '#020617', // slate-950
    surface: '#0f172a', // slate-900 -- header bar, net worth card
    card: '#1e293b', // slate-800 -- row cards
    border: '#334155', // slate-700
    textPrimary: '#f1f5f9', // slate-100
    textSecondary: '#94a3b8', // slate-400
    accent: '#3b82f6', // blue-500
    income: '#34d399', // emerald-400
    expense: '#f87171', // red-400
  },
  light: {
    background: '#f4f6fd',
    surface: '#f9fafb', // gray-50
    card: '#ffffff',
    border: '#e5e7eb', // gray-200
    textPrimary: '#111827', // gray-900
    textSecondary: '#6b7280', // gray-500
    accent: '#2563eb', // blue-600
    income: '#15803d', // green-700
    expense: '#dc2626', // red-600
  },
} as const;

// Badge colors per account type, used for the circular icon badges on account rows.
export const accountTypeBadge = {
  cash: '#10b981', // emerald-500
  card: '#3b82f6', // blue-500
  deposit: '#8b5cf6', // violet-500
} as const;
