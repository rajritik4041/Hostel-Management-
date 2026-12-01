import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { authApi } from '../services/api';
import { Input } from '../components/Input';
import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { colors } from '../theme/colors';

export const ForgotPasswordScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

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
    <View style={styles.container}>
      <Header title="Password Recovery" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          {errorMsg ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          {step === 'email' ? (
            <>
              <Text style={styles.infoText}>
                Enter your official college email. We will send a one-time verification code to reset your password.
              </Text>
              <Input
                label="Official Email"
                placeholder="student.name@college.edu"
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={setEmail}
              />
              <Button title="Send Recovery Code" onPress={handleSendResetOtp} loading={loading} />
            </>
          ) : (
            <>
              <Text style={styles.infoText}>
                Enter the recovery code sent to {email} and your new password.
              </Text>
              <Input
                label="Recovery Code (OTP)"
                placeholder="123456"
                keyboardType="number-pad"
                maxLength={6}
                value={otp}
                onChangeText={setOtp}
              />
              <Input
                label="New Password"
                placeholder="Minimum 8 characters"
                secureTextEntry
                value={newPassword}
                onChangeText={setNewPassword}
              />
              <Button title="Set New Password" onPress={handleResetPassword} loading={loading} />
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
    backgroundColor: colors.background,
  },
  content: {
    padding: 16,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    padding: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 2,
  },
  infoText: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
    marginBottom: 16,
  },
  errorBanner: {
    backgroundColor: colors.errorSoft,
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  errorText: {
    color: colors.error,
    fontSize: 13,
  },
});
