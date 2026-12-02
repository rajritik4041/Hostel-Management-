import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

interface StatWidgetProps {
  label: string;
  value: string | number;
  subtext?: string;
  color?: string;
  icon?: React.ReactNode;
}

export const StatWidget: React.FC<StatWidgetProps> = ({
  label,
  value,
  subtext,
  color,
  icon,
}) => {
  const { colors, isDark } = useTheme();
  const accentColor = color || colors.primary;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          shadowColor: isDark ? '#000' : '#0F172A',
        },
      ]}
    >
      <View style={styles.topRow}>
        <Text style={[styles.label, { color: colors.textSecondary }]} numberOfLines={1}>
          {label}
        </Text>
        {icon ? <View>{icon}</View> : null}
      </View>
      <Text style={[styles.value, { color: accentColor }]} numberOfLines={1}>
        {value}
      </Text>
      {subtext ? (
        <Text style={[styles.subtext, { color: colors.textMuted }]} numberOfLines={1}>
          {subtext}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    flex: 1,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginHorizontal: 4,
    marginVertical: 4,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    flex: 1,
  },
  value: {
    fontFamily: fontFamilies.bold,
    fontSize: 22,
    marginVertical: 4,
  },
  subtext: {
    fontFamily: fontFamilies.regular,
    fontSize: 11,
  },
});
