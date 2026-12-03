import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Modal,
  ScrollView,
  Alert,
  RefreshControl,
  Image,
  PermissionsAndroid,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { mainApi, authApi } from '../services/api';
import { useTheme } from '../contexts/ThemeContext';
import { AppHeader } from '../components/Header';
import { AppCard } from '../components/Card';
import { StatusBadge } from '../components/Badge';
import { AppButton } from '../components/Button';
import { AppInput } from '../components/Input';
import { EmptyState } from '../components/EmptyState';
import { LoadingState } from '../components/LoadingState';
import { AppIcon } from '../components/AppIcon';
import { fontFamilies } from '../theme/typography';
import {
  MCAET_COURSES,
  MCAET_DEPARTMENTS_BY_COURSE,
  MCAET_YEARS_BY_COURSE,
  ACADEMIC_YEAR_FILTERS,
} from '../config/academics';

const FACE_ANGLE_SLOTS = [
  { type: 'front', label: '1. Front Face ★' },
  { type: 'left', label: '2. Left Side' },
  { type: 'right', label: '3. Right Side' },
  { type: 'up', label: '4. Slightly Up' },
  { type: 'down', label: '5. Slightly Down' },
  { type: 'natural', label: '6. Natural / Light' },
];

type PhotoSlot = {
  type: string;
  label: string;
  secureUrl: string;
  publicId: string;
  base64?: string;
  error?: string;
  uploading: boolean;
};

const createEmptySlots = (): PhotoSlot[] =>
  FACE_ANGLE_SLOTS.map((s) => ({
    type: s.type,
    label: s.label,
    secureUrl: '',
    publicId: '',
    base64: undefined,
    error: undefined,
    uploading: false,
  }));

export const StudentManagementScreen: React.FC = () => {
  const route = useRoute<RouteProp<RootStackParamList, 'StudentManagement'>>();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const initialHostel = route.params?.hostelId;

  const [students, setStudents] = useState<any[]>([]);
  const [hostels, setHostels] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterHostel, setFilterHostel] = useState<string>(initialHostel || '');
  const [filterCourse, setFilterCourse] = useState<string>('');
  const [filterYear, setFilterYear] = useState<string>('');

  // Create Student Modal
  const [createVisible, setCreateVisible] = useState(false);
  const [fullName, setFullName] = useState('');
  const [regNo, setRegNo] = useState('');
  const [email, setEmail] = useState('');
  const [emailOtp, setEmailOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [course, setCourse] = useState('B.Tech');
  const [department, setDepartment] = useState('Agricultural Engineering');
  const [academicYear, setAcademicYear] = useState('1st Year');
  const [hostelId, setHostelId] = useState(initialHostel || 'hostel-bh1');
  const [roomNumber, setRoomNumber] = useState('');
  const [bedNumber, setBedNumber] = useState('B1');
  const [guardianName, setGuardianName] = useState('');
  const [guardianContact, setGuardianContact] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [biometricConsent, setBiometricConsent] = useState(true);
  const [photoSlots, setPhotoSlots] = useState<PhotoSlot[]>(createEmptySlots);
  const [saving, setSaving] = useState(false);

  // Student Detail Modal
  const [detailVisible, setDetailVisible] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<any>(null);

  // Transfer Modal
  const [transferVisible, setTransferVisible] = useState(false);
  const [targetHostel, setTargetHostel] = useState('hostel-bh1');
  const [availableRooms, setAvailableRooms] = useState<any[]>([]);
  const [targetRoomId, setTargetRoomId] = useState('');
  const [targetBed, setTargetBed] = useState('B1');

  const fetchStudents = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.append('q', searchQuery.trim());
      if (filterHostel) params.append('hostel_id', filterHostel);
      if (filterCourse) params.append('course', filterCourse);
      if (filterYear) params.append('academic_year', filterYear);

      const [stuRes, hosRes] = await Promise.all([
        mainApi.get(`/students?${params.toString()}`),
        mainApi.get('/hostels'),
      ]);
      setStudents(stuRes.data || []);
      setHostels(hosRes.data || []);
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to load students');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterHostel, filterCourse, filterYear]);

  const requestCameraPermission = async (): Promise<boolean> => {
    if (Platform.OS !== 'android') return true;
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA, {
      title: 'Camera Permission',
      message: 'HostelOS needs camera access to capture student face reference photos.',
      buttonPositive: 'Allow',
      buttonNegative: 'Cancel',
    });
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  };

  const uploadSlotBase64 = async (index: number, base64: string) => {
    setPhotoSlots((prev) =>
      prev.map((s, i) => (i === index ? { ...s, uploading: true, error: undefined, base64 } : s))
    );
    try {
      const uploadRes = await mainApi.post('/upload/image', {
        image_base64: base64,
        folder: 'HostelOS/face-enrollment',
        angle: photoSlots[index].type,
        student_id: regNo.trim() || undefined,
      });

      setPhotoSlots((prev) =>
        prev.map((s, i) =>
          i === index
            ? {
                ...s,
                secureUrl: uploadRes.data.secure_url,
                publicId: uploadRes.data.public_id || '',
                base64: undefined,
                error: undefined,
                uploading: false,
              }
            : s
        )
      );
    } catch (e: any) {
      const errMsg = e.response?.data?.detail || e.message || 'Upload failed';
      setPhotoSlots((prev) =>
        prev.map((s, i) => (i === index ? { ...s, uploading: false, error: errMsg } : s))
      );
      Alert.alert('Upload Failed', errMsg);
    }
  };

  const handleCaptureSlot = async (index: number, source: 'camera' | 'gallery') => {
    if (photoSlots[index]?.uploading) return;
    try {
      if (source === 'camera') {
        const ok = await requestCameraPermission();
        if (!ok) {
          Alert.alert('Permission Required', 'Camera permission is required to capture student photos.');
          return;
        }
      }

      const pickerRes =
        source === 'camera'
          ? await launchCamera({
              mediaType: 'photo',
              cameraType: 'front',
              includeBase64: true,
              quality: 0.7,
              maxWidth: 640,
              maxHeight: 640,
            })
          : await launchImageLibrary({
              mediaType: 'photo',
              includeBase64: true,
              quality: 0.7,
              maxWidth: 640,
              maxHeight: 640,
            });

      if (pickerRes.didCancel) return;
      if (pickerRes.errorCode) {
        Alert.alert('Photo Error', pickerRes.errorMessage || pickerRes.errorCode);
        return;
      }

      const asset = pickerRes.assets?.[0];
      if (!asset?.base64) {
        Alert.alert('Photo Error', 'Could not read image data. Please try again.');
        return;
      }

      await uploadSlotBase64(index, asset.base64);
    } catch (e: any) {
      Alert.alert('Photo Error', e?.message || 'Could not process photo.');
    }
  };

  const handleSendStudentOtp = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      Alert.alert('Invalid Email', 'Please enter a valid official email address first.');
      return;
    }
    setOtpSending(true);
    try {
      const res = await authApi.post('/send-email-otp', {
        email: cleanEmail,
        purpose: 'student_creation',
      });
      setOtpSent(true);
      setEmailVerified(false);
      Alert.alert('OTP Sent', res.data?.message || 'Verification code sent to the student email.');
    } catch (e: any) {
      Alert.alert('OTP Failed', e.response?.data?.message || 'Could not send verification code.');
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyStudentOtp = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!emailOtp.trim() || emailOtp.trim().length < 6) {
      Alert.alert('Invalid OTP', 'Please enter the 6-digit verification code sent to the email.');
      return;
    }
    setOtpVerifying(true);
    try {
      const res = await authApi.post('/verify-email-otp', {
        email: cleanEmail,
        otp: emailOtp.trim(),
      });
      setEmailVerified(true);
      Alert.alert('Email Verified', res.data?.message || 'Student email verified successfully.');
    } catch (e: any) {
      Alert.alert('Verification Failed', e.response?.data?.message || 'Invalid or expired OTP.');
    } finally {
      setOtpVerifying(false);
    }
  };

  const handleCreateStudent = async () => {
    if (!fullName.trim() || !regNo.trim() || !email.trim()) {
      Alert.alert('Required Fields', 'Full Name, Registration Number, and Official Email are required.');
      return;
    }
    if (!emailVerified) {
      Alert.alert('Email Verification Required', 'Please send and verify the OTP on the student email before registering.');
      return;
    }
    if (!password || password.length < 8) {
      Alert.alert('Weak Password', 'Student password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert('Password Mismatch', 'Password and Confirm Password do not match.');
      return;
    }
    const uploadedSlots = photoSlots.filter((s) => Boolean(s.secureUrl));
    if (!biometricConsent) {
      Alert.alert('Biometric Consent Required', 'Please confirm student biometric consent before registering.');
      return;
    }
    if (uploadedSlots.length !== 6) {
      Alert.alert(
        '6 Real Photos Required',
        `Captured ${uploadedSlots.length}/6 photos. Please capture or select all 6 student face angles before registering.`
      );
      return;
    }
    setSaving(true);
    try {
      const res = await mainApi.post('/students', {
        full_name: fullName.trim(),
        registration_number: regNo.trim(),
        email: email.trim().toLowerCase(),
        password,
        phone_number: phone.trim() || null,
        course,
        department,
        academic_year: academicYear,
        hostel_id: hostelId,
        room_number: roomNumber.trim() || null,
        bed_number: bedNumber.trim() || null,
        guardian_name: guardianName.trim() || null,
        guardian_contact: guardianContact.trim() || null,
        emergency_contact: emergencyContact.trim() || null,
        biometric_consent: biometricConsent,
        face_reference_photos: uploadedSlots.map((s) => s.secureUrl),
        face_references: uploadedSlots.map((s) => ({
          type: s.type,
          secureUrl: s.secureUrl,
          publicId: s.publicId || null,
        })),
      });
      Alert.alert('Student Registered', `Student ID ${res.data.student_id} created with 6 verified face reference photos.`);
      setCreateVisible(false);
      setFullName('');
      setRegNo('');
      setEmail('');
      setEmailOtp('');
      setOtpSent(false);
      setEmailVerified(false);
      setPassword('');
      setConfirmPassword('');
      setPhotoSlots(createEmptySlots());
      await fetchStudents();
    } catch (e: any) {
      Alert.alert('Registration Failed', e.response?.data?.detail || 'Could not register student.');
    } finally {
      setSaving(false);
    }
  };

  const openStudentProfile = async (stu: any) => {
    try {
      const res = await mainApi.get(`/students/${stu.id}`);
      setSelectedDetail(res.data);
      setDetailVisible(true);
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to load student profile');
    }
  };

  const openTransferModal = async (hosId: string) => {
    setTargetHostel(hosId);
    setTransferVisible(true);
    try {
      const res = await mainApi.get(`/rooms?hostel_id=${hosId}`);
      const avail = (res.data || []).filter((r: any) => r.available_beds > 0);
      setAvailableRooms(avail);
      if (avail.length > 0) setTargetRoomId(avail[0].id);
    } catch {
      setAvailableRooms([]);
    }
  };

  const handleConfirmTransfer = async () => {
    if (!selectedDetail?.student?.id || !targetRoomId) {
      Alert.alert('Select Room', 'Please select an available target room.');
      return;
    }
    try {
      const res = await mainApi.post(`/students/${selectedDetail.student.id}/transfer`, {
        target_hostel_id: targetHostel,
        target_room_id: targetRoomId,
        target_bed_number: targetBed,
      });
      Alert.alert('Transferred', res.data.message);
      setTransferVisible(false);
      setDetailVisible(false);
      await fetchStudents();
    } catch (e: any) {
      Alert.alert('Transfer Failed', e.response?.data?.detail || 'Could not transfer student.');
    }
  };

  const handleDeleteStudent = (stu: any) => {
    Alert.alert(
      'Deactivate / Remove Student',
      `Remove ${stu.full_name} (${stu.student_id || stu.registration_number}) and free their bed?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await mainApi.delete(`/students/${stu.id}`);
              Alert.alert('Removed', 'Student deactivated and bed freed.');
              setDetailVisible(false);
              await fetchStudents();
            } catch (e: any) {
              Alert.alert('Error', e.response?.data?.detail || 'Failed to remove student');
            }
          },
        },
      ]
    );
  };

  const renderStudent = ({ item }: { item: any }) => {
    const faceCount = item.face_reference_photos_count || 0;
    const faceReady = faceCount >= 6;
    return (
      <AppCard style={styles.studentCard}>
        <TouchableOpacity style={styles.stuRow} activeOpacity={0.75} onPress={() => openStudentProfile(item)}>
          <View style={[styles.avatar, { backgroundColor: colors.primarySoft, borderColor: colors.primaryLight }]}>
            {item.profile_photo_url ? (
              <Image source={{ uri: item.profile_photo_url }} style={styles.avatarImg} />
            ) : (
              <Text style={[styles.avatarTxt, { color: colors.primary }]}>
                {item.full_name?.charAt(0)?.toUpperCase() || 'S'}
              </Text>
            )}
          </View>
          <View style={styles.stuInfo}>
            <View style={styles.nameRow}>
              <Text style={[styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
                {item.full_name}
              </Text>
              <StatusBadge
                label={item.is_active ? 'Active' : 'Inactive'}
                variant={item.is_active ? 'success' : 'danger'}
                dot
              />
            </View>
            <Text style={[styles.regText, { color: colors.primary }]} numberOfLines={1}>
              {item.student_id || item.registration_number} • {item.course || 'B.Tech'} {item.academic_year || ''}
            </Text>
            <View style={styles.metaFooter}>
              <Text style={[styles.roomText, { color: colors.textSecondary }]} numberOfLines={1}>
                {item.hostel_id} • Room {item.room_number || 'Unassigned'}
                {item.bed_number ? ` (${item.bed_number})` : ''}
              </Text>
              <StatusBadge
                label={faceReady ? '6/6 Face' : `${faceCount}/6 Face`}
                variant={faceReady ? 'info' : 'warning'}
              />
            </View>
          </View>
        </TouchableOpacity>
      </AppCard>
    );
  };

  const renderChip = (label: string, active: boolean, onPress: () => void) => (
    <TouchableOpacity
      key={label}
      activeOpacity={0.75}
      style={[
        styles.filterPill,
        {
          backgroundColor: active ? colors.primary : colors.surfaceSubtle,
          borderColor: active ? colors.primary : colors.border,
        },
      ]}
      onPress={onPress}
    >
      <Text
        style={[
          styles.filterText,
          { color: active ? colors.textInverse : colors.textSecondary },
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader
        title="Student Directory"
        subtitle={`${students.length} ${students.length === 1 ? 'Resident' : 'Residents'}`}
        onBack={() => navigation.goBack()}
        rightAction={{ label: '+ Register', onPress: () => setCreateVisible(true) }}
      />

      {/* Search & Filter Bar */}
      <View style={[styles.searchSection, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={styles.searchRow}>
          <View style={{ flex: 1 }}>
            <AppInput
              placeholder="Search name, student ID, or reg no..."
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={fetchStudents}
              returnKeyType="search"
              leftIcon={<AppIcon name="search" size={17} color={colors.textSecondary} />}
              containerStyle={{ marginVertical: 0 }}
            />
          </View>
          <TouchableOpacity
            style={[styles.searchBtn, { backgroundColor: colors.accent }]}
            activeOpacity={0.8}
            onPress={fetchStudents}
          >
            <AppIcon name="search" size={18} color={colors.onAccent} />
          </TouchableOpacity>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
          {renderChip('All Hostels', !filterHostel, () => setFilterHostel(''))}
          {hostels.map((h: any) =>
            renderChip(h.name || h.hostel_id, filterHostel === h.hostel_id, () => setFilterHostel(h.hostel_id))
          )}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
          {['', ...ACADEMIC_YEAR_FILTERS].map((yr) =>
            renderChip(yr || 'All Years', filterYear === yr, () => setFilterYear(yr))
          )}
          {MCAET_COURSES.map((c) =>
            renderChip(c, filterCourse === c, () => setFilterCourse(filterCourse === c ? '' : c))
          )}
        </ScrollView>
      </View>

      {loading && students.length === 0 ? (
        <LoadingState message="Loading student directory..." cards={4} />
      ) : (
        <FlatList
          data={students}
          keyExtractor={(item) => item.id}
          renderItem={renderStudent}
          contentContainerStyle={{
            paddingTop: 8,
            paddingBottom: Math.max(insets.bottom, 20) + 28,
          }}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={fetchStudents} colors={[colors.primary]} />
          }
          ListEmptyComponent={
            <EmptyState
              title="No Students Found"
              description="No residents match your current search or hostel filter. Try clearing filters or register a new student."
              actionLabel="Register Student"
              onAction={() => setCreateVisible(true)}
            />
          }
        />
      )}

      {/* Register Student Modal */}
      <Modal visible={createVisible} animationType="slide" transparent>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalContent,
              { backgroundColor: colors.surface, paddingBottom: Math.max(insets.bottom, 16) + 12 },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Register New Student</Text>
              <TouchableOpacity onPress={() => setCreateVisible(false)} style={styles.closeWrap}>
                <Text style={[styles.closeBtn, { color: colors.textSecondary }]}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
              <AppInput label="Full Name *" value={fullName} onChangeText={setFullName} placeholder="e.g. Aarav Sharma" />
              <AppInput label="Registration Number *" value={regNo} onChangeText={setRegNo} placeholder="e.g. 2026CS104" />
              <AppInput
                label="Official Email *"
                value={email}
                onChangeText={(txt) => {
                  setEmail(txt);
                  if (otpSent || emailVerified) {
                    setOtpSent(false);
                    setEmailVerified(false);
                    setEmailOtp('');
                  }
                }}
                placeholder="aarav@college.edu"
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <AppButton
                  title={emailVerified ? 'Email Verified ✓' : otpSent ? 'Resend OTP' : 'Send Email OTP'}
                  onPress={handleSendStudentOtp}
                  loading={otpSending}
                  disabled={emailVerified}
                  variant={emailVerified ? 'secondary' : 'outline'}
                  style={{ flex: 1 }}
                />
              </View>
              {otpSent && !emailVerified ? (
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginBottom: 12 }}>
                  <View style={{ flex: 1 }}>
                    <AppInput
                      label="Enter 6-Digit Email OTP *"
                      value={emailOtp}
                      onChangeText={setEmailOtp}
                      placeholder="123456"
                      keyboardType="number-pad"
                      maxLength={6}
                      containerStyle={{ marginVertical: 0 }}
                    />
                  </View>
                  <AppButton
                    title="Verify"
                    onPress={handleVerifyStudentOtp}
                    loading={otpVerifying}
                  />
                </View>
              ) : null}
              <AppInput label="Student Password * (min 8 chars)" value={password} onChangeText={setPassword} placeholder="Create login password" secureTextEntry showPasswordToggle />
              <AppInput label="Confirm Password *" value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Re-enter password" secureTextEntry showPasswordToggle />
              <AppInput label="Phone Number" value={phone} onChangeText={setPhone} placeholder="+91 9876543210" keyboardType="phone-pad" />

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Program / Course (MCAET)</Text>
              <View style={styles.rowGap}>
                {MCAET_COURSES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[
                      styles.selectChip,
                      {
                        backgroundColor: course === c ? colors.accent : colors.surfaceSubtle,
                        borderColor: course === c ? colors.accent : colors.border,
                      },
                    ]}
                    onPress={() => {
                      setCourse(c);
                      const validDepts = MCAET_DEPARTMENTS_BY_COURSE[c] || [];
                      if (validDepts.length > 0) setDepartment(validDepts[0]);
                      const validYrs = MCAET_YEARS_BY_COURSE[c] || ['1st Year'];
                      if (!validYrs.includes(academicYear)) setAcademicYear(validYrs[0]);
                    }}
                  >
                    <Text style={[styles.selectChipText, { color: course === c ? colors.onAccent : colors.textPrimary }]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Academic Year</Text>
              <View style={styles.rowGap}>
                {(MCAET_YEARS_BY_COURSE[course] || ['1st Year', '2nd Year', '3rd Year', '4th Year']).map((yr) => (
                  <TouchableOpacity
                    key={yr}
                    style={[
                      styles.selectChip,
                      {
                        backgroundColor: academicYear === yr ? colors.accent : colors.surfaceSubtle,
                        borderColor: academicYear === yr ? colors.accent : colors.border,
                      },
                    ]}
                    onPress={() => setAcademicYear(yr)}
                  >
                    <Text style={[styles.selectChipText, { color: academicYear === yr ? colors.onAccent : colors.textPrimary }]}>{yr}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Department / Branch</Text>
              <View style={styles.rowGap}>
                {(MCAET_DEPARTMENTS_BY_COURSE[course] || []).map((dept) => (
                  <TouchableOpacity
                    key={dept}
                    style={[
                      styles.selectChip,
                      {
                        backgroundColor: department === dept ? colors.accent : colors.surfaceSubtle,
                        borderColor: department === dept ? colors.accent : colors.border,
                      },
                    ]}
                    onPress={() => setDepartment(dept)}
                  >
                    <Text style={[styles.selectChipText, { color: department === dept ? colors.onAccent : colors.textPrimary }]}>{dept}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Select Hostel</Text>
              <View style={styles.rowGap}>
                {(hostels.length > 0 ? hostels : [{ hostel_id: 'hostel-bh1' }, { hostel_id: 'hostel-gh1' }, { hostel_id: 'hostel-pg1' }]).map((h: any) => (
                  <TouchableOpacity
                    key={h.hostel_id}
                    style={[
                      styles.selectChip,
                      {
                        backgroundColor: hostelId === h.hostel_id ? colors.accent : colors.surfaceSubtle,
                        borderColor: hostelId === h.hostel_id ? colors.accent : colors.border,
                      },
                    ]}
                    onPress={() => setHostelId(h.hostel_id)}
                  >
                    <Text style={[styles.selectChipText, { color: hostelId === h.hostel_id ? colors.onAccent : colors.textPrimary }]}>{h.hostel_id}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                <View style={{ flex: 1 }}>
                  <AppInput label="Room Number" value={roomNumber} onChangeText={setRoomNumber} placeholder="101" />
                </View>
                <View style={{ flex: 1 }}>
                  <AppInput label="Bed Number" value={bedNumber} onChangeText={setBedNumber} placeholder="B1" />
                </View>
              </View>

              <AppInput label="Guardian Name" value={guardianName} onChangeText={setGuardianName} placeholder="Parent/Guardian Name" />
              <AppInput label="Guardian Contact" value={guardianContact} onChangeText={setGuardianContact} keyboardType="phone-pad" />
              <AppInput label="Emergency Contact" value={emergencyContact} onChangeText={setEmergencyContact} keyboardType="phone-pad" />

              {/* 6-Photo Biometric Reference Capture */}
              <View style={[styles.bioSection, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                <Text style={[styles.bioTitle, { color: colors.textPrimary }]}>
                  6 Face Reference Photos * ({photoSlots.filter((s) => Boolean(s.secureUrl)).length}/6)
                </Text>
                <Text style={[styles.bioSub, { color: colors.textSecondary }]}>
                  Capture all 6 angles via Camera or Gallery. Photo 1 becomes the student's profile avatar.
                </Text>
                <View style={styles.photoGrid}>
                  {photoSlots.map((slot, idx) => (
                    <View key={slot.type} style={styles.photoSlot}>
                      {slot.uploading ? (
                        <View style={[styles.slotImg, { justifyContent: 'center', alignItems: 'center', backgroundColor: colors.surface }]}>
                          <ActivityIndicator size="small" color={colors.primary} />
                          <Text style={{ fontFamily: fontFamilies.regular, fontSize: 9, color: colors.primary, marginTop: 2 }}>Uploading</Text>
                        </View>
                      ) : slot.secureUrl ? (
                        <Image source={{ uri: slot.secureUrl }} style={styles.slotImg} />
                      ) : slot.error ? (
                        <TouchableOpacity
                          onPress={() => slot.base64 && uploadSlotBase64(idx, slot.base64)}
                          style={[styles.slotImg, { justifyContent: 'center', alignItems: 'center', backgroundColor: colors.errorSoft, borderWidth: 1, borderColor: colors.error }]}
                        >
                          <AppIcon name="alert" size={16} color={colors.error} />
                          <Text style={{ fontSize: 9, color: colors.error, fontFamily: fontFamilies.bold }}>Retry</Text>
                        </TouchableOpacity>
                      ) : (
                        <View style={[styles.slotImg, { justifyContent: 'center', alignItems: 'center', backgroundColor: colors.surface, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border }]}>
                          <AppIcon name="user" size={18} color={colors.textMuted} />
                          <Text style={{ fontFamily: fontFamilies.regular, fontSize: 9, color: colors.textMuted, marginTop: 2 }}>Empty</Text>
                        </View>
                      )}
                      <View style={styles.slotActions}>
                        <TouchableOpacity
                          onPress={() => handleCaptureSlot(idx, 'camera')}
                          disabled={slot.uploading}
                          style={[styles.slotBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                        >
                          <AppIcon name="camera" size={13} color={colors.primary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => handleCaptureSlot(idx, 'gallery')}
                          disabled={slot.uploading}
                          style={[styles.slotBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                        >
                          <AppIcon name="file-text" size={13} color={colors.accent} />
                        </TouchableOpacity>
                      </View>
                      <Text style={[styles.slotLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                        {slot.label}
                      </Text>
                    </View>
                  ))}
                </View>

                <TouchableOpacity style={styles.consentRow} onPress={() => setBiometricConsent(!biometricConsent)}>
                  <View
                    style={[
                      styles.checkbox,
                      {
                        borderColor: biometricConsent ? colors.accent : colors.borderDark,
                        backgroundColor: biometricConsent ? colors.accent : 'transparent',
                      },
                    ]}
                  >
                    {biometricConsent && <Text style={{ color: colors.onAccent, fontSize: 11, fontFamily: fontFamilies.bold }}>✓</Text>}
                  </View>
                  <Text style={[styles.consentTxt, { color: colors.textSecondary }]}>
                    Student biometric consent obtained for attendance identity verification.
                  </Text>
                </TouchableOpacity>
              </View>

              <AppButton title="Create Student ID & Allocate" onPress={handleCreateStudent} loading={saving} style={{ marginTop: 14, marginBottom: 20 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Student Detail Profile Modal */}
      <Modal visible={detailVisible} animationType="slide" transparent>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                {selectedDetail?.student?.full_name}
              </Text>
              <TouchableOpacity onPress={() => setDetailVisible(false)} style={styles.closeWrap}>
                <Text style={[styles.closeBtn, { color: colors.textSecondary }]}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView>
              {selectedDetail?.student && (
                <>
                  <Text style={[styles.detailMeta, { color: colors.textSecondary }]}>
                    ID: {selectedDetail.student.student_id || 'N/A'} • Reg: {selectedDetail.student.registration_number}
                  </Text>
                  <Text style={[styles.detailMeta, { color: colors.textSecondary }]}>
                    Hostel: {selectedDetail.student.hostel_id} • Room: {selectedDetail.student.room_number || 'Unassigned'} ({selectedDetail.student.bed_number || '-'})
                  </Text>
                  <Text style={[styles.detailMeta, { color: colors.textSecondary }]}>
                    Course: {selectedDetail.student.course || 'N/A'} ({selectedDetail.student.department || 'N/A'})
                  </Text>
                  <Text style={[styles.detailMeta, { color: colors.textSecondary }]}>
                    Phone: {selectedDetail.student.phone_number || 'N/A'} • Guardian: {selectedDetail.student.guardian_contact || 'N/A'}
                  </Text>

                  <View style={styles.detailActions}>
                    <AppButton
                      title="Transfer Room"
                      variant="outline"
                      size="sm"
                      onPress={() => openTransferModal(selectedDetail.student.hostel_id || 'hostel-bh1')}
                      style={{ flex: 1 }}
                    />
                    <AppButton
                      title="Deactivate"
                      variant="danger"
                      size="sm"
                      onPress={() => handleDeleteStudent(selectedDetail.student)}
                      style={{ flex: 1 }}
                    />
                  </View>

                  <Text style={[styles.sectionHdr, { color: colors.textPrimary }]}>
                    Recent Attendance ({selectedDetail.attendance_history?.length || 0})
                  </Text>
                  {(selectedDetail.attendance_history || []).slice(0, 5).map((a: any) => (
                    <View key={a.id} style={[styles.miniRow, { borderBottomColor: colors.border }]}>
                      <Text style={[styles.miniTxt, { color: colors.textPrimary }]}>{a.attendance_date}</Text>
                      <StatusBadge
                        label={a.status}
                        variant={a.status === 'present' ? 'success' : a.status === 'late' ? 'warning' : 'danger'}
                      />
                    </View>
                  ))}

                  <Text style={[styles.sectionHdr, { color: colors.textPrimary }]}>
                    Fines & Dues ({selectedDetail.fines?.length || 0})
                  </Text>
                  {(selectedDetail.fines || []).slice(0, 5).map((f: any) => (
                    <View key={f.id} style={[styles.miniRow, { borderBottomColor: colors.border }]}>
                      <Text style={[styles.miniTxt, { color: colors.textPrimary }]}>{f.category}: ₹{f.amount}</Text>
                      <StatusBadge label={f.status} variant={f.status === 'Paid' ? 'success' : 'warning'} />
                    </View>
                  ))}
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Transfer Modal */}
      <Modal visible={transferVisible} animationType="fade" transparent>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary, marginBottom: 10 }]}>Transfer Student</Text>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Target Hostel</Text>
            <View style={styles.rowGap}>
              {hostels.map((h: any) => (
                <TouchableOpacity
                  key={h.hostel_id}
                  style={[
                    styles.selectChip,
                    {
                      backgroundColor: targetHostel === h.hostel_id ? colors.accent : colors.surfaceSubtle,
                      borderColor: targetHostel === h.hostel_id ? colors.accent : colors.border,
                    },
                  ]}
                  onPress={() => openTransferModal(h.hostel_id)}
                >
                  <Text style={[styles.selectChipText, { color: targetHostel === h.hostel_id ? colors.onAccent : colors.textPrimary }]}>{h.hostel_id}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Available Rooms</Text>
            <ScrollView style={{ maxHeight: 150 }}>
              {availableRooms.map((r: any) => (
                <TouchableOpacity
                  key={r.id}
                  style={[
                    styles.roomPick,
                    {
                      backgroundColor: targetRoomId === r.id ? colors.primarySoft : colors.surfaceSubtle,
                      borderColor: targetRoomId === r.id ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={() => setTargetRoomId(r.id)}
                >
                  <Text style={{ fontFamily: fontFamilies.bold, color: colors.textPrimary }}>
                    Room {r.room_number} (Floor {r.floor}) - {r.available_beds} beds free
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <AppInput label="Target Bed Number" value={targetBed} onChangeText={setTargetBed} placeholder="B1" />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              <AppButton title="Cancel" variant="outline" size="sm" onPress={() => setTransferVisible(false)} style={{ flex: 1 }} />
              <AppButton title="Confirm Transfer" size="sm" onPress={handleConfirmTransfer} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  searchSection: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBtn: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipScroll: {
    gap: 8,
    marginTop: 10,
  },
  filterPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
  },
  studentCard: {
    marginVertical: 5,
    padding: 14,
  },
  stuRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  avatarTxt: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
  },
  stuInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  name: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
    flex: 1,
  },
  regText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    marginTop: 2,
  },
  metaFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    gap: 8,
  },
  roomText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    maxHeight: '92%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 12,
    marginBottom: 10,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
  },
  closeWrap: {
    padding: 6,
  },
  closeBtn: {
    fontSize: 18,
    fontFamily: fontFamilies.bold,
  },
  fieldLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    marginTop: 10,
    marginBottom: 6,
  },
  rowGap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  selectChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  selectChipText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
  },
  bioSection: {
    marginTop: 14,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  bioTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 13,
  },
  bioSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 11,
    marginTop: 2,
    marginBottom: 10,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  photoSlot: {
    width: '31%',
    marginBottom: 12,
    alignItems: 'center',
  },
  slotImg: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 12,
  },
  slotActions: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  slotBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  slotLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 10,
    marginTop: 4,
    textAlign: 'center',
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  consentTxt: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
  },
  detailMeta: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    marginBottom: 6,
  },
  detailActions: {
    flexDirection: 'row',
    gap: 10,
    marginVertical: 12,
  },
  sectionHdr: {
    fontFamily: fontFamilies.bold,
    fontSize: 14,
    marginTop: 12,
    marginBottom: 6,
  },
  miniRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  miniTxt: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
  roomPick: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 6,
  },
});
