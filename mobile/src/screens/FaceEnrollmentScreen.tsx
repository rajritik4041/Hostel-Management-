import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  PermissionsAndroid,
  Platform,
  Image,
  ActivityIndicator,
  Modal,
  TextInput,
} from 'react-native';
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
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

const ANGLES = [
  { index: 1, angle: 'frontal', label: '1. Frontal (Neutral)', desc: 'Look directly at camera with neutral expression' },
  { index: 2, angle: 'left_profile', label: '2. Left Angle', desc: 'Turn head slightly 30° to your left' },
  { index: 3, angle: 'right_profile', label: '3. Right Angle', desc: 'Turn head slightly 30° to your right' },
  { index: 4, angle: 'slight_up', label: '4. Slight Upward', desc: 'Tilt head slightly upward' },
  { index: 5, angle: 'slight_down', label: '5. Slight Downward', desc: 'Tilt head slightly downward' },
  { index: 6, angle: 'smile', label: '6. Natural Expression', desc: 'Natural relaxed smile' },
];

type AssetState = {
  secure_url: string;
  public_id: string;
  base64?: string;
  error?: string;
  uploading?: boolean;
  imageLoading?: boolean;
  imageBroken?: boolean;
  persisted?: boolean;
};

export const FaceEnrollmentScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [consentGranted, setConsentGranted] = useState(true);
  const [capturedAssets, setCapturedAssets] = useState<Record<number, AssetState>>({});
  const [enrolled, setEnrolled] = useState(false);
  const [faceLocked, setFaceLocked] = useState(false);
  const [faceChangeUnlocked, setFaceChangeUnlocked] = useState(false);
  const [latestRequest, setLatestRequest] = useState<any>(null);
  const [requestModalVisible, setRequestModalVisible] = useState(false);
  const [requestReason, setRequestReason] = useState('');
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [fetchingStatus, setFetchingStatus] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    checkEnrollmentStatus();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const checkEnrollmentStatus = async () => {
    if (!user?.id) {
      setFetchingStatus(false);
      return;
    }
    setFetchingStatus(true);
    try {
      const res = await mainApi.get(`/biometrics/status/${user.id}`);
      const serverPhotos: Array<{
        photo_index: number;
        angle: string;
        secure_url: string;
        cloudinary_public_id?: string;
      }> = res.data?.photos || [];

      const restored: Record<number, AssetState> = {};
      for (const p of serverPhotos) {
        if (p.photo_index && p.secure_url) {
          restored[p.photo_index] = {
            secure_url: p.secure_url,
            public_id: p.cloudinary_public_id || '',
            persisted: true,
            imageLoading: false,
            imageBroken: false,
          };
        }
      }
      setCapturedAssets(restored);
      const isEnrolled = Boolean(res.data?.enrolled) && serverPhotos.length === 6;
      setEnrolled(isEnrolled);
      setFaceLocked(Boolean(res.data?.face_locked));
      setFaceChangeUnlocked(Boolean(res.data?.face_change_unlocked));
      setLatestRequest(res.data?.latest_change_request || null);
    } catch (e) {
      console.warn('Error checking biometric status:', e);
    } finally {
      setFetchingStatus(false);
    }
  };

  const uploadAngleBase64 = async (idx: number, angleName: string, base64: string) => {
    const prevAsset = capturedAssets[idx];
    setCapturedAssets((prev) => ({
      ...prev,
      [idx]: {
        secure_url: prevAsset?.secure_url || '',
        public_id: prevAsset?.public_id || '',
        base64,
        uploading: true,
        error: undefined,
        persisted: prevAsset?.persisted,
      },
    }));
    try {
      const upRes = await mainApi.post('/upload/image', {
        image_base64: base64,
        folder: 'HostelOS/face-enrollment',
        angle: angleName,
        student_id: user?.student_id || user?.id,
      });

      const secureUrl = upRes.data.secure_url;
      const publicId = upRes.data.public_id || '';

      // If student is already enrolled or photo was persisted on server, immediately update & re-embed it on backend
      if (enrolled || prevAsset?.persisted) {
        const repRes = await mainApi.put(`/biometrics/reference-photo/${idx}`, {
          angle: angleName,
          cloudinary_public_id: publicId,
          secure_url: secureUrl,
        });
        setEnrolled(Boolean(repRes.data?.enrolled));
      }

      setCapturedAssets((prev) => ({
        ...prev,
        [idx]: {
          secure_url: secureUrl,
          public_id: publicId,
          uploading: false,
          imageBroken: false,
          persisted: enrolled || prevAsset?.persisted,
        },
      }));
    } catch (e: any) {
      const errMsg = e.response?.data?.detail || e.message || 'Upload failed';
      setCapturedAssets((prev) => ({
        ...prev,
        [idx]: {
          secure_url: prevAsset?.secure_url || '',
          public_id: prevAsset?.public_id || '',
          base64,
          uploading: false,
          error: errMsg,
          persisted: prevAsset?.persisted,
        },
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

  const handleDeleteSinglePhoto = (idx: number, label: string) => {
    const asset = capturedAssets[idx];
    if (!asset?.secure_url) return;
    Alert.alert('Delete Reference Photo', `Remove ${label}? You will need 6 photos for attendance verification.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            if (asset.persisted || enrolled) {
              const delRes = await mainApi.delete(`/biometrics/reference-photo/${idx}`);
              setEnrolled(Boolean(delRes.data?.enrolled));
            }
            setCapturedAssets((prev) => {
              const next = { ...prev };
              delete next[idx];
              return next;
            });
          } catch (e: any) {
            Alert.alert('Delete Failed', e.response?.data?.detail || 'Could not delete reference photo.');
          }
        },
      },
    ]);
  };

  const handleRequestChange = async () => {
    if (requestReason.trim().length < 5) {
      Alert.alert('Reason Required', 'Please enter a brief reason (at least 5 characters) for changing your face photos.');
      return;
    }
    setSubmittingRequest(true);
    try {
      const res = await mainApi.post('/biometrics/request-change', {
        reason: requestReason.trim(),
      });
      setRequestModalVisible(false);
      setRequestReason('');
      Alert.alert(
        'Request Sent',
        res.data?.message || 'Your photo change request has been sent to your Hostel Warden and Admin.'
      );
      await checkEnrollmentStatus();
    } catch (e: any) {
      const detail = e.response?.data?.detail;
      const msg =
        e.response?.status === 404 && (!detail || detail === 'Not Found')
          ? 'Photo change request service is not available on the server yet. Please redeploy the backend service.'
          : detail || 'Could not submit photo change request.';
      Alert.alert('Request Failed', msg);
    } finally {
      setSubmittingRequest(false);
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
        cloudinary_public_id:
          capturedAssets[a.index].public_id || `HostelOS/face-enrollment/ref_${user?.id}_${a.angle}`,
        secure_url: capturedAssets[a.index].secure_url,
      }));

      await mainApi.post('/biometrics/enroll-references', {
        reference_photos: photos,
      });

      setEnrolled(true);
      setFaceLocked(true);
      setFaceChangeUnlocked(false);
      setCapturedAssets((prev) => {
        const next: Record<number, AssetState> = {};
        for (const k of Object.keys(prev)) {
          const idx = Number(k);
          next[idx] = { ...prev[idx], persisted: true };
        }
        return next;
      });
      Alert.alert(
        'Enrollment Complete',
        'Six live reference photographs verified and enrolled for 1:1 ArcFace attendance verification.'
      );
    } catch (e: any) {
      Alert.alert('Enrollment Error', e.response?.data?.detail || 'Failed to submit biometric reference assets.');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteData = async () => {
    Alert.alert(
      'Delete Biometric Data',
      'Are you sure you want to delete all 6 reference photos and biometric embeddings? Manual attendance will remain active.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete All',
          style: 'destructive',
          onPress: async () => {
            try {
              await mainApi.delete('/biometrics/delete');
              setEnrolled(false);
              setCapturedAssets({});
              Alert.alert('Deleted', 'Biometric assets deleted in accordance with data privacy guidelines.');
            } catch {
              Alert.alert('Delete Failed', 'Could not delete biometric assets.');
            }
          },
        },
      ]
    );
  };

  const uploadedCount = ANGLES.filter((a) => Boolean(capturedAssets[a.index]?.secure_url)).length;

  return (
    <View style={styles.container}>
      <Header title="Identity Verification" onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) + 28 }]}>
        {/* Consent & Enrollment Status Card */}
        <Card>
          <View style={styles.consentHeader}>
            <Text style={styles.cardTitle}>Biometric Privacy & Consent</Text>
            <Badge
              label={enrolled ? `Enrolled (${uploadedCount}/6)` : `Incomplete (${uploadedCount}/6)`}
              variant={enrolled ? 'success' : uploadedCount > 0 ? 'warning' : 'neutral'}
            />
          </View>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${(uploadedCount / 6) * 100}%` }]} />
          </View>

          <Text style={styles.consentDesc}>
            Six reference photographs are used exclusively for 1-to-1 ArcFace identity verification during roll call.
            Reference embeddings are encrypted and never shared or used for cross-student matching.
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
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Six Reference Photographs</Text>
          {fetchingStatus && <ActivityIndicator size="small" color={colors.primary} />}
        </View>

        <View style={styles.anglesGrid}>
          {ANGLES.map((a) => {
            const asset = capturedAssets[a.index];
            const isDone = Boolean(asset?.secure_url) && !asset?.imageBroken;
            const isUploading = Boolean(asset?.uploading);
            const hasError = Boolean(asset?.error) || Boolean(asset?.imageBroken);
            return (
              <View key={a.index} style={[styles.angleBox, isDone && styles.angleBoxDone]}>
                <TouchableOpacity
                  style={styles.previewArea}
                  onPress={() => handleCaptureAngle(a.index, a.angle)}
                  disabled={isUploading || faceLocked}
                >
                  {isUploading ? (
                    <View style={styles.loadingPlaceholder}>
                      <ActivityIndicator size="small" color={colors.primary} />
                      <Text style={styles.uploadingText}>Uploading...</Text>
                    </View>
                  ) : isDone ? (
                    <View style={styles.imageWrap}>
                      <Image
                        source={{ uri: asset.secure_url }}
                        style={styles.previewImage}
                        resizeMode="cover"
                        onLoadStart={() =>
                          setCapturedAssets((prev) =>
                            prev[a.index] ? { ...prev, [a.index]: { ...prev[a.index], imageLoading: true } } : prev
                          )
                        }
                        onLoadEnd={() =>
                          setCapturedAssets((prev) =>
                            prev[a.index] ? { ...prev, [a.index]: { ...prev[a.index], imageLoading: false } } : prev
                          )
                        }
                        onError={() =>
                          setCapturedAssets((prev) =>
                            prev[a.index]
                              ? {
                                  ...prev,
                                  [a.index]: {
                                    ...prev[a.index],
                                    imageLoading: false,
                                    imageBroken: true,
                                    error: 'Failed to load image',
                                  },
                                }
                              : prev
                          )
                        }
                      />
                      {asset.imageLoading && (
                        <View style={styles.imgLoaderOverlay}>
                          <ActivityIndicator size="small" color={colors.primary} />
                        </View>
                      )}
                    </View>
                  ) : hasError ? (
                    <Text style={styles.angleIcon}>⚠️</Text>
                  ) : (
                    <Text style={styles.angleIcon}>📷</Text>
                  )}

                  <Text style={styles.angleLabel}>{a.label}</Text>
                  <Text style={styles.angleDesc}>
                    {isUploading
                      ? 'Uploading & verifying face...'
                      : isDone
                      ? 'Uploaded ✓'
                      : hasError
                      ? asset?.error || 'Image unavailable — Tap to upload'
                      : a.desc}
                  </Text>
                </TouchableOpacity>

                {asset?.secure_url && !isUploading && !faceLocked && (
                  <View style={styles.cardActions}>
                    <TouchableOpacity
                      style={styles.actionChip}
                      onPress={() => handleCaptureAngle(a.index, a.angle)}
                    >
                      <Text style={styles.actionChipText}>Replace</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionChip, styles.deleteChip]}
                      onPress={() => handleDeleteSinglePhoto(a.index, a.label)}
                    >
                      <Text style={[styles.actionChipText, styles.deleteChipText]}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })}
        </View>

        <View style={styles.btnArea}>
          {!enrolled ? (
            <Button
              title={uploadedCount === 6 ? 'Save & Submit 6 Reference Photos' : `Capture All 6 Photos (${uploadedCount}/6)`}
              onPress={handleSubmitEnrollment}
              loading={loading}
              disabled={uploadedCount < 6}
            />
          ) : faceChangeUnlocked ? (
            <>
              <View style={[styles.lockBanner, { backgroundColor: colors.successSoft, borderColor: colors.success }]}>
                <Text style={[styles.lockBannerTitle, { color: colors.success }]}>
                  Approval Granted — Unlocked for One-Time Update
                </Text>
                <Text style={[styles.lockBannerDesc, { color: colors.textSecondary }]}>
                  You can now delete & capture new 6 photos. Once 6 new photos are saved, your profile will lock again.
                </Text>
              </View>
              <Button
                title="Delete All & Re-upload 6 Photos"
                variant="danger"
                onPress={handleDeleteData}
              />
            </>
          ) : (
            <View style={[styles.lockBanner, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <Text style={[styles.lockBannerTitle, { color: colors.textPrimary }]}>
                Face Identity Locked
              </Text>
              <Text style={[styles.lockBannerDesc, { color: colors.textSecondary }]}>
                First-time 6-photo upload is complete. To prevent proxy attendance, photos can only be changed after Hostel Warden or Admin approval.
              </Text>

              {latestRequest?.status === 'pending' ? (
                <View style={[styles.pendingPill, { backgroundColor: colors.warningSoft }]}>
                  <Text style={[styles.pendingPillText, { color: colors.warning }]}>
                    Approval Pending (Request #{latestRequest.request_number || 1}) — "{latestRequest.reason}"
                  </Text>
                </View>
              ) : (
                <>
                  {latestRequest?.status === 'rejected' ? (
                    <Text style={[styles.rejectedNote, { color: colors.error }]}>
                      Last request rejected{latestRequest.review_note ? `: ${latestRequest.review_note}` : '.'}
                    </Text>
                  ) : null}
                  <Button
                    title="Request Photo Change Approval"
                    variant="outline"
                    onPress={() => setRequestModalVisible(true)}
                    style={{ marginTop: 10 }}
                  />
                </>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      <Modal visible={requestModalVisible} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              Request Photo Change Approval
            </Text>
            <Text style={[styles.modalDesc, { color: colors.textSecondary }]}>
              Your request will be sent to your Hostel Warden and Super Admin. Once approved, you can delete and re-upload your 6 photos.
            </Text>
            <TextInput
              style={[
                styles.reasonInput,
                {
                  color: colors.textPrimary,
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
              placeholder="Explain why you need to update your face photos..."
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={3}
              value={requestReason}
              onChangeText={setRequestReason}
            />
            <Button
              title="Send Request to Admin & Warden"
              onPress={handleRequestChange}
              loading={submittingRequest}
              style={{ marginTop: 12 }}
            />
            <Button
              title="Cancel"
              variant="outline"
              onPress={() => setRequestModalVisible(false)}
              style={{ marginTop: 8 }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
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
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surfaceSubtle,
    overflow: 'hidden',
    marginBottom: 10,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.success,
    borderRadius: 3,
  },
  consentDesc: {
    fontFamily: fontFamilies.regular, fontSize: 13,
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
    fontFamily: fontFamilies.bold,
  },
  checkboxLabel: {
    flex: 1,
    fontFamily: fontFamilies.regular, fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 16,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontFamily: fontFamilies.bold,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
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
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
  },
  angleBoxDone: {
    borderColor: colors.success,
    backgroundColor: colors.successSoft,
  },
  previewArea: {
    alignItems: 'center',
    width: '100%',
  },
  imageWrap: {
    width: 84,
    height: 84,
    borderRadius: 42,
    overflow: 'hidden',
    marginBottom: 8,
    borderWidth: 2,
    borderColor: colors.success,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  imgLoaderOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingPlaceholder: {
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  uploadingText: {
    fontSize: 10,
    color: colors.accent,
    fontFamily: fontFamilies.semibold,
    marginTop: 4,
  },
  angleIcon: {
    fontFamily: fontFamilies.regular, fontSize: 32,
    marginBottom: 8,
    marginTop: 12,
  },
  angleLabel: {
    fontSize: 12,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 4,
  },
  angleDesc: {
    fontFamily: fontFamilies.regular, fontSize: 10,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 14,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
  },
  actionChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionChipText: {
    fontSize: 10,
    fontFamily: fontFamilies.bold,
    color: colors.accent,
  },
  deleteChip: {
    borderColor: colors.error,
    backgroundColor: colors.errorSoft,
  },
  deleteChipText: {
    color: colors.error,
  },
  btnArea: {
    paddingHorizontal: 16,
    marginTop: 16,
  },
  lockBanner: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  lockBannerTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 14,
    marginBottom: 4,
  },
  lockBannerDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 18,
  },
  pendingPill: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
  },
  pendingPillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    lineHeight: 17,
  },
  rejectedNote: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    marginTop: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
  },
  modalTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
    marginBottom: 6,
  },
  modalDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  reasonInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 86,
    textAlignVertical: 'top',
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
});
