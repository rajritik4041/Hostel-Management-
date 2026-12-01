import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, PermissionsAndroid, Platform, Image } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { launchCamera } from 'react-native-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { colors } from '../theme/colors';

const ANGLES = [
  { index: 1, angle: 'frontal', label: '1. Frontal (Neutral)', desc: 'Look directly at camera with neutral expression' },
  { index: 2, angle: 'left_profile', label: '2. Left Angle', desc: 'Turn head slightly 30° to your left' },
  { index: 3, angle: 'right_profile', label: '3. Right Angle', desc: 'Turn head slightly 30° to your right' },
  { index: 4, angle: 'slight_up', label: '4. Slight Upward', desc: 'Tilt head slightly upward' },
  { index: 5, angle: 'slight_down', label: '5. Slight Downward', desc: 'Tilt head slightly downward' },
  { index: 6, angle: 'smile', label: '6. Natural Expression', desc: 'Natural relaxed smile' },
];

export const FaceEnrollmentScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [consentGranted, setConsentGranted] = useState(true);
  const [capturedAssets, setCapturedAssets] = useState<Record<number, { secure_url: string; public_id: string; base64?: string; error?: string; uploading?: boolean }>>({});
  const [enrolled, setEnrolled] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    checkEnrollmentStatus();
  }, []);

  const checkEnrollmentStatus = async () => {
    if (!user?.id) return;
    try {
      const res = await mainApi.get(`/biometrics/status/${user.id}`);
      if (res.data?.enrolled) {
        setEnrolled(true);
      }
    } catch (e) {
      console.warn('Error checking biometric status:', e);
    }
  };

  const uploadAngleBase64 = async (idx: number, angleName: string, base64: string) => {
    setCapturedAssets((prev) => ({
      ...prev,
      [idx]: { secure_url: '', public_id: '', base64, uploading: true, error: undefined },
    }));
    try {
      const upRes = await mainApi.post('/upload/image', {
        image_base64: base64,
        folder: 'HostelOS/face-enrollment',
        angle: angleName,
        student_id: user?.student_id || user?.id,
      });
      setCapturedAssets((prev) => ({
        ...prev,
        [idx]: { secure_url: upRes.data.secure_url, public_id: upRes.data.public_id, uploading: false },
      }));
    } catch (e: any) {
      const errMsg = e.response?.data?.detail || e.message || 'Upload failed';
      setCapturedAssets((prev) => ({
        ...prev,
        [idx]: { secure_url: '', public_id: '', base64, uploading: false, error: errMsg },
      }));
      Alert.alert('Upload Failed', errMsg);
    }
  };

  const handleCaptureAngle = async (idx: number, angleName: string) => {
    const existing = capturedAssets[idx];
    if (existing?.uploading) return;
    if (existing?.error && existing?.base64) {
      await uploadAngleBase64(idx, angleName, existing.base64);
      return;
    }
    try {
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          Alert.alert('Permission Denied', 'Camera access is required to capture your face.');
          return;
        }
      }
      const res = await launchCamera({
        mediaType: 'photo',
        cameraType: 'front',
        includeBase64: true,
        quality: 0.7,
        maxWidth: 640,
        maxHeight: 640,
      });
      if (res.didCancel) return;
      const asset = res.assets?.[0];
      if (!asset?.base64) {
        Alert.alert('Capture Error', 'Could not read captured image.');
        return;
      }
      await uploadAngleBase64(idx, angleName, asset.base64);
    } catch (e: any) {
      Alert.alert('Capture Error', e?.message || 'Could not open camera.');
    }
  };

  const handleSubmitEnrollment = async () => {
    if (!consentGranted) {
      Alert.alert('Consent Required', 'Please grant biometric consent before enrolling.');
      return;
    }
    const allCaptured = ANGLES.every((a) => Boolean(capturedAssets[a.index]?.secure_url));
    if (!allCaptured) {
      Alert.alert('Incomplete Samples', 'Please capture all 6 real camera angles.');
      return;
    }

    setLoading(true);
    try {
      const photos = ANGLES.map((a) => ({
        photo_index: a.index,
        angle: a.angle,
        cloudinary_public_id: capturedAssets[a.index].public_id || `HostelOS/face-enrollment/ref_${user?.id}_${a.angle}`,
        secure_url: capturedAssets[a.index].secure_url,
      }));

      await mainApi.post('/biometrics/enroll-references', {
        reference_photos: photos,
      });

      setEnrolled(true);
      Alert.alert(
        'Enrollment Complete',
        'Six live reference photographs uploaded and linked to your Student ID.'
      );
    } catch (e: any) {
      Alert.alert('Enrollment Error', e.response?.data?.detail || 'Failed to submit biometric reference assets.');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteData = async () => {
    Alert.alert('Delete Biometric Data', 'Are you sure you want to delete your reference assets? Manual attendance will remain active.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await mainApi.delete('/biometrics/delete');
            setEnrolled(false);
            setCapturedAssets({});
            Alert.alert('Deleted', 'Biometric assets deleted in accordance with data privacy guidelines.');
          } catch (e) {
            Alert.alert('Delete Failed');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <Header title="Identity Verification" onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) + 28 }]}>
        {/* Consent & Purpose Card */}
        <Card>
          <View style={styles.consentHeader}>
            <Text style={styles.cardTitle}>Biometric Privacy & Consent</Text>
            <Badge
              label={enrolled ? 'Enrolled' : 'Not Enrolled'}
              variant={enrolled ? 'success' : 'neutral'}
            />
          </View>
          <Text style={styles.consentDesc}>
            Six reference photographs are used solely for optional 1-to-1 identity verification during roll call.
            Reference photos are stored in private authenticated storage and never made public or used for cross-student scanning.
          </Text>

          <TouchableOpacity style={styles.checkboxRow} onPress={() => setConsentGranted(!consentGranted)}>
            <View style={[styles.checkbox, consentGranted && styles.checkboxActive]}>
              {consentGranted ? <Text style={styles.checkmark}>✓</Text> : null}
            </View>
            <Text style={styles.checkboxLabel}>
              I explicitly authorize biometric enrollment. (Warden manual attendance remains available if declined).
            </Text>
          </TouchableOpacity>
        </Card>

        {/* 6 Reference Angles Grid */}
        <Text style={styles.sectionTitle}>Six Reference Photographs</Text>

        <View style={styles.anglesGrid}>
          {ANGLES.map((a) => {
            const asset = capturedAssets[a.index];
            const isDone = Boolean(asset?.secure_url);
            const isUploading = Boolean(asset?.uploading);
            const hasError = Boolean(asset?.error);
            return (
              <TouchableOpacity
                key={a.index}
                style={[styles.angleBox, isDone && styles.angleBoxDone]}
                onPress={() => handleCaptureAngle(a.index, a.angle)}
                disabled={isUploading}
              >
                {isUploading ? (
                  <Text style={styles.angleIcon}>⏳</Text>
                ) : isDone ? (
                  <Image source={{ uri: asset.secure_url }} style={{ width: 52, height: 52, borderRadius: 26, marginBottom: 6 }} />
                ) : hasError ? (
                  <Text style={styles.angleIcon}>⚠️</Text>
                ) : (
                  <Text style={styles.angleIcon}>📷</Text>
                )}
                <Text style={styles.angleLabel}>{a.label}</Text>
                <Text style={styles.angleDesc}>
                  {isUploading ? 'Uploading...' : isDone ? 'Captured ✓ (Tap to retake)' : hasError ? 'Upload failed — Tap to retry' : a.desc}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.btnArea}>
          {!enrolled ? (
            <Button
              title="Save & Submit 6 Reference Photos"
              onPress={handleSubmitEnrollment}
              loading={loading}
            />
          ) : (
            <Button
              title="Delete Biometric Reference Assets"
              variant="danger"
              onPress={handleDeleteData}
            />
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
    paddingBottom: 32,
    paddingTop: 8,
  },
  consentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  consentDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: 12,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.surfaceSubtle,
    padding: 10,
    borderRadius: 8,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: colors.borderDark,
    marginRight: 8,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkmark: {
    color: colors.textInverse,
    fontSize: 12,
    fontWeight: '900',
  },
  checkboxLabel: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 16,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 8,
  },
  anglesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
  },
  angleBox: {
    width: '46%',
    margin: '2%',
    backgroundColor: colors.surface,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
  },
  angleBoxDone: {
    borderColor: colors.success,
    backgroundColor: colors.successSoft,
  },
  angleIcon: {
    fontSize: 28,
    marginBottom: 6,
  },
  angleLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 4,
  },
  angleDesc: {
    fontSize: 10,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 14,
  },
  btnArea: {
    paddingHorizontal: 16,
    marginTop: 16,
  },
});
