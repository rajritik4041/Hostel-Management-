import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Alert, ActivityIndicator, TouchableOpacity, Image, PermissionsAndroid, Platform
} from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { launchCamera } from 'react-native-image-picker';
import Geolocation from '@react-native-community/geolocation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { mainApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { colors } from '../theme/colors';

type ScannerRouteProp = RouteProp<RootStackParamList, 'AttendanceScanner'>;

type GpsState =
  | 'GPS_LOADING'
  | 'GPS_PERMISSION_DENIED'
  | 'GPS_DISABLED'
  | 'GPS_TIMEOUT'
  | 'GPS_UNAVAILABLE'
  | 'INSIDE_PERIMETER'
  | 'OUTSIDE_PERIMETER';

const GPS_BADGE_MAP: Record<GpsState, { label: string; variant: 'success' | 'danger' | 'warning' | 'info' }> = {
  GPS_LOADING: { label: 'Checking GPS...', variant: 'info' },
  GPS_PERMISSION_DENIED: { label: 'Permission Denied', variant: 'danger' },
  GPS_DISABLED: { label: 'GPS Disabled', variant: 'danger' },
  GPS_TIMEOUT: { label: 'GPS Timeout', variant: 'warning' },
  GPS_UNAVAILABLE: { label: 'GPS UNAVAILABLE', variant: 'danger' },
  INSIDE_PERIMETER: { label: 'INSIDE PERIMETER', variant: 'success' },
  OUTSIDE_PERIMETER: { label: 'OUTSIDE PERIMETER', variant: 'danger' },
};

export const AttendanceScannerScreen: React.FC = () => {
  const route = useRoute<ScannerRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const hostelId = route.params.hostelId;

  const [activeSession, setActiveSession] = useState<any>(null);
  const [isWindowOpen, setIsWindowOpen] = useState(false);
  const [sessionStartTime, setSessionStartTime] = useState('20:00');
  const [sessionEndTime, setSessionEndTime] = useState('22:30');
  
  // Live GPS Coordinates
  const [gpsLatitude, setGpsLatitude] = useState<number | null>(null);
  const [gpsLongitude, setGpsLongitude] = useState<number | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [gpsState, setGpsState] = useState<GpsState>('GPS_LOADING');
  const [locVerifying, setLocVerifying] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [locationStatus, setLocationStatus] = useState<any>(null);

  // Live Face Capture & Pre-Verification State (no stock/default placeholder allowed)
  const [capturedSelfie, setCapturedSelfie] = useState<string | null>(null);
  const [capturedAt, setCapturedAt] = useState<string | null>(null);
  const [faceVerifying, setFaceVerifying] = useState(false);
  const [faceVerified, setFaceVerified] = useState(false);
  const [faceVerifyMessage, setFaceVerifyMessage] = useState<string>('');
  const [faceAngleStatus, setFaceAngleStatus] = useState<'Ready' | 'Captured' | 'Verifying'>('Ready');
  const [alreadyMarkedRecord, setAlreadyMarkedRecord] = useState<any>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    fetchActiveSession();
    checkAlreadyMarked();
    fetchLiveGPS();
  }, [hostelId]);

  const checkAlreadyMarked = async () => {
    try {
      const res = await mainApi.get(`/attendance/status/me?hostel_id=${hostelId}`);
      if (res.data?.already_marked && res.data?.record) {
        setAlreadyMarkedRecord(res.data.record);
      } else {
        setAlreadyMarkedRecord(null);
      }
    } catch (e) {
      // ignore
    }
  };

  const fetchActiveSession = async () => {
    try {
      const res = await mainApi.get(`/attendance/sessions/active?hostel_id=${hostelId}`);
      if (res.data.has_active_session) {
        setActiveSession(res.data.session);
        setIsWindowOpen(res.data.is_window_open);
        setSessionStartTime(res.data.start_time);
        setSessionEndTime(res.data.end_time);
      } else {
        // Fallback to general session listing if active endpoint returns false
        const listRes = await mainApi.get(`/attendance/sessions?hostel_id=${hostelId}`);
        const active = listRes.data.find((s: any) => s.is_active);
        if (active) {
          setActiveSession(active);
          setIsWindowOpen(true);
          setSessionStartTime(active.start_time || '20:00');
          setSessionEndTime(active.end_time || '22:30');
        } else {
          setActiveSession(null);
          setIsWindowOpen(false);
        }
      }
    } catch (e) {
      console.warn('Error fetching active session:', e);
      // Fallback
      setIsWindowOpen(true);
    }
  };

  const verifyLocation = async (lat?: number, lon?: number, acc?: number) => {
    const useLat = lat ?? gpsLatitude;
    const useLon = lon ?? gpsLongitude;
    const useAcc = acc ?? gpsAccuracy ?? 15.0;
    if (useLat === null || useLon === null) {
      setGpsState('GPS_UNAVAILABLE');
      return;
    }
    setLocVerifying(true);
    try {
      const res = await mainApi.post('/attendance/verify-location', {
        hostel_id: hostelId,
        latitude: useLat,
        longitude: useLon,
        accuracy: useAcc,
      });
      setLocationStatus(res.data);
      if (res.data?.is_inside) {
        setGpsState('INSIDE_PERIMETER');
      } else if (res.data?.status === 'outside_boundary') {
        setGpsState('OUTSIDE_PERIMETER');
      } else {
        setGpsState('GPS_UNAVAILABLE');
      }
    } catch (e: any) {
      console.warn('Location check failed:', e);
      setGpsState('GPS_UNAVAILABLE');
      setLocationStatus({
        is_inside: false,
        message: e.response?.data?.detail || 'Could not verify geofence with server. Tap Refresh Live GPS.',
      });
    } finally {
      setLocVerifying(false);
    }
  };

  const classifyGpsError = (err: any) => {
    const code = err?.code;
    const msg = String(err?.message || '');
    if (code === 1) {
      setGpsState('GPS_PERMISSION_DENIED');
      setLocationStatus({
        is_inside: false,
        message: 'Location permission denied. Grant location access in Android settings and tap Refresh Live GPS.',
      });
    } else if (code === 3) {
      setGpsState('GPS_TIMEOUT');
      setLocationStatus({
        is_inside: false,
        message: 'GPS request timed out (25s). Step near a window/outdoors and tap Refresh Live GPS.',
      });
    } else if (/disabled|provider|location services|turned off/i.test(msg)) {
      setGpsState('GPS_DISABLED');
      setLocationStatus({
        is_inside: false,
        message: `GPS is disabled (${msg}). Turn ON Location/GPS on your device and tap Refresh Live GPS.`,
      });
    } else {
      setGpsState('GPS_UNAVAILABLE');
      setLocationStatus({
        is_inside: false,
        message: `GPS unavailable (${msg || 'Unable to obtain fix'}). Tap Refresh Live GPS to retry.`,
      });
    }
  };

  const fetchLiveGPS = async () => {
    setLocVerifying(true);
    setGpsState('GPS_LOADING');
    setLocationStatus({ is_inside: false, message: 'Fetching live GPS coordinates (up to 25s)...' });
    try {
      Geolocation.setRNConfiguration({
        skipPermissionRequests: false,
        authorizationLevel: 'whenInUse',
        locationProvider: 'auto',
      });

      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
        ]);
        const fineOk = granted[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED;
        const coarseOk = granted[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED;
        if (!fineOk && !coarseOk) {
          setLocVerifying(false);
          setGpsState('GPS_PERMISSION_DENIED');
          setLocationStatus({ is_inside: false, message: 'Location permission denied. Enable GPS permission to mark attendance.' });
          return;
        }
      }

      const onSuccess = (pos: any) => {
        const { latitude, longitude, accuracy } = pos.coords;
        setGpsLatitude(latitude);
        setGpsLongitude(longitude);
        setGpsAccuracy(accuracy);
        verifyLocation(latitude, longitude, accuracy);
      };

      Geolocation.getCurrentPosition(
        onSuccess,
        (highAccErr) => {
          if (highAccErr?.code === 1) {
            setLocVerifying(false);
            classifyGpsError(highAccErr);
            return;
          }
          // Fallback to Network / Wi-Fi / Cell provider when GPS satellite fix times out or is unavailable
          Geolocation.getCurrentPosition(
            onSuccess,
            (fallbackErr) => {
              setLocVerifying(false);
              classifyGpsError(fallbackErr || highAccErr);
            },
            { enableHighAccuracy: false, timeout: 15000, maximumAge: 30000 }
          );
        },
        { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 }
      );
    } catch (e: any) {
      setLocVerifying(false);
      classifyGpsError(e);
    }
  };

  const verifyFaceOnServer = async (imageDataUri: string, capIso: string) => {
    setFaceVerifying(true);
    setFaceVerified(false);
    setFaceVerifyMessage('Checking face against your 6 registered reference photos...');
    setFaceAngleStatus('Verifying');
    try {
      const res = await mainApi.post('/attendance/verify-face', {
        face_image: imageDataUri,
        capture_source: 'live_camera',
        captured_at: capIso,
      });
      setFaceVerified(true);
      setFaceVerifyMessage(res.data?.message || 'Face verified!');
      setFaceAngleStatus('Captured');

      // Automatic attendance submission once all conditions pass
      if (activeSession && isWindowOpen && gpsState === 'INSIDE_PERIMETER' && !alreadyMarkedRecord) {
        await submitAttendancePayload(imageDataUri, capIso);
      }
    } catch (e: any) {
      const detail = e.response?.data?.detail || 'Face verification failed. Please retake a clear single-face selfie.';
      setFaceVerified(false);
      setFaceVerifyMessage(detail);
      setFaceAngleStatus('Ready');
      Alert.alert('Face Verification Failed', detail);
    } finally {
      setFaceVerifying(false);
    }
  };

  const handleCaptureNewSelfie = async () => {
    try {
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA, {
          title: 'Camera Permission',
          message: 'HostelOS needs front camera access to capture your live attendance selfie.',
          buttonPositive: 'Allow',
          buttonNegative: 'Cancel',
        });
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          Alert.alert('Camera Permission Denied', 'Front camera access is required for live face attendance.');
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
      if (res.errorCode) {
        Alert.alert('Camera Error', res.errorMessage || res.errorCode);
        return;
      }
      const asset = res.assets?.[0];
      if (!asset?.base64) {
        Alert.alert('Capture Error', 'Could not read live selfie image. Please try again.');
        return;
      }
      const dataUri = `data:image/jpeg;base64,${asset.base64}`;
      const nowIso = new Date().toISOString();
      setCapturedSelfie(dataUri);
      setCapturedAt(nowIso);
      await verifyFaceOnServer(dataUri, nowIso);
    } catch (e: any) {
      Alert.alert('Camera Error', e?.message || 'Failed to open front camera.');
    }
  };

  const submitAttendancePayload = async (selfieOverride?: string, capAtOverride?: string) => {
    if (submittingRef.current || alreadyMarkedRecord) return;
    if (!activeSession || !isWindowOpen || !locationStatus?.is_inside || gpsLatitude === null || gpsLongitude === null) {
      return;
    }
    const useSelfie = selfieOverride || capturedSelfie;
    const useCapAt = capAtOverride || capturedAt || new Date().toISOString();
    if (!useSelfie) return;

    submittingRef.current = true;
    setSubmitting(true);
    setFaceAngleStatus('Verifying');
    try {
      const res = await mainApi.post('/attendance/mark', {
        session_id: activeSession.id,
        hostel_id: hostelId,
        latitude: gpsLatitude,
        longitude: gpsLongitude,
        accuracy: gpsAccuracy || 15.0,
        face_image: useSelfie,
        capture_source: 'live_camera',
        captured_at: useCapAt,
        face_verified: true,
      });

      setAlreadyMarkedRecord({
        status: res.data.status,
        attendance_date: res.data.attendance_date,
        marked_at_ist: new Date().toLocaleTimeString(),
      });

      Alert.alert(
        'Attendance Verified & Marked! 🎉',
        `Student: ${user?.full_name || 'Enrolled Student'}\nStatus: ${res.data.status.toUpperCase()}\nDate: ${res.data.attendance_date}\nMethod: Live Face Match + 4-Point GPS Geofence\nHostel: ${hostelId}`,
        [
          {
            text: 'View Roll Call History',
            onPress: () => navigation.replace('AttendanceHistory', {}),
          },
        ]
      );
    } catch (e: any) {
      setFaceAngleStatus('Captured');
      const detail = e.response?.data?.detail || 'Failed to mark attendance.';
      if (e.response?.data?.code === 'ALREADY_MARKED' && e.response?.data?.existing_record) {
        setAlreadyMarkedRecord(e.response.data.existing_record);
      }
      Alert.alert('Attendance Verification Failed', detail);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleMarkAttendance = async () => {
    if (alreadyMarkedRecord) {
      Alert.alert(
        'Already Recorded',
        `Your attendance for this session has already been recorded (${String(alreadyMarkedRecord.status || 'present').toUpperCase()}).`
      );
      return;
    }
    if (!capturedSelfie || !faceVerified) {
      Alert.alert(
        'Face Verification Required',
        faceVerifyMessage || 'Please snap a fresh single-face selfie and pass face verification before marking attendance.'
      );
      return;
    }
    if (!activeSession) {
      Alert.alert('No Session Active', 'Hostel administration has not scheduled an active roll call session today.');
      return;
    }
    if (!isWindowOpen) {
      Alert.alert(
        'Window Closed',
        `Attendance can ONLY be marked inside the admin-fixed window (${sessionStartTime} - ${sessionEndTime}).`
      );
      return;
    }
    if (!locationStatus?.is_inside || gpsLatitude === null || gpsLongitude === null) {
      Alert.alert(
        'Outside Hostel Boundary',
        'You must be physically present inside the 4-point hostel perimeter boundary to mark attendance.'
      );
      return;
    }
    await submitAttendancePayload();
  };

  return (
    <View style={styles.container}>
      <Header
        title="Roll Call Attendance"
        subtitle={`Hostel: ${hostelId}`}
        onBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) + 32 }]}>
        {alreadyMarkedRecord && (
          <Card style={{ backgroundColor: colors.successSoft, borderColor: colors.success, borderWidth: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: colors.success }}>
              ✓ Attendance Already Recorded
            </Text>
            <Text style={{ fontSize: 13, color: colors.textPrimary, marginTop: 4 }}>
              Your attendance for this session has already been recorded.
            </Text>
            <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 4, fontWeight: '600' }}>
              Status: {String(alreadyMarkedRecord.status || 'present').toUpperCase()} • Date: {alreadyMarkedRecord.attendance_date || 'Today'} • Time: {alreadyMarkedRecord.marked_at_ist || ''} IST
            </Text>
          </Card>
        )}

        {/* 1. ADMIN FIXED TIME WINDOW CARD */}
        <Card style={styles.windowCard}>
          <View style={styles.windowHeader}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.windowLabel}>Fixed Roll Call Window (Admin Defined)</Text>
              <Text style={styles.windowHours}>
                ⏰ {sessionStartTime} – {sessionEndTime}
              </Text>
            </View>
            <View style={{ flexShrink: 0 }}>
              <Badge
                label={isWindowOpen ? 'Window Active' : 'Window Closed'}
                variant={isWindowOpen ? 'success' : 'danger'}
              />
            </View>
          </View>
          <Text style={styles.windowNotice}>
            {isWindowOpen
              ? 'Roll call window is currently open. Submit your face scan and GPS check now.'
              : `Roll call window is currently closed. Attendance can only be recorded between ${sessionStartTime} and ${sessionEndTime}.`}
          </Text>
        </Card>

        {/* 2. LIVE GEOFENCE BOUNDARY CARD */}
        <Card style={styles.locCard}>
          <View style={styles.locHeader}>
            <Text style={[styles.locTitle, { flex: 1, marginRight: 8 }]}>Hostel Geofence Boundary</Text>
            {locVerifying ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <View style={{ flexShrink: 0 }}>
                <Badge
                  label={GPS_BADGE_MAP[gpsState].label}
                  variant={GPS_BADGE_MAP[gpsState].variant}
                />
              </View>
            )}
          </View>

          <Text style={styles.locFeedback}>
            {locationStatus?.message || 'Validating GPS against 4-point polygon perimeter...'}
          </Text>

          <View style={styles.gpsTelemetry}>
            <Text style={styles.telemetryText}>
              {gpsLatitude !== null && gpsLongitude !== null
                ? `GPS: ${gpsLatitude.toFixed(6)}, ${gpsLongitude.toFixed(6)} • Accuracy: ±${(gpsAccuracy || 0).toFixed(1)}m`
                : gpsState === 'GPS_LOADING'
                ? 'Fetching live GPS coordinates...'
                : 'GPS coordinates unavailable'}
            </Text>
          </View>

          {gpsLatitude !== null &&
            gpsLongitude !== null &&
            Math.abs(gpsLatitude - 37.422) < 0.01 &&
            Math.abs(gpsLongitude - -122.084) < 0.01 && (
              <Text style={styles.errorBannerText}>
                ⚠️ Android Emulator default mock GPS (37.42200, -122.08400) detected. Set Emulator Location to 26.45916, 82.49138 or test on a physical device.
              </Text>
            )}

          <View style={styles.simRow}>
            <TouchableOpacity style={styles.simBtn} onPress={fetchLiveGPS} disabled={locVerifying}>
              <Text style={styles.simBtnText}>
                {locVerifying ? '⏳ Refreshing GPS...' : '📍 Refresh Live GPS'}
              </Text>
            </TouchableOpacity>
          </View>
        </Card>

        {/* 3. LIVE FACE SELFIE CAPTURE CARD */}
        <Card style={styles.faceCard}>
          <View style={styles.faceHeader}>
            <Text style={[styles.faceTitle, { flex: 1, marginRight: 8 }]}>Live Face Verification</Text>
            {faceVerifying ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Badge
                label={faceVerified ? 'Face Verified ✓' : capturedSelfie ? 'Verification Failed' : 'Camera Required'}
                variant={faceVerified ? 'success' : capturedSelfie ? 'danger' : 'info'}
              />
            )}
          </View>
          <Text style={styles.faceNotice}>
            Align only your face inside the circle. Your live selfie is verified against your 6 registered reference photos BEFORE attendance can be marked.
          </Text>

          {faceVerifyMessage ? (
            <Text style={faceVerified ? styles.successBannerText : styles.errorBannerText}>
              {faceVerified ? `✓ ${faceVerifyMessage}` : `⚠️ ${faceVerifyMessage}`}
            </Text>
          ) : null}

          <View style={styles.faceFrameContainer}>
            <View style={styles.faceFrame}>
              {capturedSelfie ? (
                <Image source={{ uri: capturedSelfie }} style={styles.facePreview} />
              ) : (
                <View style={[styles.facePreview, { justifyContent: 'center', alignItems: 'center', backgroundColor: '#0F172A' }]}>
                  <Text style={{ fontSize: 36 }}>🤳</Text>
                  <Text style={{ color: '#94A3B8', fontSize: 11, marginTop: 4 }}>No live selfie yet</Text>
                </View>
              )}
              <View style={styles.faceGuideRing} />
            </View>
          </View>

          <TouchableOpacity style={styles.retakeBtn} onPress={handleCaptureNewSelfie}>
            <Text style={styles.retakeBtnText}>
              {capturedSelfie ? '📷 Retake Fresh Live Selfie' : '📷 Snap Fresh Live Selfie'}
            </Text>
          </TouchableOpacity>
        </Card>

        {/* 4. SUBMIT ATTENDANCE BUTTON */}
        <View style={styles.actionContainer}>
          <Button
            title={
              alreadyMarkedRecord
                ? 'Attendance Already Recorded ✓'
                : submitting
                ? 'Verifying Face & Geofence...'
                : 'Verify Face & Mark Attendance'
            }
            onPress={handleMarkAttendance}
            loading={submitting}
            disabled={submitting || Boolean(alreadyMarkedRecord)}
            style={styles.submitBtn}
          />

          {!isWindowOpen ? (
            <Text style={styles.errorBannerText}>
              ⚠️ Attendance disabled: Roll call window is closed. Attendance allowed only between {sessionStartTime} and {sessionEndTime}.
            </Text>
          ) : !locationStatus?.is_inside ? (
            <Text style={styles.errorBannerText}>
              ⚠️ Attendance disabled: You must be physically inside the hostel boundary perimeter.
            </Text>
          ) : (
            <Text style={styles.successBannerText}>
              ✓ Time window active & GPS confirmed inside hostel. Ready to mark roll call.
            </Text>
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
  windowCard: {
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderWidth: 1,
  },
  windowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  windowLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#94A3B8',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  windowHours: {
    fontSize: 18,
    fontWeight: '800',
    color: '#38BDF8',
    marginTop: 2,
  },
  windowNotice: {
    fontSize: 12,
    color: '#CBD5E1',
    lineHeight: 16,
    marginTop: 4,
  },
  locCard: {
    backgroundColor: colors.surface,
    marginTop: 10,
  },
  locHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  locTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  locFeedback: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: 8,
  },
  gpsTelemetry: {
    backgroundColor: colors.surfaceSubtle,
    padding: 8,
    borderRadius: 8,
    marginBottom: 8,
  },
  telemetryText: {
    fontSize: 11,
    fontFamily: 'Courier',
    color: colors.textSecondary,
  },
  simRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  simLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    marginRight: 6,
  },
  simBtn: {
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  simBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
  },
  faceCard: {
    backgroundColor: colors.surface,
    marginTop: 10,
  },
  faceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  faceTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  enrolledBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  enrolledBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
  },
  faceNotice: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 16,
    marginBottom: 14,
  },
  faceFrameContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
  },
  faceFrame: {
    width: 170,
    height: 170,
    borderRadius: 85,
    overflow: 'hidden',
    borderWidth: 4,
    borderColor: '#38BDF8',
    backgroundColor: '#0F172A',
    position: 'relative',
    elevation: 6,
  },
  facePreview: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  faceGuideRing: {
    position: 'absolute',
    top: 15,
    left: 15,
    right: 15,
    bottom: 15,
    borderRadius: 70,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.4)',
    borderStyle: 'dashed',
  },
  retakeBtn: {
    alignSelf: 'center',
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.borderDark,
    marginTop: 8,
  },
  retakeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  actionContainer: {
    paddingHorizontal: 16,
    marginTop: 16,
  },
  submitBtn: {
    marginTop: 4,
  },
  errorBannerText: {
    fontSize: 12,
    color: colors.error,
    marginTop: 10,
    textAlign: 'center',
    lineHeight: 16,
    fontWeight: '600',
  },
  successBannerText: {
    fontSize: 12,
    color: '#15803D',
    marginTop: 10,
    textAlign: 'center',
    lineHeight: 16,
    fontWeight: '600',
  },
});
