import { Platform, TextStyle } from 'react-native';

export const fontFamilies = {
  regular: Platform.select({
    android: 'Poppins-Regular',
    ios: 'Poppins-Regular',
    default: 'Poppins-Regular',
  }) as string,
  light: Platform.select({
    android: 'Poppins-Light',
    ios: 'Poppins-Light',
    default: 'Poppins-Light',
  }) as string,
  medium: Platform.select({
    android: 'Poppins-Medium',
    ios: 'Poppins-Medium',
    default: 'Poppins-Medium',
  }) as string,
  semibold: Platform.select({
    android: 'Poppins-SemiBold',
    ios: 'Poppins-SemiBold',
    default: 'Poppins-SemiBold',
  }) as string,
  bold: Platform.select({
    android: 'Poppins-Bold',
    ios: 'Poppins-Bold',
    default: 'Poppins-Bold',
  }) as string,
};

export const typography: Record<string, TextStyle> = {
  hero: {
    fontFamily: fontFamilies.bold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.5,
  },
  h1: {
    fontFamily: fontFamilies.bold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.4,
  },
  h2: {
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.3,
  },
  h3: {
    fontFamily: fontFamilies.semibold,
    fontSize: 17,
    lineHeight: 23,
    letterSpacing: -0.2,
  },
  subtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  body: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  bodyMedium: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    lineHeight: 20,
  },
  bodyBold: {
    fontFamily: fontFamilies.bold,
    fontSize: 14,
    lineHeight: 20,
  },
  caption: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  captionMedium: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    lineHeight: 16,
  },
  label: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.4,
  },
  overline: {
    fontFamily: fontFamilies.bold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  button: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: 0.2,
  },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  full: 9999,
};
