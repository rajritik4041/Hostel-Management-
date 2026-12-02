import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Modal,
  ScrollView, Alert, RefreshControl, Image, PermissionsAndroid, Platform, ActivityIndicator
} from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { colors } from '../theme/colors';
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
  const initialHostel = route.params?.hostelId;

  const [students, setStudents] = useState<any[]>([]);
  const [hostels, setHostels] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterHostel, setFilterHostel] = useState<string>(initialHostel || '');
  const [filterCourse, setFilterCourse] = useState<string>('');
  const [filterYear, setFilterYear] = useState<string>('');

  // Create Student Modal
  const [createVisible, setCreateVisible] = useState(false);
  const [fullName, setFullName] = useState('');
  const [regNo, setRegNo] = useState('');
  const [email, setEmail] = useState('');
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
    if (photoSlots[index]?.uploading) return; // Prevent duplicate upload taps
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

  const handleCreateStudent = async () => {
    if (!fullName.trim() || !regNo.trim() || !email.trim()) {
      Alert.alert('Required Fields', 'Full Name, Registration Number, and Official Email are required.');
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
    } catch (e) {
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
    Alert.alert('Deactivate / Remove Student', `Remove ${stu.full_name} (${stu.student_id || stu.registration_number}) and free their bed?`, [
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
    ]);
  };

  const renderStudent = ({ item }: { item: any }) => (
    <Card style={styles.card}>
      <TouchableOpacity style={styles.stuRow} onPress={() => openStudentProfile(item)}>
        <View style={styles.avatar}>
          {item.profile_photo_url ? (
            <Image source={{ uri: item.profile_photo_url }} style={styles.avatarImg} />
          ) : (
            <Text style={styles.avatarTxt}>{item.full_name?.charAt(0) || 'S'}</Text>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{item.full_name}</Text>
          <Text style={styles.meta}>
            {item.student_id || item.registration_number} &bull; {item.course || 'B.Tech'} {item.academic_year || ''} &bull; {item.hostel_id}
          </Text>
          <Text style={styles.sub}>
            {item.department ? `${item.department} • ` : ''}Room {item.room_number || 'Unassigned'} {item.bed_number ? `(${item.bed_number})` : ''} &bull; {item.face_reference_photos_count || 0}/6 Face Photos
          </Text>
        </View>
        <Badge label={item.is_active ? 'Active' : 'Inactive'} variant={item.is_active ? 'success' : 'danger'} />
      </TouchableOpacity>
    </Card>
  );

  return (
    <View style={styles.container}>
      <Header
        title="Student Directory"
        subtitle={`${students.length} Enrolled Residents`}
        onBack={() => navigation.goBack()}
        rightAction={{ label: '+ Register', onPress: () => setCreateVisible(true) }}
      />

      {/* Search & Hostel Filter */}
      <View style={styles.searchSection}>
        <View style={styles.searchRow}>
          <Input
            placeholder="Search by Name, Student ID, or Reg No..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={{ flex: 1, marginBottom: 0 }}
          />
          <TouchableOpacity style={styles.searchBtn} onPress={fetchStudents}>
            <Text style={styles.searchBtnText}>Search</Text>
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 8 }}>
          <TouchableOpacity
            style={[styles.filterPill, !filterHostel && styles.filterPillActive]}
            onPress={() => setFilterHostel('')}
          >
            <Text style={[styles.filterText, !filterHostel && styles.filterTextActive]}>All Hostels</Text>
          </TouchableOpacity>
          {hostels.map((h: any) => (
            <TouchableOpacity
              key={h.hostel_id}
              style={[styles.filterPill, filterHostel === h.hostel_id && styles.filterPillActive]}
              onPress={() => setFilterHostel(h.hostel_id)}
            >
              <Text style={[styles.filterText, filterHostel === h.hostel_id && styles.filterTextActive]}>{h.name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 8 }}>
          {['', ...ACADEMIC_YEAR_FILTERS].map((yr) => (
            <TouchableOpacity
              key={yr || 'all-years'}
              style={[styles.filterPill, filterYear === yr && styles.filterPillActive]}
              onPress={() => setFilterYear(yr)}
            >
              <Text style={[styles.filterText, filterYear === yr && styles.filterTextActive]}>{yr || 'All Years'}</Text>
            </TouchableOpacity>
          ))}
          {MCAET_COURSES.map((c) => (
            <TouchableOpacity
              key={c}
              style={[styles.filterPill, filterCourse === c && styles.filterPillActive]}
              onPress={() => setFilterCourse(filterCourse === c ? '' : c)}
            >
              <Text style={[styles.filterText, filterCourse === c && styles.filterTextActive]}>{c}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={students}
        keyExtractor={(item) => item.id}
        renderItem={renderStudent}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 32 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchStudents} colors={[colors.primary]} />}
        ListEmptyComponent={<Text style={styles.empty}>No students found.</Text>}
      />

      {/* Register Student Modal (with Password & 6 Face Reference Photos) */}
      <Modal visible={createVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Register New Student</Text>
              <TouchableOpacity onPress={() => setCreateVisible(false)}>
                <Text style={styles.closeBtn}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
              <Input label="Full Name *" value={fullName} onChangeText={setFullName} placeholder="e.g. Aarav Sharma" />
              <Input label="Registration Number *" value={regNo} onChangeText={setRegNo} placeholder="e.g. 2026CS104" />
              <Input label="Official Email *" value={email} onChangeText={setEmail} placeholder="aarav@college.edu" keyboardType="email-address" autoCapitalize="none" />
              <Input label="Student Password * (min 8 chars)" value={password} onChangeText={setPassword} placeholder="Create login password" secureTextEntry />
              <Input label="Confirm Password *" value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Re-enter password" secureTextEntry />
              <Input label="Phone Number" value={phone} onChangeText={setPhone} placeholder="+91 9876543210" keyboardType="phone-pad" />
              <Text style={styles.fieldLabel}>Program / Course (MCAET)</Text>
              <View style={styles.rowGap}>
                {MCAET_COURSES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[styles.selectChip, course === c && styles.selectChipActive]}
                    onPress={() => {
                      setCourse(c);
                      const validDepts = MCAET_DEPARTMENTS_BY_COURSE[c] || [];
                      if (validDepts.length > 0) setDepartment(validDepts[0]);
                      const validYrs = MCAET_YEARS_BY_COURSE[c] || ['1st Year'];
                      if (!validYrs.includes(academicYear)) setAcademicYear(validYrs[0]);
                    }}
                  >
                    <Text style={[styles.selectChipText, course === c && styles.selectChipTextActive]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Academic Year</Text>
              <View style={styles.rowGap}>
                {(MCAET_YEARS_BY_COURSE[course] || ['1st Year', '2nd Year', '3rd Year', '4th Year']).map((yr) => (
                  <TouchableOpacity
                    key={yr}
                    style={[styles.selectChip, academicYear === yr && styles.selectChipActive]}
                    onPress={() => setAcademicYear(yr)}
                  >
                    <Text style={[styles.selectChipText, academicYear === yr && styles.selectChipTextActive]}>{yr}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Department / Branch</Text>
              <View style={styles.rowGap}>
                {(MCAET_DEPARTMENTS_BY_COURSE[course] || []).map((dept) => (
                  <TouchableOpacity
                    key={dept}
                    style={[styles.selectChip, department === dept && styles.selectChipActive]}
                    onPress={() => setDepartment(dept)}
                  >
                    <Text style={[styles.selectChipText, department === dept && styles.selectChipTextActive]}>{dept}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Select Hostel</Text>
              <View style={styles.rowGap}>
                {(hostels.length > 0 ? hostels : [{ hostel_id: 'hostel-bh1' }, { hostel_id: 'hostel-gh1' }, { hostel_id: 'hostel-pg1' }]).map((h: any) => (
                  <TouchableOpacity
                    key={h.hostel_id}
                    style={[styles.selectChip, hostelId === h.hostel_id && styles.selectChipActive]}
                    onPress={() => setHostelId(h.hostel_id)}
                  >
                    <Text style={[styles.selectChipText, hostelId === h.hostel_id && styles.selectChipTextActive]}>{h.hostel_id}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <View style={{ flex: 1 }}><Input label="Room Number" value={roomNumber} onChangeText={setRoomNumber} placeholder="101" /></View>
                <View style={{ flex: 1 }}><Input label="Bed Number" value={bedNumber} onChangeText={setBedNumber} placeholder="B1" /></View>
              </View>

              <Input label="Guardian Name" value={guardianName} onChangeText={setGuardianName} placeholder="Parent/Guardian Name" />
              <Input label="Guardian Contact" value={guardianContact} onChangeText={setGuardianContact} keyboardType="phone-pad" />
              <Input label="Emergency Contact" value={emergencyContact} onChangeText={setEmergencyContact} keyboardType="phone-pad" />

              {/* 6-Photo Biometric Reference Capture */}
              <View style={styles.bioSection}>
                <Text style={styles.bioTitle}>
                  6 Student Face Reference Photos * ({photoSlots.filter((s) => Boolean(s.secureUrl)).length}/6 Uploaded)
                </Text>
                <Text style={styles.bioSub}>Capture all 6 real angles via Camera or Gallery. Photo 1 becomes the student's profile avatar.</Text>
                <View style={styles.photoGrid}>
                  {photoSlots.map((slot, idx) => (
                    <View key={slot.type} style={styles.photoSlot}>
                      {slot.uploading ? (
                        <View style={[styles.slotImg, { justifyContent: 'center', alignItems: 'center', backgroundColor: colors.surfaceSubtle }]}>
                          <ActivityIndicator size="small" color={colors.primary} />
                          <Text style={{ fontSize: 9, color: colors.primary, marginTop: 2 }}>Uploading</Text>
                        </View>
                      ) : slot.secureUrl ? (
                        <Image source={{ uri: slot.secureUrl }} style={styles.slotImg} />
                      ) : slot.error ? (
                        <TouchableOpacity
                          onPress={() => slot.base64 && uploadSlotBase64(idx, slot.base64)}
                          style={[styles.slotImg, { justifyContent: 'center', alignItems: 'center', backgroundColor: colors.errorSoft, borderWidth: 1, borderColor: colors.error }]}
                        >
                          <Text style={{ fontSize: 16 }}>⚠️</Text>
                          <Text style={{ fontSize: 9, color: colors.error, fontWeight: '700' }}>Tap Retry</Text>
                        </TouchableOpacity>
                      ) : (
                        <View style={[styles.slotImg, { justifyContent: 'center', alignItems: 'center', backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border }]}>
                          <Text style={{ fontSize: 18 }}>👤</Text>
                          <Text style={{ fontSize: 9, color: colors.textMuted }}>Empty</Text>
                        </View>
                      )}
                      <View style={styles.slotActions}>
                        <TouchableOpacity onPress={() => handleCaptureSlot(idx, 'camera')} disabled={slot.uploading} style={styles.slotBtn}>
                          <Text style={styles.slotBtnTxt}>📷</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => handleCaptureSlot(idx, 'gallery')} disabled={slot.uploading} style={styles.slotBtn}>
                          <Text style={styles.slotBtnTxt}>🖼️</Text>
                        </TouchableOpacity>
                      </View>
                      <Text style={styles.slotLabel}>{slot.label}</Text>
                    </View>
                  ))}
                </View>

                <TouchableOpacity style={styles.consentRow} onPress={() => setBiometricConsent(!biometricConsent)}>
                  <View style={[styles.checkbox, biometricConsent && styles.checkboxActive]}>
                    {biometricConsent && <Text style={{ color: '#FFF', fontSize: 11, fontWeight: '900' }}>✓</Text>}
                  </View>
                  <Text style={styles.consentTxt}>Student biometric consent obtained for attendance identity verification.</Text>
                </TouchableOpacity>
              </View>

              <Button title="Create Student ID & Allocate" onPress={handleCreateStudent} loading={saving} style={{ marginTop: 14, marginBottom: 20 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Student Detail Profile Modal */}
      <Modal visible={detailVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{selectedDetail?.student?.full_name}</Text>
              <TouchableOpacity onPress={() => setDetailVisible(false)}>
                <Text style={styles.closeBtn}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView>
              {selectedDetail?.student && (
                <>
                  <Text style={styles.detailMeta}>
                    ID: {selectedDetail.student.student_id || 'N/A'} &bull; Reg: {selectedDetail.student.registration_number}
                  </Text>
                  <Text style={styles.detailMeta}>
                    Hostel: {selectedDetail.student.hostel_id} &bull; Room: {selectedDetail.student.room_number || 'Unassigned'} ({selectedDetail.student.bed_number || '-'})
                  </Text>
                  <Text style={styles.detailMeta}>
                    Course: {selectedDetail.student.course || 'N/A'} ({selectedDetail.student.department || 'N/A'})
                  </Text>
                  <Text style={styles.detailMeta}>
                    Phone: {selectedDetail.student.phone_number || 'N/A'} &bull; Guardian: {selectedDetail.student.guardian_contact || 'N/A'}
                  </Text>

                  <View style={styles.detailActions}>
                    <Button
                      title="Transfer Room / Hostel"
                      variant="outline"
                      onPress={() => openTransferModal(selectedDetail.student.hostel_id || 'hostel-bh1')}
                      style={{ flex: 1 }}
                    />
                    <Button
                      title="Deactivate"
                      variant="danger"
                      onPress={() => handleDeleteStudent(selectedDetail.student)}
                      style={{ flex: 1 }}
                    />
                  </View>

                  <Text style={styles.sectionHdr}>Recent Attendance ({selectedDetail.attendance_history?.length || 0})</Text>
                  {(selectedDetail.attendance_history || []).slice(0, 5).map((a: any) => (
                    <View key={a.id} style={styles.miniRow}>
                      <Text style={styles.miniTxt}>{a.attendance_date}</Text>
                      <Badge label={a.status} variant={a.status === 'present' ? 'success' : a.status === 'late' ? 'warning' : 'danger'} />
                    </View>
                  ))}

                  <Text style={styles.sectionHdr}>Fines & Dues ({selectedDetail.fines?.length || 0})</Text>
                  {(selectedDetail.fines || []).slice(0, 5).map((f: any) => (
                    <View key={f.id} style={styles.miniRow}>
                      <Text style={styles.miniTxt}>{f.category}: ₹{f.amount}</Text>
                      <Badge label={f.status} variant={f.status === 'Paid' ? 'success' : 'warning'} />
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
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Transfer Student</Text>
            <Text style={styles.fieldLabel}>Target Hostel</Text>
            <View style={styles.rowGap}>
              {hostels.map((h: any) => (
                <TouchableOpacity
                  key={h.hostel_id}
                  style={[styles.selectChip, targetHostel === h.hostel_id && styles.selectChipActive]}
                  onPress={() => openTransferModal(h.hostel_id)}
                >
                  <Text style={[styles.selectChipText, targetHostel === h.hostel_id && styles.selectChipTextActive]}>{h.hostel_id}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.fieldLabel}>Available Rooms</Text>
            <ScrollView style={{ maxHeight: 150 }}>
              {availableRooms.map((r: any) => (
                <TouchableOpacity
                  key={r.id}
                  style={[styles.roomPick, targetRoomId === r.id && styles.roomPickActive]}
                  onPress={() => setTargetRoomId(r.id)}
                >
                  <Text style={{ fontWeight: '700', color: colors.textPrimary }}>Room {r.room_number} (Floor {r.floor}) - {r.available_beds} beds free</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <Input label="Target Bed Number" value={targetBed} onChangeText={setTargetBed} placeholder="B1" />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              <Button title="Cancel" variant="outline" onPress={() => setTransferVisible(false)} style={{ flex: 1 }} />
              <Button title="Confirm Transfer" onPress={handleConfirmTransfer} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  searchSection: { backgroundColor: colors.surface, padding: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchBtn: { backgroundColor: colors.navy, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10 },
  searchBtnText: { color: '#FFF', fontWeight: '700', fontSize: 13 },
  filterPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 18, backgroundColor: colors.surfaceSubtle },
  filterPillActive: { backgroundColor: colors.primary },
  filterText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
  filterTextActive: { color: '#FFF' },
  card: { marginHorizontal: 16, marginTop: 10 },
  stuRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImg: { width: '100%', height: '100%' },
  avatarTxt: { color: '#FFF', fontSize: 18, fontWeight: '800' },
  name: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  meta: { fontSize: 12, fontWeight: '600', color: colors.primary, marginTop: 2 },
  sub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  empty: { textAlign: 'center', marginTop: 40, color: colors.textMuted },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(11, 19, 43, 0.6)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '90%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.textPrimary },
  closeBtn: { fontSize: 20, color: colors.textMuted },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginTop: 10, marginBottom: 6 },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  selectChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: colors.borderDark, backgroundColor: colors.surfaceSubtle },
  selectChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  selectChipText: { fontSize: 12, fontWeight: '600', color: colors.textPrimary },
  selectChipTextActive: { color: '#FFF' },
  bioSection: { marginTop: 14, backgroundColor: colors.surfaceSubtle, padding: 12, borderRadius: 12 },
  bioTitle: { fontSize: 14, fontWeight: '700', color: colors.navy },
  bioSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2, marginBottom: 10 },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  photoSlot: { width: '31%', backgroundColor: '#FFF', borderRadius: 8, padding: 4, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  slotImg: { width: '100%', aspectRatio: 1, borderRadius: 6 },
  slotActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  slotBtn: { paddingHorizontal: 6, paddingVertical: 2, backgroundColor: colors.surfaceSubtle, borderRadius: 4 },
  slotBtnTxt: { fontSize: 12 },
  slotLabel: { fontSize: 10, fontWeight: '700', color: colors.textSecondary, marginTop: 2 },
  consentRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 8 },
  checkbox: { width: 18, height: 18, borderRadius: 4, borderWidth: 2, borderColor: colors.borderDark, alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  consentTxt: { flex: 1, fontSize: 11, color: colors.textSecondary },
  detailMeta: { fontSize: 13, color: colors.textSecondary, marginBottom: 4 },
  detailActions: { flexDirection: 'row', gap: 10, marginVertical: 12 },
  sectionHdr: { fontSize: 14, fontWeight: '700', color: colors.navy, marginTop: 12, marginBottom: 6 },
  miniRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  miniTxt: { fontSize: 12, color: colors.textPrimary, fontWeight: '600' },
  roomPick: { padding: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.border, marginBottom: 6 },
  roomPickActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
});
