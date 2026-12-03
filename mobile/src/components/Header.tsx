import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';
import { AppIcon } from './AppIcon';

interface HeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  rightAction?: {
    label: string;
    onPress: () => void;
  };
  rightElement?: React.ReactNode;
}

export const AppHeader: React.FC<HeaderProps> = ({
  title,
  subtitle,
  onBack,
  rightAction,
  rightElement,
}) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 12),
          backgroundColor: colors.headerBackground,
          borderBottomColor: colors.border,
        },
      ]}
    >
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={styles.content}>
        {onBack ? (
          <TouchableOpacity
            onPress={onBack}
            activeOpacity={0.7}
            style={[
              styles.backButton,
              { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
            ]}
          >
            <AppIcon name="back" size={20} color={colors.textPrimary} strokeWidth={2.2} />
          </TouchableOpacity>
        ) : (
          <View style={styles.placeholder} />
        )}

        <View style={styles.titleContainer}>
          <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        {rightElement ? (
          rightElement
        ) : rightAction ? (
          <TouchableOpacity
            onPress={rightAction.onPress}
            activeOpacity={0.8}
            style={[styles.rightButton, { backgroundColor: colors.accent }]}
          >
            <Text style={[styles.rightActionText, { color: colors.onAccent }]} numberOfLines={1}>
              {rightAction.label}
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.placeholder} />
        )}
      </View>
    </View>
  );
};

export const Header = AppHeader;

const styles = StyleSheet.create({
  container: {
    paddingBottom: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 40,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleContainer: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  title: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 2,
  },
  rightButton: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  rightActionText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
  },
  placeholder: {
    width: 38,
  },
});
