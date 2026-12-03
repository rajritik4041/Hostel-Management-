import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Image } from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { AppInput } from '../components/Input';
import { AppButton } from '../components/Button';
import { AppHeader } from '../components/Header';
import { StatusBadge } from '../components/Badge';
import { fontFamilies } from '../theme/typography';

type VerifyOtpRouteProp = RouteProp<RootStackParamList, 'VerifyOtp'>;

const DEFAULT_AVATARS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&auto=format&fit=crop&q=80',
];

const PHOTO_STEPS = [
  { id: 1, title: 'Profile Photo (Displayed on Profile)', desc: 'Official front-facing photo' },
  { id: 2, title: 'Reference 1: Front Neutral', desc: 'Eyes open, neutral expression' },
  { id: 3, title: 'Reference 2: Left Angle', desc: 'Turn head slightly to the left' },
  { id: 4, title: 'Reference 3: Right Angle', desc: 'Turn head slightly to the right' },
  { id: 5, title: 'Reference 4: Slight Smile', desc: 'Gentle smile for dynamic verification' },
  { id: 6, title: 'Reference 5: Upward Angle', desc: 'Tilt chin slightly upward' },
];

export const VerifyOtpScreen: React.FC = () => {
  const route = useRoute<VerifyOtpRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { verifyOtp, register, sendOtp } = useAuth();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const { email, purpose } = route.params;

  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [cooldown, setCooldown] = useState(60);

  const [capturedPhotos, setCapturedPhotos] = useState<string[]>(DEFAULT_AVATARS);
  const [activePhotoIdx, setActivePhotoIdx] = useState<number>(0);

  useEffect(() => {
    let timer: any;
    if (cooldown > 0) {
      timer = setInterval(() => setCooldown((prev) => prev - 1), 1000);
    }
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleResend = async () => {
    if (cooldown > 0) return;
    const res = await sendOtp(email, purpose);
    if (res.success) {
      setCooldown(60);
      Alert.alert('Code Resent', 'A fresh 6-digit code has been dispatched.');
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleCapturePhoto = (index: number) => {
    const updated = [...capturedPhotos];
    const randomSeed = Math.floor(Math.random() * 1000);
    updated[index] = `https://picsum.photos/seed/face${randomSeed}/400/400`;
    setCapturedPhotos(updated);
    Alert.alert('Photo Captured', `Photo ${index + 1} (${PHOTO_STEPS[index].title}) recorded successfully.`);
  };

  const handleVerifyAndSubmit = async () => {
    if (!otp || otp.length < 6) {
      setErrorMsg('Please enter the full 6-digit verification code.');
      return;
    }

    if (purpose === 'registration') {
      if (!password || password.length < 8) {
        setErrorMsg('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      if (capturedPhotos.length < 6 || capturedPhotos.some((p) => !p)) {
        setErrorMsg('Please ensure all 6 reference face photos are captured.');
        return;
      }
    }

    setLoading(true);
    setErrorMsg('');

    const verifyRes = await verifyOtp(email, otp);
    if (!verifyRes.success) {
      setLoading(false);
      setErrorMsg(verifyRes.message);
      return;
    }

    if (purpose === 'registration') {
      const regRes = await register({
        email,
        password,
        phone_number: phone || undefined,
        biometric_consent: consent,
        photos: capturedPhotos,
      });
      setLoading(false);

      if (regRes.success) {
        Alert.alert(
          'Account Activated!',
          'Welcome to HostelOS. Your 6 reference photos have been registered. Photo 1 is set as your profile picture and all 6 are saved for attendance.',
          [{ text: 'Continue', onPress: () => navigation.replace('Splash') }]
        );
      } else {
        setErrorMsg(regRes.message || 'Registration failed.');
      }
    } else {
      setLoading(false);
      Alert.alert('Code Verified', 'You may now reset your password.');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title="Account Verification"
        subtitle={email}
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

          <AppInput
            label="6-Digit Verification Code"
            placeholder="123456"
            keyboardType="number-pad"
            maxLength={6}
            value={otp}
            onChangeText={(txt) => {
              setOtp(txt);
              setErrorMsg('');
            }}
            style={styles.otpInput}
          />

          {purpose === 'registration' ? (
            <>
              <AppInput
                label="Create Password"
                placeholder="Minimum 8 characters"
                secureTextEntry
                showPasswordToggle
                value={password}
                onChangeText={setPassword}
              />

              <AppInput
                label="Confirm Password"
                placeholder="Re-enter password"
                secureTextEntry
                showPasswordToggle
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              />

              <AppInput
                label="Phone Number (Optional)"
                placeholder="+91 9876543210"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />

              <View
                style={[
                  styles.photoSection,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <View style={styles.photoHeader}>
                  <Text style={[styles.photoSectionTitle, { color: colors.textPrimary }]}>
                    6-Photo Face Enrollment
                  </Text>
                  <StatusBadge label="6 / 6 Ready" variant="success" dot />
                </View>
                <Text style={[styles.photoSectionDesc, { color: colors.textSecondary }]}>
                  Photo 1 will be your official profile picture. Photos 2–6 are reference angles used for attendance roll call.
                </Text>

                <View style={styles.photoGrid}>
                  {PHOTO_STEPS.map((step, idx) => {
                    const isProfile = idx === 0;
                    const photoUri = capturedPhotos[idx];
                    const active = activePhotoIdx === idx;
                    return (
                      <TouchableOpacity
                        key={step.id}
                        style={[
                          styles.photoCard,
                          {
                            borderColor: active
                              ? colors.accent
                              : isProfile
                              ? colors.success
                              : colors.border,
                          },
                        ]}
                        onPress={() => {
                          setActivePhotoIdx(idx);
                          handleCapturePhoto(idx);
                        }}
                        activeOpacity={0.8}
                      >
                        <Image source={{ uri: photoUri }} style={styles.photoThumbnail} />
                        <View style={[styles.photoOverlay, { backgroundColor: colors.overlay }]}>
                          <Text style={styles.photoNumber}>
                            {isProfile ? '★ Profile' : `#${idx + 1}`}
                          </Text>
                          <Text style={styles.photoRetake}>Tap to Snap</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View
                  style={[
                    styles.activeStepCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.activeStepTitle, { color: colors.accent }]}>
                    {PHOTO_STEPS[activePhotoIdx].title}
                  </Text>
                  <Text style={[styles.activeStepDesc, { color: colors.textSecondary }]}>
                    {PHOTO_STEPS[activePhotoIdx].desc}
                  </Text>
                </View>
              </View>

              <TouchableOpacity style={styles.consentRow} onPress={() => setConsent(!consent)}>
                <View
                  style={[
                    styles.checkbox,
                    {
                      borderColor: consent ? colors.accent : colors.borderDark,
                      backgroundColor: consent ? colors.accent : 'transparent',
                    },
                  ]}
                >
                  {consent ? <Text style={[styles.checkmark, { color: colors.onAccent }]}>✓</Text> : null}
                </View>
                <Text style={[styles.consentText, { color: colors.textSecondary }]}>
                  I consent to face verification for hostel attendance within the fixed roll call window.
                </Text>
              </TouchableOpacity>
            </>
          ) : null}

          <AppButton
            title={purpose === 'registration' ? 'Activate Account with 6 Photos' : 'Verify Code'}
            onPress={handleVerifyAndSubmit}
            loading={loading}
            style={{ marginTop: 10 }}
          />

          <View style={styles.resendContainer}>
            <Text style={[styles.resendText, { color: colors.textSecondary }]}>
              Didn't receive the code?{' '}
            </Text>
            <TouchableOpacity onPress={handleResend} disabled={cooldown > 0}>
              <Text
                style={[
                  styles.resendLink,
                  { color: cooldown > 0 ? colors.textMuted : colors.accent },
                ]}
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend Code'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 16,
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
  otpInput: {
    fontFamily: fontFamilies.bold,
    fontSize: 22,
    letterSpacing: 8,
    textAlign: 'center',
  },
  photoSection: {
    marginTop: 14,
    marginBottom: 14,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
  },
  photoHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  photoSectionTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 14,
  },
  photoSectionDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 10,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  photoCard: {
    width: '31%',
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 8,
    borderWidth: 2,
  },
  photoThumbnail: {
    width: '100%',
    height: '100%',
  },
  photoOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingVertical: 3,
    alignItems: 'center',
  },
  photoNumber: {
    fontFamily: fontFamilies.bold,
    color: '#FFFFFF',
    fontSize: 10,
  },
  photoRetake: {
    fontFamily: fontFamilies.regular,
    color: '#CBD5E1',
    fontSize: 9,
  },
  activeStepCard: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 4,
  },
  activeStepTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 12,
  },
  activeStepDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 11,
    marginTop: 2,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 8,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  checkmark: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: fontFamilies.bold,
  },
  consentText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  resendContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 14,
  },
  resendText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
  resendLink: {
    fontFamily: fontFamilies.bold,
    fontSize: 13,
  },
});
