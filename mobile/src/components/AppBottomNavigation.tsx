import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';
import { AppIcon, IconName } from './AppIcon';

export interface BottomNavItem {
  key: string;
  label: string;
  icon: IconName;
  active?: boolean;
  onPress: () => void;
}

interface AppBottomNavigationProps {
  items: BottomNavItem[];
}

export const AppBottomNavigation: React.FC<AppBottomNavigationProps> = ({ items }) => {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.tabBackground,
          borderTopColor: colors.border,
          paddingBottom: Math.max(insets.bottom, 8),
          shadowColor: colors.shadow,
        },
      ]}
    >
      {items.map((item) => {
        const tint = item.active ? colors.accent : colors.textSecondary;
        return (
          <TouchableOpacity
            key={item.key}
            style={styles.tab}
            onPress={item.onPress}
            activeOpacity={0.75}
          >
            <View
              style={[
                styles.iconPill,
                item.active && { backgroundColor: colors.accentSoft },
              ]}
            >
              <AppIcon name={item.icon} size={20} color={tint} />
            </View>
            <Text
              style={[
                styles.label,
                {
                  color: tint,
                  fontFamily: item.active ? fontFamilies.bold : fontFamilies.regular,
                },
              ]}
              numberOfLines={1}
            >
              {item.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 8,
    paddingHorizontal: 8,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 10,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPill: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 999,
  },
  label: {
    fontFamily: fontFamilies.regular, fontSize: 11,
    marginTop: 2,
  },
});
