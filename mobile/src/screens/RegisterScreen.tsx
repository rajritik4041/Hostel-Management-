import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { AppInput } from '../components/Input';
import { AppButton } from '../components/Button';
import { AppHeader } from '../components/Header';
import { AppIcon } from '../components/AppIcon';
import { fontFamilies } from '../theme/typography';

export const RegisterScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { sendOtp } = useAuth();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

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
            onPress: () =>
              navigation.navigate('VerifyOtp', {
                email: email.trim().toLowerCase(),
                purpose: 'registration',
              }),
          },
        ]
      );
    } else {
      setErrorMsg(res.message);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title="Account Activation"
        subtitle="Verify your institutional email"
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingBottom: Math.max(insets.bottom, 24) + 16 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {errorMsg ? (
            <View style={[styles.errorBanner, { backgroundColor: colors.errorSoft }]}>
              <Text style={[styles.errorText, { color: colors.error }]}>{errorMsg}</Text>
            </View>
          ) : null}

          <View style={[styles.infoBox, { backgroundColor: colors.primarySoft, borderColor: colors.primaryLight }]}>
            <View style={styles.infoTitleRow}>
              <AppIcon name="shield" size={16} color={colors.primary} />
              <Text style={[styles.infoTitle, { color: colors.primary }]}>Pre-Approved Roster</Text>
            </View>
            <Text style={[styles.infoDesc, { color: colors.textSecondary }]}>
              Only students and staff with pre-approved records in the college administrative roster can activate their HostelOS accounts.
            </Text>
          </View>

          <AppInput
            label="Official College Email"
            placeholder="student.name@college.edu"
            keyboardType="email-address"
            autoCapitalize="none"
            leftIcon={<AppIcon name="mail" size={17} color={colors.textSecondary} />}
            value={email}
            onChangeText={(txt) => {
              setEmail(txt);
              setErrorMsg('');
            }}
          />

          <AppButton
            title="Send Verification Code"
            onPress={handleSendOtp}
            loading={loading}
            style={{ marginTop: 8 }}
          />

          <TouchableOpacity
            onPress={() => setEmail('student.rahul@college.edu')}
            style={[styles.hintBtn, { backgroundColor: colors.surfaceSubtle }]}
          >
            <Text style={[styles.hintText, { color: colors.primary }]}>
              Use Sample Approved Email: student.rahul@college.edu
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.footer}>
          <Text style={[styles.footerText, { color: colors.textSecondary }]}>
            Already activated?
          </Text>
          <TouchableOpacity onPress={() => navigation.navigate('Login')}>
            <Text style={[styles.loginLink, { color: colors.primary }]}> Sign In</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 18,
    justifyContent: 'center',
  },
  card: {
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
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
  infoBox: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  infoTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  infoTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 13,
  },
  infoDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 18,
  },
  hintBtn: {
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  hintText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 20,
  },
  footerText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
  loginLink: {
    fontFamily: fontFamilies.bold,
    fontSize: 13,
  },
});
