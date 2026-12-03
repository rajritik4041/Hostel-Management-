import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TextInputProps,
  ViewStyle,
  TouchableOpacity,
} from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';
import { AppIcon } from './AppIcon';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  containerStyle?: ViewStyle;
  leftIcon?: React.ReactNode;
  showPasswordToggle?: boolean;
}

export const AppInput: React.FC<InputProps> = ({
  label,
  error,
  containerStyle,
  style,
  leftIcon,
  showPasswordToggle,
  secureTextEntry,
  onFocus,
  onBlur,
  ...rest
}) => {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(Boolean(secureTextEntry));

  const borderColor = error
    ? colors.error
    : focused
    ? colors.accent
    : colors.inputBorder;

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text>
      ) : null}
      <View
        style={[
          styles.inputWrap,
          {
            backgroundColor: error ? colors.errorSoft : colors.inputBackground,
            borderColor,
          },
        ]}
      >
        {leftIcon ? <View style={styles.leftIcon}>{leftIcon}</View> : null}
        <TextInput
          placeholderTextColor={colors.textMuted}
          secureTextEntry={showPasswordToggle ? hidden : secureTextEntry}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            { color: colors.textPrimary },
            style,
          ]}
          {...rest}
        />
        {showPasswordToggle ? (
          <TouchableOpacity
            onPress={() => setHidden((prev) => !prev)}
            style={styles.toggleBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <AppIcon
              name={hidden ? 'eye' : 'eye-off'}
              size={18}
              color={colors.textSecondary}
            />
          </TouchableOpacity>
        ) : null}
      </View>
      {error ? (
        <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
      ) : null}
    </View>
  );
};

export const Input = AppInput;

const styles = StyleSheet.create({
  container: {
    marginVertical: 7,
  },
  label: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    marginBottom: 6,
    letterSpacing: 0.3,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  leftIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    paddingVertical: 11,
  },
  toggleBtn: {
    marginLeft: 8,
    padding: 4,
  },
  errorText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    marginTop: 5,
  },
});
