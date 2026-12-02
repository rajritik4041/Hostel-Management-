import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';
import { AppIcon, IconName } from './AppIcon';

interface SettingsItemProps {
  icon: IconName;
  iconColor?: string;
  iconBg?: string;
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  rightElement?: React.ReactNode;
  showDivider?: boolean;
  danger?: boolean;
}

export const SettingsItem: React.FC<SettingsItemProps> = ({
  icon,
  iconColor,
  iconBg,
  title,
  subtitle,
  value,
  onPress,
  rightElement,
  showDivider = true,
  danger = false,
}) => {
  const { colors } = useTheme();
  const resolvedIconColor = danger ? colors.error : iconColor || colors.primary;
  const resolvedIconBg = danger ? colors.errorSoft : iconBg || colors.primarySoft;

  const content = (
    <View style={styles.row}>
      <View style={[styles.iconBox, { backgroundColor: resolvedIconBg }]}>
        <AppIcon name={icon} size={18} color={resolvedIconColor} />
      </View>
      <View style={styles.textWrap}>
        <Text
          style={[
            styles.title,
            { color: danger ? colors.error : colors.textPrimary },
          ]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={styles.rightWrap}>
        {value ? (
          <Text style={[styles.value, { color: colors.textSecondary }]} numberOfLines={1}>
            {value}
          </Text>
        ) : null}
        {rightElement ? (
          rightElement
        ) : onPress ? (
          <AppIcon name="chevron-right" size={18} color={colors.textMuted} />
        ) : null}
      </View>
    </View>
  );

  return (
    <View>
      {onPress ? (
        <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
          {content}
        </TouchableOpacity>
      ) : (
        content
      )}
      {showDivider ? (
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  textWrap: {
    flex: 1,
    paddingRight: 8,
  },
  title: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
  },
  subtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 2,
  },
  rightWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  value: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginRight: 6,
  },
  divider: {
    height: 1,
    marginLeft: 50,
  },
});
