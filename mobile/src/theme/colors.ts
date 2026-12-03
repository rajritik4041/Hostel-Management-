export interface ThemeColors {
  // Brand & Core Palette
  primary: string;
  primaryDark: string;
  primaryLight: string;
  primarySoft: string;
  onPrimary: string;
  accent: string;
  accentSoft: string;
  onAccent: string;

  navy: string;
  navyLight: string;
  navyDark: string;

  // Surfaces & Backgrounds
  background: string;
  surface: string;
  card: string;
  surfaceSecondary: string;
  surfaceSubtle: string;
  surfaceElevated: string;

  // Component Surfaces
  inputBackground: string;
  inputBorder: string;
  tabBackground: string;
  headerBackground: string;
  modalBackground: string;
  disabled: string;
  overlay: string;
  shadow: string;

  // Borders & Dividers
  border: string;
  borderDark: string;

  // Typography
  text: string;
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

/**
 * LIGHT MODE – CRYSTAL BLUE
 */
export const lightColors: ThemeColors = {
  primary: '#D6E9FF',
  primaryDark: '#B8D8FF',
  primaryLight: '#EBF4FF',
  primarySoft: '#E5F1FF',
  onPrimary: '#142D4E',
  accent: '#1D4ED8',
  accentSoft: 'rgba(29, 78, 216, 0.10)',
  onAccent: '#FFFFFF',

  navy: '#142D4E',
  navyLight: '#1E3F6B',
  navyDark: '#0B1D36',

  background: '#F0F7FF',
  surface: '#FFFFFF',
  card: '#FFFFFF',
  surfaceSecondary: '#E6F1FF',
  surfaceSubtle: '#EAF3FF',
  surfaceElevated: '#FFFFFF',

  inputBackground: '#F7FBFF',
  inputBorder: '#DCE8F5',
  tabBackground: '#FFFFFF',
  headerBackground: '#FFFFFF',
  modalBackground: '#FFFFFF',
  disabled: '#DCE8F5',
  overlay: 'rgba(20, 45, 78, 0.48)',
  shadow: '#142D4E',

  border: '#DCE8F5',
  borderDark: '#C2D7EE',

  text: '#142D4E',
  textPrimary: '#142D4E',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  textInverse: '#FFFFFF',

  success: '#059669',
  successSoft: 'rgba(5, 150, 105, 0.10)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.10)',
  error: '#DC2626',
  errorSoft: 'rgba(220, 38, 38, 0.10)',
  info: '#1D4ED8',
  infoSoft: 'rgba(29, 78, 216, 0.10)',

  accentGold: '#D97706',
  accentTeal: '#0891B2',
  accentPurple: '#1D4ED8',

  polygonFill: 'rgba(29, 78, 216, 0.18)',
  polygonStroke: '#1D4ED8',
  pointActive: '#DC2626',
  pointInactive: '#1D4ED8',
};

/**
 * DARK MODE – OCEAN NIGHT
 */
export const darkColors: ThemeColors = {
  primary: '#0F2F4A',
  primaryDark: '#0A2136',
  primaryLight: '#174266',
  primarySoft: 'rgba(15, 47, 74, 0.85)',
  onPrimary: '#E0F2FE',
  accent: '#22D3EE',
  accentSoft: 'rgba(34, 211, 238, 0.14)',
  onAccent: '#07131F',

  navy: '#0F2F4A',
  navyLight: '#163D5E',
  navyDark: '#07131F',

  background: '#07131F',
  surface: '#102438',
  card: '#102438',
  surfaceSecondary: '#0C1C2C',
  surfaceSubtle: '#0D1F31',
  surfaceElevated: '#142D45',

  inputBackground: '#0B1B2B',
  inputBorder: '#1E3A50',
  tabBackground: '#102438',
  headerBackground: '#102438',
  modalBackground: '#102438',
  disabled: '#1E3A50',
  overlay: 'rgba(7, 19, 31, 0.72)',
  shadow: '#020810',

  border: '#1E3A50',
  borderDark: '#2A4D69',

  text: '#E0F2FE',
  textPrimary: '#E0F2FE',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  textInverse: '#07131F',

  success: '#34D399',
  successSoft: 'rgba(52, 211, 153, 0.14)',
  warning: '#FBBF24',
  warningSoft: 'rgba(251, 191, 36, 0.14)',
  error: '#FB7185',
  errorSoft: 'rgba(251, 113, 133, 0.14)',
  info: '#22D3EE',
  infoSoft: 'rgba(34, 211, 238, 0.14)',

  accentGold: '#FBBF24',
  accentTeal: '#22D3EE',
  accentPurple: '#38BDF8',

  polygonFill: 'rgba(34, 211, 238, 0.20)',
  polygonStroke: '#22D3EE',
  pointActive: '#FB7185',
  pointInactive: '#22D3EE',
};

// Default export alias for static StyleSheet fallback
export const colors = lightColors;
