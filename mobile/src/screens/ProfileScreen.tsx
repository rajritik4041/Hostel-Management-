import React from 'react';
import { View, Text, StyleSheet, ScrollView, Image, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { colors } from '../theme/colors';

const SAMPLE_REFERENCES = [
  { id: 1, label: 'Official Profile Photo', angle: 'Frontal', isPrimary: true },
  { id: 2, label: 'Reference 1', angle: 'Neutral Front', isPrimary: false },
  { id: 3, label: 'Reference 2', angle: 'Left Profile (15°)', isPrimary: false },
  { id: 4, label: 'Reference 3', angle: 'Right Profile (15°)', isPrimary: false },
  { id: 5, label: 'Reference 4', angle: 'Slight Smile', isPrimary: false },
  { id: 6, label: 'Reference 5', angle: 'Upward Angle', isPrimary: false },
];

export const ProfileScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, logout } = useAuth();

  // If user has enrolled face reference photos, display them; otherwise fallback to default avatars
  const profilePhoto = user?.profile_photo_url || (user?.face_reference_photos && user.face_reference_photos[0]) || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80';
  const references = user?.face_reference_photos && user.face_reference_photos.length >= 6
    ? user.face_reference_photos
    : [
        profilePhoto,
        'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=400&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&auto=format&fit=crop&q=80',
      ];

  return (
    <View style={styles.container}>
      <Header title="My Profile" onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Profile Card with Official Photo (Photo 1 from Signup) */}
        <Card style={styles.card}>
          <View style={styles.avatarRow}>
            <View style={styles.avatarContainer}>
              <Image source={{ uri: profilePhoto }} style={styles.avatarImage} />
              <View style={styles.verifiedDot}>
                <Text style={styles.checkIcon}>✓</Text>
              </View>
            </View>
            <View style={styles.headerInfo}>
              <Text style={styles.name}>{user?.full_name || 'Enrolled User'}</Text>
              <Text style={styles.email}>{user?.email}</Text>
              <View style={{ marginTop: 6, flexDirection: 'row', gap: 6 }}>
                <Badge label={user?.role?.replace('_', ' ') || 'student'} variant="primary" />
                <Badge label="Photo 1 Verified" variant="success" />
              </View>
            </View>
          </View>
        </Card>

        {/* 6 Biometric Reference Photos Gallery */}
        <Text style={styles.sectionTitle}>Registered Biometric References (6 Photos)</Text>
        <Card style={styles.galleryCard}>
          <Text style={styles.gallerySubtitle}>
            These 6 face angles were captured during signup. Photo 1 is your official profile avatar; Photos 2–6 are reference templates for fixed-window attendance roll call.
          </Text>

          <View style={styles.photoGrid}>
            {SAMPLE_REFERENCES.map((item, idx) => {
              const photoUri = references[idx] || profilePhoto;
              return (
                <View key={item.id} style={[styles.photoThumbCard, item.isPrimary && styles.primaryThumbCard]}>
                  <Image source={{ uri: photoUri }} style={styles.thumbImage} />
                  <View style={styles.thumbTag}>
                    <Text style={styles.thumbTagText}>{item.isPrimary ? '★ Profile' : `#${item.id}`}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </Card>

        {/* Institutional Credentials */}
        <Text style={styles.sectionTitle}>Institutional Credentials</Text>
        <Card>
          <View style={styles.infoRow}>
            <Text style={styles.label}>Assigned Hostel:</Text>
            <Text style={styles.val}>{user?.hostel_id || 'Not Assigned'}</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.infoRow}>
            <Text style={styles.label}>Room Number:</Text>
            <Text style={styles.val}>{user?.room_number || 'N/A'}</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.infoRow}>
            <Text style={styles.label}>Registration / Emp ID:</Text>
            <Text style={styles.val}>{user?.registration_number || user?.employee_id || 'REG2026'}</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.infoRow}>
            <Text style={styles.label}>Attendance Method:</Text>
            <Text style={[styles.val, { color: colors.success }]}>
              Fixed Window Face + 4-Point GPS
            </Text>
          </View>
        </Card>

        <View style={styles.btnArea}>
          <Button
            title="App Settings"
            variant="outline"
            onPress={() => navigation.navigate('Settings')}
            style={{ marginBottom: 10 }}
          />
          <Button
            title="Sign Out"
            variant="danger"
            onPress={async () => {
              await logout();
              navigation.replace('Login');
            }}
          />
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
    paddingBottom: 28,
    paddingTop: 10,
  },
  card: {
    padding: 16,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarContainer: {
    position: 'relative',
    marginRight: 14,
  },
  avatarImage: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: colors.navy,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  verifiedDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  checkIcon: {
    fontSize: 10,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  headerInfo: {
    flex: 1,
  },
  name: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  email: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textSecondary,
    marginLeft: 16,
    marginTop: 18,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  galleryCard: {
    padding: 14,
  },
  gallerySubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 16,
    marginBottom: 12,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  photoThumbCard: {
    width: '31%',
    aspectRatio: 1,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    position: 'relative',
  },
  primaryThumbCard: {
    borderColor: colors.primary,
    borderWidth: 2,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  thumbTag: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingVertical: 2,
    alignItems: 'center',
  },
  thumbTagText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  label: {
    fontSize: 13,
    color: colors.textMuted,
    fontWeight: '600',
  },
  val: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 4,
  },
  btnArea: {
    marginTop: 24,
    paddingHorizontal: 16,
  },
});
