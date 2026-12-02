import React from 'react';
import { View, Text, StyleSheet, ScrollView, Image, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { AppHeader } from '../components/Header';
import { AppCard } from '../components/Card';
import { StatusBadge } from '../components/Badge';
import { AppButton } from '../components/Button';
import { SectionHeader } from '../components/SectionHeader';
import { AppIcon } from '../components/AppIcon';
import { fontFamilies } from '../theme/typography';

const SAMPLE_REFERENCES = [
  { id: 1, label: 'Official Profile Photo', angle: 'Frontal', isPrimary: true },
  { id: 2, label: 'Reference 1', angle: 'Neutral Front', isPrimary: false },
  { id: 3, label: 'Reference 2', angle: 'Left Profile', isPrimary: false },
  { id: 4, label: 'Reference 3', angle: 'Right Profile', isPrimary: false },
  { id: 5, label: 'Reference 4', angle: 'Slight Smile', isPrimary: false },
  { id: 6, label: 'Reference 5', angle: 'Upward Angle', isPrimary: false },
];

export const ProfileScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, logout } = useAuth();
  const { colors } = useTheme();

  const profilePhoto =
    user?.profile_photo_url ||
    (user?.face_reference_photos && user.face_reference_photos[0]) ||
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80';
  const references =
    user?.face_reference_photos && user.face_reference_photos.length >= 6
      ? user.face_reference_photos
      : [
          profilePhoto,
          'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80',
          'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&auto=format&fit=crop&q=80',
          'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=400&auto=format&fit=crop&q=80',
          'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&auto=format&fit=crop&q=80',
          'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&auto=format&fit=crop&q=80',
        ];

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: async () => {
          await logout();
          navigation.replace('Login');
        },
      },
    ]);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader title="My Profile" subtitle="Identity & Hostel Record" onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content}>
        <AppCard style={styles.card}>
          <View style={styles.avatarRow}>
            <View style={[styles.avatarContainer, { borderColor: colors.primary }]}>
              <Image source={{ uri: profilePhoto }} style={styles.avatarImage} />
              <View style={[styles.verifiedDot, { backgroundColor: colors.success, borderColor: colors.surface }]}>
                <AppIcon name="check" size={11} color="#FFFFFF" strokeWidth={3} />
              </View>
            </View>
            <View style={styles.headerInfo}>
              <Text style={[styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
                {user?.full_name || 'Enrolled User'}
              </Text>
              <Text style={[styles.email, { color: colors.textSecondary }]} numberOfLines={1}>
                {user?.email}
              </Text>
              <View style={styles.badgeRow}>
                <StatusBadge label={user?.role?.replace('_', ' ') || 'student'} variant="primary" />
                <StatusBadge label="Verified" variant="success" dot />
              </View>
            </View>
          </View>
        </AppCard>

        <SectionHeader
          title="Biometric References (6 Photos)"
          subtitle="Enrolled for attendance verification"
        />
        <AppCard>
          <Text style={[styles.gallerySubtitle, { color: colors.textSecondary }]}>
            Photo 1 is your official profile avatar; Photos 2–6 are reference templates for fixed-window attendance roll call.
          </Text>

          <View style={styles.photoGrid}>
            {SAMPLE_REFERENCES.map((item, idx) => {
              const photoUri = references[idx] || profilePhoto;
              return (
                <View
                  key={item.id}
                  style={[
                    styles.photoThumbCard,
                    { borderColor: item.isPrimary ? colors.primary : colors.border },
                  ]}
                >
                  <Image source={{ uri: photoUri }} style={styles.thumbImage} />
                  <View style={styles.thumbTag}>
                    <Text style={styles.thumbTagText}>{item.isPrimary ? '★ Profile' : `#${item.id}`}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </AppCard>

        <SectionHeader title="Institutional Credentials" subtitle="Verified campus allocation" />
        <AppCard>
          <View style={styles.infoRow}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Assigned Hostel</Text>
            <Text style={[styles.val, { color: colors.textPrimary }]}>{user?.hostel_id || 'Not Assigned'}</Text>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <View style={styles.infoRow}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Room Number</Text>
            <Text style={[styles.val, { color: colors.textPrimary }]}>{user?.room_number || 'N/A'}</Text>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <View style={styles.infoRow}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Registration / Emp ID</Text>
            <Text style={[styles.val, { color: colors.textPrimary }]}>
              {user?.registration_number || user?.employee_id || 'REG2026'}
            </Text>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <View style={styles.infoRow}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Attendance Method</Text>
            <Text style={[styles.val, { color: colors.success }]}>Face + 4-Point GPS</Text>
          </View>
        </AppCard>

        <View style={styles.btnArea}>
          <AppButton
            title="App Settings & Theme"
            variant="outline"
            onPress={() => navigation.navigate('Settings')}
            style={{ marginBottom: 8 }}
          />
          <AppButton title="Sign Out" variant="danger" onPress={handleLogout} />
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: 32, paddingTop: 6 },
  card: { marginTop: 10 },
  avatarRow: { flexDirection: 'row', alignItems: 'center' },
  avatarContainer: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    marginRight: 14,
    position: 'relative',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 34,
  },
  verifiedDot: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerInfo: { flex: 1 },
  name: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
  },
  email: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
  },
  gallerySubtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  photoThumbCard: {
    width: '31%',
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 8,
    borderWidth: 1.5,
  },
  thumbImage: { width: '100%', height: '100%' },
  thumbTag: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingVertical: 3,
    alignItems: 'center',
  },
  thumbTagText: {
    fontFamily: fontFamilies.bold,
    color: '#FFFFFF',
    fontSize: 10,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
  },
  label: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
  val: {
    fontFamily: fontFamilies.bold,
    fontSize: 13,
  },
  divider: { height: 1 },
  btnArea: {
    marginHorizontal: 16,
    marginTop: 14,
  },
});
