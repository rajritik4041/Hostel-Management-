import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import Svg, { Rect, Path, Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

interface HostelOSLogoProps {
  variant?: 'full' | 'mark' | 'compact';
  size?: number;
  lightText?: boolean;
  style?: ViewStyle;
}

export const HostelOSLogo: React.FC<HostelOSLogoProps> = ({
  variant = 'full',
  size = 48,
  lightText = false,
  style,
}) => {
  const { colors, isDark } = useTheme();
  const useLight = lightText || isDark;

  const iconMark = (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Defs>
        <LinearGradient id="hosGrad" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#3730A3" />
          <Stop offset="1" stopColor="#6366F1" />
        </LinearGradient>
        <LinearGradient id="cyanGrad" x1="16" y1="12" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#22D3EE" />
          <Stop offset="1" stopColor="#06B6D4" />
        </LinearGradient>
      </Defs>

      {/* Rounded squircle container */}
      <Rect x="2" y="2" width="60" height="60" rx="16" fill="url(#hosGrad)" />

      {/* Subtle top-right digital grid accent */}
      <Circle cx="50" cy="14" r="3.5" fill="url(#cyanGrad)" />
      <Path
        d="M44 14H46.5M50 17.5V20"
        stroke="#22D3EE"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity={0.75}
      />

      {/* Geometric twin-wing hostel building */}
      <Path
        d="M15 48V24L29 17V48H15Z"
        fill="#FFFFFF"
        fillOpacity={0.95}
      />
      <Path
        d="M32 48V26L49 31V48H32Z"
        fill="#C7D2FE"
        fillOpacity={0.92}
      />

      {/* Smart window nodes */}
      <Rect x="19" y="27" width="3.5" height="4" rx="1" fill="#3730A3" />
      <Rect x="24" y="27" width="3.5" height="4" rx="1" fill="#3730A3" />
      <Rect x="19" y="34" width="3.5" height="4" rx="1" fill="#3730A3" />
      <Rect x="24" y="34" width="3.5" height="4" rx="1" fill="#06B6D4" />

      <Rect x="36" y="34" width="3.5" height="4" rx="1" fill="#3730A3" />
      <Rect x="41.5" y="34" width="3.5" height="4" rx="1" fill="#3730A3" />

      {/* Entrance & smart threshold bar */}
      <Rect x="20" y="42" width="6" height="6" rx="1.2" fill="#06B6D4" />
      <Rect x="12" y="48" width="40" height="3" rx="1.5" fill="url(#cyanGrad)" />
    </Svg>
  );

  if (variant === 'mark') {
    return <View style={style}>{iconMark}</View>;
  }

  if (variant === 'compact') {
    return (
      <View style={[styles.compactRow, style]}>
        {iconMark}
        <View style={styles.compactTextWrap}>
          <Text style={[styles.compactTitle, { color: useLight ? '#FFFFFF' : colors.textPrimary }]}>
            Hostel<Text style={{ color: '#06B6D4' }}>OS</Text>
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.fullWrap, style]}>
      {iconMark}
      <Text style={[styles.fullTitle, { color: useLight ? '#FFFFFF' : colors.textPrimary }]}>
        Hostel<Text style={{ color: '#06B6D4' }}>OS</Text>
      </Text>
      <Text style={[styles.fullTagline, { color: useLight ? '#CBD5E1' : colors.textSecondary }]}>
        Your Hostel. Smarter Management.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  fullWrap: {
    alignItems: 'center',
  },
  fullTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 28,
    letterSpacing: -0.5,
    marginTop: 12,
  },
  fullTagline: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    marginTop: 4,
    letterSpacing: 0.2,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  compactTextWrap: {
    marginLeft: 10,
  },
  compactTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    letterSpacing: -0.3,
  },
});
