import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Image,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { mainApi } from '../services/api';
import { AppHeader } from '../components/Header';
import { AppCard } from '../components/Card';
import { AppButton } from '../components/Button';
import { StatusBadge } from '../components/Badge';
import { StatWidget } from '../components/StatWidget';
import { SectionHeader } from '../components/SectionHeader';
import { AppIcon, IconName } from '../components/AppIcon';
import { AppBottomNavigation } from '../components/AppBottomNavigation';
import { fontFamilies } from '../theme/typography';

const SERVICE_TILES: Array<{
  title: string;
  subtitle: string;
  icon: IconName;
  tint: string;
  route: keyof RootStackParamList;
  params?: any;
}> = [
  { title: 'Fines & Dues', subtitle: 'Settle via Razorpay', icon: 'credit-card', tint: '#F43F5E', route: 'FinesList' },
  { title: 'Outpass / Leave', subtitle: 'Apply & track', icon: 'calendar', tint: '#6366F1', route: 'LeaveList' },
  { title: 'Complaints', subtitle: 'Maintenance desk', icon: 'alert', tint: '#F59E0B', route: 'ComplaintsList' },
  { title: 'My Mess', subtitle: 'Billing & meals', icon: 'utensils', tint: '#10B981', route: 'StudentMyMess' },
  { title: 'Mess Menu', subtitle: 'Weekly schedule', icon: 'file-text', tint: '#06B6D4', route: 'MessMenu' },
  { title: 'Face Identity', subtitle: '6-angle biometrics', icon: 'camera', tint: '#3730A3', route: 'FaceEnrollment' },
  { title: 'Notices', subtitle: 'Campus circulars', icon: 'bell', tint: '#8B5CF6', route: 'NotificationCenter' },
  { title: 'My Profile', subtitle: 'ID & room details', icon: 'user', tint: '#0EA5E9', route: 'Profile' },
];

export const StudentDashboardScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const { colors } = useTheme();

  const [dashboardData, setDashboardData] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchDashboard = async () => {
    try {
      const res = await mainApi.get('/dashboard/student');
      setDashboardData(res.data);
    } catch (e) {
      console.warn('Error fetching student dashboard:', e);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchDashboard();
    }, [])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchDashboard();
    setRefreshing(false);
  };

  const isTodayMarked = dashboardData?.today_attendance?.marked;
  const hostelId = user?.hostel_id || 'hostel-bh1';

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader
        title="Student Portal"
        subtitle={dashboardData?.hostel_id || user?.hostel_id || 'Hostel Resident'}
        rightElement={
          <TouchableOpacity
            onPress={() => navigation.navigate('NotificationCenter')}
            style={[styles.iconBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
          >
            <AppIcon name="bell" size={18} color={colors.textPrimary} />
          </TouchableOpacity>
        }
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
        }
      >
        {/* Welcome & Resident Profile Card */}
        <AppCard style={styles.profileCard}>
          <View style={styles.profileRow}>
            <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
              {user?.profile_photo_url ? (
                <Image source={{ uri: user.profile_photo_url }} style={styles.avatarImage} />
              ) : (
                <Text style={styles.avatarText}>{user?.full_name?.charAt(0) || 'S'}</Text>
              )}
            </View>
            <View style={styles.profileDetails}>
              <Text style={[styles.welcomeLabel, { color: colors.accent }]}>Welcome to HostelOS</Text>
              <Text style={[styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
                {user?.full_name || 'Resident Student'}
              </Text>
              <Text style={[styles.regNo, { color: colors.textSecondary }]} numberOfLines={1}>
                {user?.registration_number || 'REG2026'} • Room {user?.room_number || '101'}
              </Text>
            </View>
            <StatusBadge label="Resident" variant="primary" />
          </View>
        </AppCard>

        {/* Live Attendance Roll Call Card */}
        <AppCard
          style={[
            styles.attendanceCard,
            {
              borderLeftWidth: 4,
              borderLeftColor: isTodayMarked ? colors.success : colors.primary,
            },
          ]}
        >
          <View style={styles.bannerHeader}>
            <View style={styles.bannerTitleRow}>
              <AppIcon
                name={isTodayMarked ? 'check-circle' : 'qr'}
                size={18}
                color={isTodayMarked ? colors.success : colors.primary}
              />
              <Text style={[styles.bannerTitle, { color: colors.textPrimary }]}>
                Today's Attendance Roll Call
              </Text>
            </View>
            <StatusBadge
              label={isTodayMarked ? 'Present' : 'Pending'}
              variant={isTodayMarked ? 'success' : 'warning'}
              dot
            />
          </View>
          <Text style={[styles.bannerDesc, { color: colors.textSecondary }]}>
            {isTodayMarked
              ? `Marked at ${dashboardData?.today_attendance?.marked_at?.substring(11, 16) || '21:05'} UTC via Face Verification & 4-Point GPS Geofencing.`
              : 'Your digital roll call window is ready. Verify your face and GPS inside the hostel boundary to mark attendance.'}
          </Text>
          <AppButton
            title={isTodayMarked ? 'View Attendance History' : 'Verify Face & Mark Attendance'}
            variant={isTodayMarked ? 'outline' : 'primary'}
            onPress={() => {
              if (isTodayMarked) {
                navigation.navigate('AttendanceHistory', {});
              } else {
                navigation.navigate('AttendanceScanner', { hostelId });
              }
            }}
            style={{ marginTop: 10 }}
          />
        </AppCard>

        {/* Key Metrics */}
        <View style={styles.statsRow}>
          <StatWidget
            label="Attendance Rate"
            value={`${dashboardData?.monthly_attendance_percentage ?? 95}%`}
            subtext="Target: 85% Min"
            color={colors.primary}
            icon={<AppIcon name="activity" size={16} color={colors.primary} />}
          />
          <StatWidget
            label="Pending Fines"
            value={`₹${dashboardData?.pending_fine_amount_inr ?? 0}`}
            subtext="Razorpay Ready"
            color={
              (dashboardData?.pending_fine_amount_inr || 0) > 0
                ? colors.error
                : colors.success
            }
            icon={
              <AppIcon
                name="credit-card"
                size={16}
                color={
                  (dashboardData?.pending_fine_amount_inr || 0) > 0
                    ? colors.error
                    : colors.success
                }
              />
            }
          />
        </View>

        {/* Services Grid */}
        <SectionHeader
          title="Hostel Services"
          subtitle="Everything you need, one platform"
        />
        <View style={styles.grid}>
          {SERVICE_TILES.map((tile) => (
            <TouchableOpacity
              key={tile.title}
              activeOpacity={0.78}
              style={[
                styles.gridItem,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
              onPress={() => {
                if (tile.route === 'MessMenu') {
                  navigation.navigate('MessMenu', { hostelId });
                } else {
                  navigation.navigate(tile.route as any);
                }
              }}
            >
              <View style={[styles.tileIconWrap, { backgroundColor: `${tile.tint}1A` }]}>
                <AppIcon name={tile.icon} size={20} color={tile.tint} />
              </View>
              <Text style={[styles.gridLabel, { color: colors.textPrimary }]} numberOfLines={1}>
                {tile.title}
              </Text>
              <Text style={[styles.gridSub, { color: colors.textSecondary }]} numberOfLines={1}>
                {tile.subtitle}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <AppBottomNavigation
        items={[
          { key: 'home', label: 'Home', icon: 'home', active: true, onPress: () => {} },
          {
            key: 'scan',
            label: 'Attendance',
            icon: 'qr',
            onPress: () => navigation.navigate('AttendanceScanner', { hostelId }),
          },
          {
            key: 'mess',
            label: 'My Mess',
            icon: 'utensils',
            onPress: () => navigation.navigate('StudentMyMess'),
          },
          {
            key: 'profile',
            label: 'Profile',
            icon: 'user',
            onPress: () => navigation.navigate('Profile'),
          },
          {
            key: 'settings',
            label: 'Settings',
            icon: 'settings',
            onPress: () => navigation.navigate('Settings'),
          },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingBottom: 24,
    paddingTop: 6,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileCard: {
    marginTop: 10,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  avatarText: {
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    color: '#FFFFFF',
  },
  profileDetails: {
    flex: 1,
    paddingRight: 8,
  },
  welcomeLabel: {
    fontFamily: fontFamilies.bold,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  name: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
    marginTop: 1,
  },
  regNo: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 2,
  },
  attendanceCard: {
    marginTop: 8,
  },
  bannerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  bannerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    paddingRight: 8,
  },
  bannerTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
  },
  bannerDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  statsRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    marginTop: 4,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
  },
  gridItem: {
    width: '46%',
    margin: '2%',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  tileIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  gridLabel: {
    fontFamily: fontFamilies.bold,
    fontSize: 14,
  },
  gridSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 11,
    marginTop: 2,
  },
});
