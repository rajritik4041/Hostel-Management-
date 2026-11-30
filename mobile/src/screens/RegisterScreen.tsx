import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { Input } from '../components/Input';
import { Button } from '../components/Button';
import { colors } from '../theme/colors';

export const RegisterScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { sendOtp } = useAuth();

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSendOtp = async () => {
    if (!email || !email.includes('@')) {
      setErrorMsg('Please enter a valid official college email.');
      return;
    }

    setLoading(true);
    setErrorMsg('');

    const res = await sendOtp(email.trim().toLowerCase(), 'registration');
    setLoading(false);

    if (res.success) {
      Alert.alert(
        'Verification Code Sent',
        res.message || 'Check your official email for the 6-digit code.',
        [
          {
            text: 'Enter Code',
            onPress: () => navigation.navigate('VerifyOtp', { email: email.trim().toLowerCase(), purpose: 'registration' }),
          },
        ]
      );
    } else {
      setErrorMsg(res.message);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <Text style={styles.brandTitle}>Account Activation</Text>
        <Text style={styles.subtitle}>Enter your pre-approved college email to receive a secure OTP</Text>
      </View>

      <View style={styles.card}>
        {errorMsg ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        ) : null}

        <View style={styles.infoBox}>
          <Text style={styles.infoTitle}>Registration Notice</Text>
          <Text style={styles.infoDesc}>
            Only students and staff with pre-approved records in the college administrative roster can activate their accounts.
          </Text>
        </View>

        <Input
          label="Official College Email"
          placeholder="student.name@college.edu"
          keyboardType="email-address"
          autoCapitalize="none"
          value={email}
          onChangeText={(txt) => { setEmail(txt); setErrorMsg(''); }}
        />

        <Button
          title="Send Verification Code"
          onPress={handleSendOtp}
          loading={loading}
          style={styles.submitBtn}
        />

        <TouchableOpacity onPress={() => setEmail('student.rahul@college.edu')} style={styles.hintBtn}>
          <Text style={styles.hintText}>Use Sample Approved Email: student.rahul@college.edu</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>Already activated?</Text>
        <TouchableOpacity onPress={() => navigation.navigate('Login')}>
          <Text style={styles.loginLink}> Sign In</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: colors.navy,
    padding: 20,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  brandTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: colors.textInverse,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 6,
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 20,
    elevation: 4,
  },
  infoBox: {
    backgroundColor: colors.infoSoft,
    padding: 12,
    borderRadius: 10,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: colors.info,
  },
  infoTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.info,
    marginBottom: 2,
    textTransform: 'uppercase',
  },
  infoDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 16,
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
    fontWeight: '500',
  },
  submitBtn: {
    marginTop: 12,
  },
  hintBtn: {
    marginTop: 12,
    alignItems: 'center',
  },
  hintText: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 24,
  },
  footerText: {
    color: colors.textMuted,
    fontSize: 14,
  },
  loginLink: {
    color: colors.primaryLight,
    fontWeight: '700',
    fontSize: 14,
  },
});
