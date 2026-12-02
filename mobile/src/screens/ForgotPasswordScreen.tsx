import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { authApi } from '../services/api';
import { useTheme } from '../contexts/ThemeContext';
import { AppInput } from '../components/Input';
import { AppButton } from '../components/Button';
import { AppHeader } from '../components/Header';
import { AppIcon } from '../components/AppIcon';
import { fontFamilies } from '../theme/typography';

export const ForgotPasswordScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();

  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSendResetOtp = async () => {
    if (!email) {
      setErrorMsg('Please enter your registered email address.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      await authApi.post('/forgot-password', { email: email.trim().toLowerCase() });
      setStep('reset');
      Alert.alert('Reset Code Sent', 'Check your email for the recovery code.');
    } catch (e: any) {
      const msg = e.response?.data?.message || e.message || 'Failed to send recovery code.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!otp || !newPassword) {
      setErrorMsg('Please enter both OTP code and new password.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      await authApi.post('/reset-password', {
        email: email.trim().toLowerCase(),
        otp,
        new_password: newPassword,
      });
      Alert.alert('Password Reset Successful', 'Please log in with your new password.', [
        { text: 'Log In', onPress: () => navigation.navigate('Login') },
      ]);
    } catch (e: any) {
      setErrorMsg(e.response?.data?.message || 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader
        title="Password Recovery"
        subtitle="Secure account reset"
        onBack={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {errorMsg ? (
            <View style={[styles.errorBanner, { backgroundColor: colors.errorSoft }]}>
              <Text style={[styles.errorText, { color: colors.error }]}>{errorMsg}</Text>
            </View>
          ) : null}

          {step === 'email' ? (
            <>
              <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                Enter your official college email. We will send a one-time verification code to reset your password.
              </Text>
              <AppInput
                label="Official Email"
                placeholder="student.name@college.edu"
                keyboardType="email-address"
                autoCapitalize="none"
                leftIcon={<AppIcon name="mail" size={17} color={colors.textSecondary} />}
                value={email}
                onChangeText={setEmail}
              />
              <AppButton title="Send Recovery Code" onPress={handleSendResetOtp} loading={loading} />
            </>
          ) : (
            <>
              <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                Enter the recovery code sent to {email} and your new password.
              </Text>
              <AppInput
                label="Recovery Code (OTP)"
                placeholder="123456"
                keyboardType="number-pad"
                maxLength={6}
                value={otp}
                onChangeText={setOtp}
              />
              <AppInput
                label="New Password"
                placeholder="Minimum 8 characters"
                secureTextEntry
                showPasswordToggle
                leftIcon={<AppIcon name="lock" size={17} color={colors.textSecondary} />}
                value={newPassword}
                onChangeText={setNewPassword}
              />
              <AppButton title="Set New Password" onPress={handleResetPassword} loading={loading} />
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 18,
  },
  card: {
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
  },
  infoText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 12,
  },
  errorBanner: {
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
  },
  errorText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
});
