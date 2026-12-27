// Raw hex tokens, mirroring the Tailwind classes used throughout the app (gray/blue/green/
// red scale). Needed separately from NativeWind's className system because React Navigation's
// header/tab-bar styling takes real color values (headerStyle, tabBarStyle, theme.colors), not
// classNames -- this is the one place those two styling systems have to agree on the same
// palette by hand.

export const palette = {
  background: '#f4f6fd',
  surface: '#f9fafb', // gray-50
  card: '#ffffff',
  border: '#e5e7eb', // gray-200
  textPrimary: '#111827', // gray-900
  textSecondary: '#6b7280', // gray-500
  accent: '#2563eb', // blue-600
  income: '#15803d', // green-700
  expense: '#dc2626', // red-600
} as const;

export const TRANSFER_COLOR = '#6366f1'; // indigo-500

// Badge colors per account type, used for the circular icon badges on account rows.
export const accountTypeBadge = {
  cash: '#10b981', // emerald-500
  card: '#3b82f6', // blue-500
  deposit: '#8b5cf6', // violet-500
} as const;

// The same hues darker, behind the white text of an account's header.
export const accountTypeHeader = {
  cash: '#047857', // emerald-700
  card: '#1d4ed8', // blue-700
  deposit: '#6d28d9', // violet-700
} as const;
