import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Alert, ActivityIndicator, TouchableOpacity,
  PermissionsAndroid, Platform, AppState, Linking
} from 'react-native';
import { useRoute, useNavigation, RouteProp, useIsFocused } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Camera, CommonResolutions, type CameraRef, useCameraDevice, useCameraPermission, usePhotoOutput } from 'react-native-vision-camera';
import Geolocation from '@react-native-community/geolocation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { mainApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

type ScannerRouteProp = RouteProp<RootStackParamList, 'AttendanceScanner'>;

type GpsState =
  | 'GPS_LOADING'
  | 'GPS_PERMISSION_DENIED'
  | 'GPS_DISABLED'
  | 'GPS_TIMEOUT'
  | 'GPS_UNAVAILABLE'
  | 'INSIDE_PERIMETER'
  | 'OUTSIDE_PERIMETER';

type FaceVerifyPhase =
  | 'Initializing Camera'
  | 'Detecting Face'
  | 'Face Detected'
  | 'Checking Liveness'
  | 'Comparing Identity'
  | 'Face Verified'
  | 'Identity Mismatch'
  | 'Liveness Check Failed'
  | 'Camera Permission Denied';

const GPS_BADGE_MAP: Record<GpsState, { label: string; variant: 'success' | 'danger' | 'warning' | 'info' }> = {
  GPS_LOADING: { label: 'Checking GPS...', variant: 'info' },
  GPS_PERMISSION_DENIED: { label: 'Permission Denied', variant: 'danger' },
  GPS_DISABLED: { label: 'GPS Disabled', variant: 'danger' },
  GPS_TIMEOUT: { label: 'GPS Timeout', variant: 'warning' },
  GPS_UNAVAILABLE: { label: 'GPS UNAVAILABLE', variant: 'danger' },
  INSIDE_PERIMETER: { label: 'INSIDE PERIMETER', variant: 'success' },
  OUTSIDE_PERIMETER: { label: 'OUTSIDE PERIMETER', variant: 'danger' },
};

const CAPTURE_SETTINGS = { flashMode: 'off' as const, enableShutterSound: false };
const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const bytesToBase64 = (bytes: Uint8Array): string => {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    parts.push(
      BASE64_ALPHABET[(triple >> 18) & 63],
      BASE64_ALPHABET[(triple >> 12) & 63],
      i + 1 < bytes.length ? BASE64_ALPHABET[(triple >> 6) & 63] : '=',
      i + 2 < bytes.length ? BASE64_ALPHABET[triple & 63] : '=',
    );
  }
  return parts.join('');
};

export const AttendanceScannerScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const route = useRoute<ScannerRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const hostelId = route.params.hostelId;

  // VisionCamera front-facing device & permissions
  const frontDevice = useCameraDevice('front');
  const { hasPermission, requestPermission, canRequestPermission } = useCameraPermission();
  const photoOutput = usePhotoOutput({
    targetResolution: CommonResolutions.HD_4_3,
    containerFormat: 'jpeg',
    qualityPrioritization: 'balanced',
    quality: 0.72,
  });
  const cameraRef = useRef<CameraRef>(null);
  const [appState, setAppState] = useState(AppState.currentState);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);

  // Session & Time Window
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
  const [locationStatus, setLocationStatus] = useState<any>(null);

  // Automatic Live Face Verification State
  const [enrollmentComplete, setEnrollmentComplete] = useState<boolean>(true);
  const [enrolledPhotoCount, setEnrolledPhotoCount] = useState<number>(6);
  const [facePhase, setFacePhase] = useState<FaceVerifyPhase>('Initializing Camera');
  const [faceGuidance, setFaceGuidance] = useState<string>('Position your face inside the circle.');
  const [faceVerified, setFaceVerified] = useState(false);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [verifiedSelfieDataUri, setVerifiedSelfieDataUri] = useState<string | null>(null);
  const [verifiedAtIso, setVerifiedAtIso] = useState<string | null>(null);
  const [matchPercent, setMatchPercent] = useState<number | null>(null);
  const [alreadyMarkedRecord, setAlreadyMarkedRecord] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);

  const verifyingFrameRef = useRef(false);
  const submittingRef = useRef(false);
  const faceVerifiedRef = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => setAppState(next));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    initCameraPermission();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchActiveSession();
    checkAlreadyMarked();
    checkBiometricEnrollment();
    fetchLiveGPS();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostelId]);

  useEffect(() => {
    if (hasPermission) {
      setPermissionDenied(false);
    } else if (!canRequestPermission) {
      setPermissionDenied(true);
      setFacePhase('Camera Permission Denied');
    }
  }, [hasPermission, canRequestPermission]);

  const checkBiometricEnrollment = async () => {
    if (!user?.id) return;
    try {
      const res = await mainApi.get(`/biometrics/status/${user.id}`);
      const count = Number(res.data?.photo_count || 0);
      setEnrolledPhotoCount(count);
      setEnrollmentComplete(Boolean(res.data?.enrolled) && count === 6);
    } catch {
      // Keep default if transient network error; backend /verify-face also enforces enrollment
    }
  };

  const initCameraPermission = async () => {
    if (hasPermission) {
      setPermissionDenied(false);
      return;
    }
    if (!canRequestPermission) {
      setPermissionDenied(true);
      setFacePhase('Camera Permission Denied');
      return;
    }
    const granted = await requestPermission();
    setPermissionDenied(!granted);
    if (!granted) {
      setFacePhase('Camera Permission Denied');
    }
  };

  const isCameraActive =
    isFocused &&
    appState === 'active' &&
    hasPermission &&
    Boolean(frontDevice) &&
    enrollmentComplete &&
    !faceVerified &&
    !alreadyMarkedRecord;

  // Controlled throttled automatic frame + liveness verification loop (every 2.8s)
  useEffect(() => {
    if (!isCameraActive || !cameraReady) return;
    setFacePhase('Detecting Face');

    const captureBase64Frame = async (): Promise<string> => {
      const photo = await photoOutput.capturePhoto(CAPTURE_SETTINGS, {});
      try {
        const encoded = await photo.getFileDataAsync();
        return `data:image/jpeg;base64,${bytesToBase64(new Uint8Array(encoded))}`;
      } finally {
        photo.dispose();
      }
    };

    const timer = setInterval(async () => {
      if (
        verifyingFrameRef.current ||
        faceVerifiedRef.current ||
        !cameraRef.current ||
        alreadyMarkedRecord
      ) {
        return;
      }
      verifyingFrameRef.current = true;
      try {
        setFacePhase('Detecting Face');
        const primaryUri = await captureBase64Frame();
        if (faceVerifiedRef.current) return;

        setFacePhase('Checking Liveness');
        await new Promise<void>((r) => setTimeout(() => r(), 350));
        const secondUri = await captureBase64Frame();
        if (faceVerifiedRef.current) return;

        const nowIso = new Date().toISOString();
        setFacePhase('Comparing Identity');
        const res = await mainApi.post('/attendance/verify-face', {
          face_image: primaryUri,
          liveness_frames: [secondUri],
          capture_source: 'live_camera',
          captured_at: nowIso,
        });

        if (res.data?.verified && res.data?.verification_token) {
          faceVerifiedRef.current = true;
          setFaceVerified(true);
          setVerificationToken(res.data.verification_token);
          setVerifiedSelfieDataUri(primaryUri);
          setVerifiedAtIso(nowIso);
          setMatchPercent(res.data?.match_percent || null);
          setFacePhase('Face Verified');
          setFaceGuidance(res.data?.message || 'Identity and liveness verified.');
        } else {
          setFacePhase('Identity Mismatch');
          setFaceGuidance(res.data?.message || 'Look straight into the front camera.');
        }
      } catch (e: any) {
        if (faceVerifiedRef.current) return;
        const detail = String(e.response?.data?.detail || '');
        if (/no human face/i.test(detail)) {
          setFacePhase('Detecting Face');
          setFaceGuidance('Position your face inside the circle and keep your face visible.');
        } else if (/liveness/i.test(detail)) {
          setFacePhase('Liveness Check Failed');
          setFaceGuidance(detail);
        } else if (/identity mismatch/i.test(detail)) {
          setFacePhase('Identity Mismatch');
          setFaceGuidance(detail);
        } else if (/faces detected/i.test(detail)) {
          setFacePhase('Identity Mismatch');
          setFaceGuidance('Only one person should be in front of the camera.');
        } else if (/dark|overexposed/i.test(detail)) {
          setFacePhase('Detecting Face');
          setFaceGuidance('Improve lighting so your face is clearly visible.');
        } else if (/blurry|resolution|closer/i.test(detail)) {
          setFacePhase('Detecting Face');
          setFaceGuidance(detail || 'Hold steady and move closer to the camera.');
        } else if (detail) {
          setFacePhase('Identity Mismatch');
          setFaceGuidance(detail);
        } else {
          setFacePhase('Detecting Face');
          setFaceGuidance('Hold still inside the circle while the camera retries.');
        }
      } finally {
        verifyingFrameRef.current = false;
      }
    }, 2800);

    return () => clearInterval(timer);
  }, [isCameraActive, cameraReady, faceVerified, alreadyMarkedRecord, photoOutput]);

  const checkAlreadyMarked = async () => {
    try {
      const res = await mainApi.get(`/attendance/status/me?hostel_id=${hostelId}`);
      if (res.data?.already_marked && res.data?.record) {
        setAlreadyMarkedRecord(res.data.record);
      } else {
        setAlreadyMarkedRecord(null);
      }
    } catch {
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
    setLocationStatus({ is_inside: false, message: 'Fetching live GPS coordinates...' });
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

      let settled = false;
      let bestAccuracy = Infinity;
      let fastErr: any = null;
      let highErr: any = null;
      let completedCount = 0;

      const handlePosition = (pos: any, isHighAcc: boolean) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const acc = typeof accuracy === 'number' ? accuracy : 999;
        // Accept first fix immediately; upgrade if high-accuracy fix is noticeably better
        if (!settled || (isHighAcc && acc < bestAccuracy - 5)) {
          settled = true;
          bestAccuracy = acc;
          setGpsLatitude(latitude);
          setGpsLongitude(longitude);
          setGpsAccuracy(acc);
          verifyLocation(latitude, longitude, acc);
        }
      };

      const handleFailure = (err: any, isHighAcc: boolean) => {
        if (err?.code === 1 && !settled) {
          settled = true;
          setLocVerifying(false);
          classifyGpsError(err);
          return;
        }
        if (isHighAcc) highErr = err;
        else fastErr = err;
        completedCount += 1;
        if (completedCount >= 2 && !settled) {
          setLocVerifying(false);
          classifyGpsError(highErr || fastErr);
        }
      };

      // 1. Fast fused/network fix (returns in ~0.5-2s using recent <10s cache)
      Geolocation.getCurrentPosition(
        (pos) => {
          completedCount += 1;
          handlePosition(pos, false);
        },
        (err) => handleFailure(err, false),
        { enableHighAccuracy: false, timeout: 6000, maximumAge: 10000 }
      );

      // 2. Parallel high-accuracy GPS fix to upgrade accuracy if needed
      Geolocation.getCurrentPosition(
        (pos) => {
          completedCount += 1;
          handlePosition(pos, true);
        },
        (err) => handleFailure(err, true),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
      );
    } catch (e: any) {
      setLocVerifying(false);
      classifyGpsError(e);
    }
  };

  const handleMarkAttendance = async () => {
    if (submittingRef.current || alreadyMarkedRecord) return;
    if (!faceVerified || !verificationToken || !verifiedSelfieDataUri || !verifiedAtIso) {
      Alert.alert('Face Verification Required', 'Please complete live face & liveness verification first.');
      return;
    }

    // Revalidate face freshness (< 180s)
    const ageMs = Date.now() - new Date(verifiedAtIso).getTime();
    if (ageMs > 170000) {
      faceVerifiedRef.current = false;
      setFaceVerified(false);
      setVerificationToken(null);
      setVerifiedSelfieDataUri(null);
      setFacePhase('Detecting Face');
      setFaceGuidance('Verification expired. Look into the camera to re-verify.');
      Alert.alert('Verification Expired', 'Please look at the camera again to re-verify your face.');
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
    if (gpsState !== 'INSIDE_PERIMETER' || gpsLatitude === null || gpsLongitude === null) {
      Alert.alert(
        'Location Not Verified',
        'You must be inside the 4-point hostel perimeter boundary with valid GPS to mark attendance.'
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await mainApi.post('/attendance/mark', {
        session_id: activeSession.id,
        hostel_id: hostelId,
        latitude: gpsLatitude,
        longitude: gpsLongitude,
        accuracy: gpsAccuracy || 15.0,
        face_image: verifiedSelfieDataUri,
        verification_token: verificationToken,
        capture_source: 'live_camera',
        captured_at: verifiedAtIso,
      });

      setAlreadyMarkedRecord({
        status: res.data.status,
        attendance_date: res.data.attendance_date,
        marked_at_ist: new Date().toLocaleTimeString(),
      });

      Alert.alert(
        'Attendance Verified & Marked! 🎉',
        `Student: ${user?.full_name || 'Enrolled Student'}\nStatus: ${res.data.status.toUpperCase()}\nDate: ${res.data.attendance_date}\nHostel: ${hostelId}`,
        [
          {
            text: 'View Roll Call History',
            onPress: () => navigation.replace('AttendanceHistory', {}),
          },
        ]
      );
    } catch (e: any) {
      const detail = e.response?.data?.detail || e.message || 'Failed to mark attendance.';
      if (e.response?.data?.code === 'ALREADY_MARKED' && e.response?.data?.existing_record) {
        setAlreadyMarkedRecord(e.response.data.existing_record);
      }
      Alert.alert('Attendance Verification Failed', detail);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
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
            <Text style={{ fontSize: 15, fontFamily: fontFamilies.bold, color: colors.success }}>
              ✓ Attendance Already Recorded
            </Text>
            <Text style={{ fontFamily: fontFamilies.regular, fontSize: 13, color: colors.textPrimary, marginTop: 4 }}>
              Your attendance for this session has already been recorded.
            </Text>
            <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 4, fontFamily: fontFamilies.semibold }}>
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
              ? 'Roll call window is currently open. Complete live face verification and GPS check.'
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

          <View style={styles.simRow}>
            <TouchableOpacity style={styles.simBtn} onPress={fetchLiveGPS} disabled={locVerifying}>
              <Text style={styles.simBtnText}>
                {locVerifying ? '⏳ Refreshing GPS...' : '📍 Refresh Live GPS'}
              </Text>
            </TouchableOpacity>
          </View>
        </Card>

        {/* 3. AUTOMATIC LIVE FRONT-CAMERA FACE VERIFICATION */}
        <Card style={styles.faceCard}>
          <View style={styles.faceHeader}>
            <Text style={[styles.faceTitle, { flex: 1, marginRight: 8 }]}>Live Face Verification</Text>
            <View style={{ flexShrink: 0 }}>
              <Badge
                label={
                  alreadyMarkedRecord
                    ? 'Recorded'
                    : faceVerified
                    ? `Verified${matchPercent ? ` (${matchPercent}%)` : ''}`
                    : hasPermission
                    ? 'Live Camera'
                    : 'Permission Needed'
                }
                variant={faceVerified || alreadyMarkedRecord ? 'success' : permissionDenied ? 'danger' : 'info'}
              />
            </View>
          </View>

          {!enrollmentComplete ? (
            <View style={styles.permBox}>
              <Text style={styles.permTitle}>Biometric Enrollment Incomplete ({enrolledPhotoCount}/6)</Text>
              <Text style={styles.permDesc}>
                You must enroll all 6 reference photographs before using live face verification.
              </Text>
              <Button
                title="Complete Identity Enrollment"
                onPress={() => navigation.navigate('FaceEnrollment')}
                style={{ marginTop: 12 }}
              />
            </View>
          ) : !hasPermission ? (
            <View style={styles.permBox}>
              <Text style={styles.permTitle}>Camera Permission Required</Text>
              <Text style={styles.permDesc}>
                Front-camera access is required for automatic live face verification.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                <Button title="Grant Permission" onPress={initCameraPermission} style={{ flex: 1 }} />
                <Button title="Open Settings" variant="outline" onPress={() => Linking.openSettings()} style={{ flex: 1 }} />
              </View>
            </View>
          ) : !frontDevice ? (
            <View style={styles.permBox}>
              <Text style={styles.permTitle}>Front Camera Unavailable</Text>
              <Text style={styles.permDesc}>
                No front-facing camera device was detected on this device.
              </Text>
            </View>
          ) : cameraError ? (
            <View style={styles.permBox}>
              <Text style={styles.permTitle}>Camera Error</Text>
              <Text style={styles.permDesc}>{cameraError}</Text>
              <Button title="Retry Camera" onPress={() => setCameraError(null)} style={{ marginTop: 10 }} />
            </View>
          ) : faceVerified ? (
            <View style={styles.verifiedSuccessBox}>
              <Text style={styles.verifiedSuccessIcon}>✅</Text>
              <Text style={styles.verifiedSuccessTitle}>Face Verified Successfully</Text>
              <Text style={styles.verifiedSuccessSub}>{faceGuidance}</Text>
            </View>
          ) : (
            <View style={styles.cameraSection}>
              <View style={styles.cameraCircleWrap}>
                <Camera
                  ref={cameraRef}
                  style={styles.cameraView}
                  device={frontDevice}
                  isActive={isCameraActive}
                  outputs={[photoOutput]}
                  onPreviewStarted={() => {
                    setCameraReady(true);
                    setFacePhase('Detecting Face');
                  }}
                  onError={(err) => setCameraError(err.message || 'Camera initialization failed.')}
                />
                <View style={styles.cameraOverlayRing} pointerEvents="none" />
              </View>

              <View style={styles.liveStatusBox}>
                {!faceVerified && isCameraActive && (
                  <ActivityIndicator size="small" color={colors.primary} style={{ marginRight: 8 }} />
                )}
                <Text style={styles.liveStatusTitle}>{facePhase}</Text>
              </View>
              <Text style={styles.guidanceText}>{faceGuidance}</Text>
            </View>
          )}
        </Card>

        {/* 4. VERIFY & MARK ATTENDANCE BUTTON — SHOWN ONLY AFTER FACE VERIFICATION */}
        {faceVerified && Boolean(verificationToken) && !alreadyMarkedRecord && (
          <View style={styles.actionContainer}>
            <Button
              title={submitting ? 'Submitting Attendance...' : '✓ Verify & Mark Attendance'}
              onPress={handleMarkAttendance}
              loading={submitting}
              disabled={submitting || gpsState !== 'INSIDE_PERIMETER' || !isWindowOpen}
              style={styles.submitBtn}
            />
            {gpsState !== 'INSIDE_PERIMETER' ? (
              <Text style={styles.errorBannerText}>
                ⚠️ Waiting for GPS confirmation inside hostel perimeter before marking attendance.
              </Text>
            ) : !isWindowOpen ? (
              <Text style={styles.errorBannerText}>
                ⚠️ Roll call window is currently closed ({sessionStartTime} – {sessionEndTime}).
              </Text>
            ) : (
              <Text style={styles.successBannerText}>
                ✓ Face verified & GPS inside hostel. Tap above to mark attendance!
              </Text>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: 32, paddingTop: 8 },
  windowCard: { backgroundColor: colors.primary, borderColor: colors.border, borderWidth: 1 },
  windowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  windowLabel: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  windowHours: { fontSize: 18, fontFamily: fontFamilies.bold, color: colors.accent, marginTop: 2 },
  windowNotice: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.onPrimary, lineHeight: 16, marginTop: 4 },
  locCard: { backgroundColor: colors.surface, marginTop: 10 },
  locHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  locTitle: { fontSize: 15, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  locFeedback: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.textSecondary, lineHeight: 18, marginBottom: 8 },
  gpsTelemetry: { backgroundColor: colors.surfaceSubtle, padding: 8, borderRadius: 8, marginBottom: 8 },
  telemetryText: { fontSize: 11, color: colors.textMuted, fontFamily: fontFamilies.medium },
  simRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  simBtn: { backgroundColor: colors.surfaceSubtle, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, borderWidth: 1, borderColor: colors.border },
  simBtnText: { fontSize: 11, color: colors.accent, fontFamily: fontFamilies.bold },
  faceCard: { backgroundColor: colors.surface, marginTop: 10, alignItems: 'stretch' },
  faceHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  faceTitle: { fontSize: 15, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  cameraSection: { alignItems: 'center', paddingVertical: 8 },
  cameraCircleWrap: { width: 220, height: 220, borderRadius: 110, overflow: 'hidden', backgroundColor: colors.navyDark, position: 'relative', borderWidth: 3, borderColor: colors.accent },
  cameraView: { width: '100%', height: '100%' },
  cameraOverlayRing: { position: 'absolute', top: 10, left: 10, right: 10, bottom: 10, borderRadius: 100, borderWidth: 2, borderColor: colors.accent, borderStyle: 'dashed' },
  liveStatusBox: { flexDirection: 'row', alignItems: 'center', marginTop: 12, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, backgroundColor: colors.surfaceSubtle },
  liveStatusTitle: { fontSize: 13, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  guidanceText: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textSecondary, textAlign: 'center', marginTop: 6, paddingHorizontal: 12, lineHeight: 17 },
  verifiedSuccessBox: { alignItems: 'center', paddingVertical: 20, backgroundColor: colors.successSoft, borderRadius: 14, borderWidth: 1, borderColor: colors.success },
  verifiedSuccessIcon: { fontFamily: fontFamilies.regular, fontSize: 36, marginBottom: 6 },
  verifiedSuccessTitle: { fontSize: 16, fontFamily: fontFamilies.bold, color: colors.success },
  verifiedSuccessSub: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textSecondary, marginTop: 4, textAlign: 'center', paddingHorizontal: 12 },
  permBox: { padding: 16, backgroundColor: colors.surfaceSubtle, borderRadius: 12, alignItems: 'center' },
  permTitle: { fontSize: 14, fontFamily: fontFamilies.bold, color: colors.error },
  permDesc: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textSecondary, textAlign: 'center', marginTop: 4 },
  actionContainer: { paddingHorizontal: 16, marginTop: 12 },
  submitBtn: { backgroundColor: colors.accent },
  errorBannerText: { fontSize: 12, color: colors.error, textAlign: 'center', marginTop: 8, fontFamily: fontFamilies.semibold },
  successBannerText: { fontSize: 12, color: colors.success, textAlign: 'center', marginTop: 8, fontFamily: fontFamilies.semibold },
});
