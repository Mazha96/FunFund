// Centralized palette so screens stay consistent.
// Designed for a dark-first app with a single accent (mint), since most "fun"
// apps live on the phone in the evening.

export const colors = {
  bg: '#0B0F19',
  surface: '#141A2A',
  surfaceElevated: '#1C2438',
  border: '#283150',
  text: '#F4F6FB',
  textMuted: '#9AA3BE',
  accent: '#3DDC97',
  accentMuted: '#1F6E51',
  warning: '#F5A524',
  danger: '#F5577A',
  success: '#3DDC97',
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 18,
  pill: 999,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

export const typography = {
  display: { fontSize: 32, fontWeight: '700' as const, color: colors.text },
  title: { fontSize: 22, fontWeight: '700' as const, color: colors.text },
  body: { fontSize: 16, fontWeight: '400' as const, color: colors.text },
  caption: { fontSize: 13, fontWeight: '400' as const, color: colors.textMuted },
};
