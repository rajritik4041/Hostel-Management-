import React, { useRef } from 'react';
import {
  TouchableOpacity,
  Text,
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
  Animated,
  View,
} from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
  leftIcon?: React.ReactNode;
  size?: 'md' | 'sm';
}

export const AppButton: React.FC<ButtonProps> = ({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
  textStyle,
  leftIcon,
  size = 'md',
}) => {
  const { colors } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scale, {
      toValue: 0.97,
      useNativeDriver: true,
      speed: 40,
      bounciness: 4,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 40,
      bounciness: 4,
    }).start();
  };

  const isOutline = variant === 'outline';
  const isDanger = variant === 'danger';
  const isGhost = variant === 'ghost';
  const isSecondary = variant === 'secondary';
  const hasShadow = !disabled && !isOutline && !isGhost;

  const bgColor = disabled
    ? colors.disabled
    : isOutline
    ? colors.surface
    : isGhost
    ? 'transparent'
    : isDanger
    ? colors.error
    : isSecondary
    ? colors.primary
    : colors.accent;

  const textColor = disabled
    ? colors.textMuted
    : isOutline || isGhost
    ? colors.accent
    : isSecondary
    ? colors.onPrimary
    : colors.onAccent;

  const flatStyle = (StyleSheet.flatten(style) || {}) as ViewStyle;
  const wrapperLayoutStyle: ViewStyle = {
    ...(flatStyle.flex !== undefined ? { flex: flatStyle.flex } : {}),
    ...(flatStyle.flexGrow !== undefined ? { flexGrow: flatStyle.flexGrow } : {}),
    ...(flatStyle.flexShrink !== undefined ? { flexShrink: flatStyle.flexShrink } : {}),
    ...(flatStyle.width !== undefined ? { width: flatStyle.width } : {}),
    ...(flatStyle.alignSelf !== undefined ? { alignSelf: flatStyle.alignSelf } : {}),
  };
  const innerStyle: Record<string, unknown> = { ...flatStyle };
  delete innerStyle.flex;
  delete innerStyle.flexGrow;
  delete innerStyle.flexShrink;
  delete innerStyle.alignSelf;

  return (
    <Animated.View style={[wrapperLayoutStyle, { transform: [{ scale }] }]}>
      <TouchableOpacity
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled || loading}
        activeOpacity={0.85}
        style={[
          styles.button,
          size === 'sm' && styles.buttonSm,
          { backgroundColor: bgColor },
          hasShadow ? [styles.buttonShadow, { shadowColor: colors.shadow }] : styles.noShadow,
          isOutline && {
            borderWidth: 1.5,
            borderColor: disabled ? colors.disabled : colors.accent,
          },
          innerStyle,
        ]}
      >
        {loading ? (
          <ActivityIndicator color={textColor} size="small" />
        ) : (
          <View style={styles.innerRow}>
            {leftIcon ? <View style={styles.iconWrap}>{leftIcon}</View> : null}
            <Text
              style={[
                styles.text,
                size === 'sm' && styles.textSm,
                { color: textColor },
                textStyle,
              ]}
              numberOfLines={1}
            >
              {title}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
};

export const Button = AppButton;

const styles = StyleSheet.create({
  button: {
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 6,
  },
  buttonShadow: {
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 2,
  },
  noShadow: {
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
  },
  buttonSm: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 10,
    marginVertical: 2,
  },
  innerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    marginRight: 8,
  },
  text: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    letterSpacing: 0.2,
  },
  textSm: {
    fontFamily: fontFamilies.regular, fontSize: 13,
  },
});
