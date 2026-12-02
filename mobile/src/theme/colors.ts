export interface ThemeColors {
  // Brand
  primary: string;
  primaryDark: string;
  primaryLight: string;
  primarySoft: string;
  accent: string;
  accentSoft: string;

  navy: string;
  navyLight: string;
  navyDark: string;

  // Surfaces & Backgrounds
  background: string;
  surface: string;
  surfaceSubtle: string;
  surfaceElevated: string;

  // Borders & Dividers
  border: string;
  borderDark: string;

  // Typography
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;

  // Status
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  error: string;
  errorSoft: string;
  info: string;
  infoSoft: string;

  // Accents
  accentGold: string;
  accentTeal: string;
  accentPurple: string;

  // Map & Polygon
  polygonFill: string;
  polygonStroke: string;
  pointActive: string;
  pointInactive: string;
}

export const lightColors: ThemeColors = {
  primary: '#3730A3', // Deep Indigo
  primaryDark: '#312E81',
  primaryLight: '#6366F1', // Electric Violet
  primarySoft: '#EEF2FF',
  accent: '#06B6D4', // Cyan
  accentSoft: '#ECFEFF',

  navy: '#0F172A',
  navyLight: '#1E293B',
  navyDark: '#020617',

  background: '#F8FAFC', // Soft Off-White
  surface: '#FFFFFF',
  surfaceSubtle: '#F1F5F9',
  surfaceElevated: '#FFFFFF',

  border: '#E2E8F0',
  borderDark: '#CBD5E1',

  textPrimary: '#0F172A', // Deep Navy
  textSecondary: '#64748B', // Slate
  textMuted: '#94A3B8',
  textInverse: '#FFFFFF',

  success: '#10B981', // Emerald
  successSoft: '#ECFDF5',
  warning: '#F59E0B', // Amber
  warningSoft: '#FFFBEB',
  error: '#F43F5E', // Rose
  errorSoft: '#FFF1F2',
  info: '#06B6D4', // Cyan
  infoSoft: '#ECFEFF',

  accentGold: '#F59E0B',
  accentTeal: '#06B6D4',
  accentPurple: '#6366F1',

  polygonFill: 'rgba(99, 102, 241, 0.22)',
  polygonStroke: '#3730A3',
  pointActive: '#F43F5E',
  pointInactive: '#3730A3',
};

export const darkColors: ThemeColors = {
  primary: '#6366F1', // Electric Violet for crisp dark-mode contrast
  primaryDark: '#4F46E5',
  primaryLight: '#818CF8',
  primarySoft: 'rgba(99, 102, 241, 0.16)',
  accent: '#22D3EE', // Bright Cyan
  accentSoft: 'rgba(6, 182, 212, 0.16)',

  navy: '#0F172A',
  navyLight: '#1E293B',
  navyDark: '#020617',

  background: '#0B1120', // Deep Midnight
  surface: '#111827', // Elevated Dark Card
  surfaceSubtle: '#1E293B',
  surfaceElevated: '#1F2937',

  border: '#1F2937',
  borderDark: '#334155',

  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  textInverse: '#FFFFFF',

  success: '#34D399',
  successSoft: 'rgba(16, 185, 129, 0.16)',
  warning: '#FBBF24',
  warningSoft: 'rgba(245, 158, 11, 0.16)',
  error: '#FB7185',
  errorSoft: 'rgba(244, 63, 94, 0.16)',
  info: '#22D3EE',
  infoSoft: 'rgba(6, 182, 212, 0.16)',

  accentGold: '#FBBF24',
  accentTeal: '#22D3EE',
  accentPurple: '#818CF8',

  polygonFill: 'rgba(99, 102, 241, 0.28)',
  polygonStroke: '#818CF8',
  pointActive: '#FB7185',
  pointInactive: '#6366F1',
};

// Default export alias for legacy static StyleSheets while migrating
export const colors = lightColors;
