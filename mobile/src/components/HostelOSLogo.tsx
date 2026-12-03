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
  const brandStart = isDark ? colors.primary : colors.accent;
  const brandEnd = isDark ? colors.primaryLight : colors.navyLight;
  const accentColor = colors.accent;
  const wingLight = colors.onAccent;
  const wingSoft = colors.primary;
  const windowPrimary = isDark ? colors.primary : colors.accent;

  const iconMark = (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Defs>
        <LinearGradient id="hosGrad" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={brandStart} />
          <Stop offset="1" stopColor={brandEnd} />
        </LinearGradient>
        <LinearGradient id="cyanGrad" x1="16" y1="12" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={accentColor} />
          <Stop offset="1" stopColor={colors.accentTeal} />
        </LinearGradient>
      </Defs>

      {/* Rounded squircle container */}
      <Rect x="2" y="2" width="60" height="60" rx="16" fill="url(#hosGrad)" />

      {/* Subtle top-right digital grid accent */}
      <Circle cx="50" cy="14" r="3.5" fill="url(#cyanGrad)" />
      <Path
        d="M44 14H46.5M50 17.5V20"
        stroke={accentColor}
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity={0.75}
      />

      {/* Geometric twin-wing hostel building */}
      <Path
        d="M15 48V24L29 17V48H15Z"
        fill={isDark ? colors.text : wingLight}
        fillOpacity={0.95}
      />
      <Path
        d="M32 48V26L49 31V48H32Z"
        fill={wingSoft}
        fillOpacity={0.92}
      />

      {/* Smart window nodes */}
      <Rect x="19" y="27" width="3.5" height="4" rx="1" fill={windowPrimary} />
      <Rect x="24" y="27" width="3.5" height="4" rx="1" fill={windowPrimary} />
      <Rect x="19" y="34" width="3.5" height="4" rx="1" fill={windowPrimary} />
      <Rect x="24" y="34" width="3.5" height="4" rx="1" fill={accentColor} />

      <Rect x="36" y="34" width="3.5" height="4" rx="1" fill={windowPrimary} />
      <Rect x="41.5" y="34" width="3.5" height="4" rx="1" fill={windowPrimary} />

      {/* Entrance & smart threshold bar */}
      <Rect x="20" y="42" width="6" height="6" rx="1.2" fill={accentColor} />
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
          <Text style={[styles.compactTitle, { color: useLight ? colors.text : colors.textPrimary }]}>
            Hostel<Text style={{ color: accentColor }}>OS</Text>
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.fullWrap, style]}>
      {iconMark}
      <Text style={[styles.fullTitle, { color: useLight ? colors.text : colors.textPrimary }]}>
        Hostel<Text style={{ color: accentColor }}>OS</Text>
      </Text>
      <Text style={[styles.fullTagline, { color: colors.textSecondary }]}>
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
