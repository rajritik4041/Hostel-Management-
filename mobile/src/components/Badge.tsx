import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

interface BadgeProps {
  label: string;
  variant?: 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'primary';
  dot?: boolean;
  style?: ViewStyle;
}

export const StatusBadge: React.FC<BadgeProps> = ({
  label,
  variant = 'info',
  dot = false,
  style,
}) => {
  const { colors } = useTheme();

  const getColors = () => {
    switch (variant) {
      case 'success':
        return { bg: colors.successSoft, text: colors.success };
      case 'warning':
        return { bg: colors.warningSoft, text: colors.warning };
      case 'danger':
        return { bg: colors.errorSoft, text: colors.error };
      case 'primary':
        return { bg: colors.primarySoft, text: colors.primary };
      case 'neutral':
        return { bg: colors.surfaceSubtle, text: colors.textSecondary };
      default:
        return { bg: colors.infoSoft, text: colors.info };
    }
  };

  const styleColors = getColors();

  return (
    <View style={[styles.badge, { backgroundColor: styleColors.bg }, style]}>
      {dot ? <View style={[styles.dot, { backgroundColor: styleColors.text }]} /> : null}
      <Text style={[styles.label, { color: styleColors.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
};

export const Badge = StatusBadge;

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  label: {
    fontFamily: fontFamilies.bold,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
});
