// Tailwind colour values used by the PWA, so the mobile UI matches the web look.
// Navy sidebar = slate-900, accent = teal-600.
export const colors = {
  white: '#ffffff',
  black: '#000000',

  slate50: '#f8fafc',
  slate100: '#f1f5f9',
  slate200: '#e2e8f0',
  slate300: '#cbd5e1',
  slate400: '#94a3b8',
  slate500: '#64748b',
  slate600: '#475569',
  slate700: '#334155',
  slate800: '#1e293b',
  slate900: '#0f172a',

  teal50: '#f0fdfa',
  teal100: '#ccfbf1',
  teal200: '#99f6e4',
  teal300: '#5eead4',
  teal400: '#2dd4bf',
  teal500: '#14b8a6',
  teal600: '#0d9488',
  teal700: '#0f766e',

  green50: '#f0fdf4',
  green100: '#dcfce7',
  green200: '#bbf7d0',
  green400: '#4ade80',
  green500: '#22c55e',
  green600: '#16a34a',
  green700: '#15803d',
  green800: '#166534',

  emerald50: '#ecfdf5',
  emerald100: '#d1fae5',
  emerald200: '#a7f3d0',
  emerald500: '#10b981',
  emerald600: '#059669',
  emerald700: '#047857',
  emerald800: '#065f46',
  emerald900: '#064e3b',

  cyan500: '#06b6d4',
  sky100: '#e0f2fe',

  red50: '#fef2f2',
  red100: '#fee2e2',
  red200: '#fecaca',
  red300: '#fca5a5',
  red400: '#f87171',
  red500: '#ef4444',
  red600: '#dc2626',
  red700: '#b91c1c',
  red800: '#991b1b',

  rose50: '#fff1f2',
  rose200: '#fecdd3',
  rose400: '#fb7185',
  rose700: '#be123c',
  rose800: '#9f1239',

  amber50: '#fffbeb',
  amber100: '#fef3c7',
  amber200: '#fde68a',
  amber500: '#f59e0b',
  amber700: '#b45309',
  amber800: '#92400e',

  yellow50: '#fefce8',
  yellow100: '#fef9c3',
  yellow200: '#fef08a',
  yellow400: '#facc15',
  yellow500: '#eab308',
  yellow600: '#ca8a04',
  yellow700: '#a16207',
  yellow800: '#854d0e',

  orange50: '#fff7ed',
  orange100: '#ffedd5',
  orange200: '#fed7aa',
  orange400: '#fb923c',
  orange500: '#f97316',
  orange700: '#c2410c',
  orange800: '#9a3412',

  indigo50: '#eef2ff',
  indigo200: '#c7d2fe',
  indigo400: '#818cf8',
  indigo500: '#6366f1',
  indigo700: '#4338ca',
  indigo800: '#3730a3',

  blue100: '#dbeafe',
  blue600: '#2563eb',

  purple50: '#faf5ff',
  purple100: '#f3e8ff',
  purple200: '#e9d5ff',
  purple500: '#a855f7',
  purple700: '#7e22ce',
  purple800: '#6b21a8',

  red900: '#7f1d1d',
  red950: '#450a0a',
  amber300: '#fcd34d',
  amber900: '#78350f',
  teal800: '#115e59',
  teal900: '#134e4a',
} as const;

// PWA Sarawak_Refactoring shapes: buttons and inputs rounded-xl (12), cards rounded-2xl (16),
// badges rounded-full.
export const radius = {
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  xxl: 24,
  full: 999,
} as const;

// Primary gradient used by buttons and active menu items (from-teal-600 to-emerald-600).
export const brandGradient = [colors.teal600, colors.emerald600] as const;
export const brandGradientPressed = [colors.teal700, colors.emerald700] as const;
// Tri-tone accent bar (.glass-accent-bar): teal-600, emerald-500, cyan-500.
export const accentGradient = [colors.teal600, colors.emerald500, colors.cyan500] as const;
