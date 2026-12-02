import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Image } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { StatWidget } from '../components/StatWidget';
import { colors } from '../theme/colors';

export const StudentDashboardScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();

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

  return (
    <View style={styles.container}>
      <Header
        title="Student Portal"
        subtitle={dashboardData?.hostel_id || 'Hostel Resident'}
        rightAction={{
          label: 'Settings',
          onPress: () => navigation.navigate('Settings'),
        }}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
      >
        {/* Profile Card */}
        <Card style={styles.profileCard}>
          <View style={styles.profileRow}>
            <View style={styles.avatar}>
              {user?.profile_photo_url ? (
                <Image source={{ uri: user.profile_photo_url }} style={styles.avatarImage} />
              ) : (
                <Text style={styles.avatarText}>{user?.full_name?.charAt(0) || 'S'}</Text>
              )}
            </View>
            <View style={styles.profileDetails}>
              <Text style={styles.name}>{user?.full_name}</Text>
              <Text style={styles.regNo}>Reg: {user?.registration_number || 'REG2026'}</Text>
              <Text style={styles.hostelInfo}>
                Room {user?.room_number || '101'} &bull; {user?.hostel_id || 'Kaveri Boys Hostel'}
              </Text>
            </View>
            <Badge label="Resident" variant="primary" />
          </View>
        </Card>

        {/* Live Attendance Action Banner */}
        <Card style={styles.attendanceBanner}>
          <View style={styles.bannerHeader}>
            <Text style={styles.bannerTitle}>Today's Attendance Roll Call</Text>
            <Badge
              label={isTodayMarked ? 'Present' : 'Pending'}
              variant={isTodayMarked ? 'success' : 'warning'}
            />
          </View>
          <Text style={styles.bannerDesc}>
            {isTodayMarked
              ? `Marked at ${dashboardData?.today_attendance?.marked_at?.substring(11, 16) || '21:05'} UTC via Face Verification & 4-Point GPS Geofencing.`
              : 'Admin-fixed roll call window is scheduled. Verify your face and GPS within the hostel boundary to record attendance.'}
          </Text>
          <Button
            title={isTodayMarked ? 'View Attendance History' : 'Verify Face & Mark Attendance'}
            variant={isTodayMarked ? 'outline' : 'primary'}
            onPress={() => {
              if (isTodayMarked) {
                navigation.navigate('AttendanceHistory', {});
              } else {
                navigation.navigate('AttendanceScanner', { hostelId: user?.hostel_id || 'hostel-bh1' });
              }
            }}
            style={styles.actionBtn}
          />
        </Card>

        {/* Key Metrics */}
        <View style={styles.statsRow}>
          <StatWidget
            label="Attendance Rate"
            value={`${dashboardData?.monthly_attendance_percentage || 95}%`}
            subtext="Target: 85% Min"
            color={colors.primary}
          />
          <StatWidget
            label="Pending Fines"
            value={`₹${dashboardData?.pending_fine_amount_inr || 0}`}
            subtext="Razorpay Settlement"
            color={dashboardData?.pending_fine_amount_inr > 0 ? colors.error : colors.success}
          />
        </View>

        {/* Services Grid */}
        <Text style={styles.sectionTitle}>Hostel Services</Text>
        <View style={styles.grid}>
          <TouchableOpacity style={styles.gridItem} onPress={() => navigation.navigate('FinesList')}>
            <Text style={styles.gridIcon}>💳</Text>
            <Text style={styles.gridLabel}>Fines & Dues</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.gridItem} onPress={() => navigation.navigate('LeaveList')}>
            <Text style={styles.gridIcon}>📝</Text>
            <Text style={styles.gridLabel}>Outpass / Leave</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.gridItem} onPress={() => navigation.navigate('ComplaintsList')}>
            <Text style={styles.gridIcon}>🔧</Text>
            <Text style={styles.gridLabel}>Complaints</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.gridItem} onPress={() => navigation.navigate('StudentMyMess')}>
            <Text style={styles.gridIcon}>🍽️</Text>
            <Text style={styles.gridLabel}>My Mess</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.gridItem} onPress={() => navigation.navigate('MessMenu', { hostelId: user?.hostel_id || 'hostel-bh1' })}>
            <Text style={styles.gridIcon}>🍲</Text>
            <Text style={styles.gridLabel}>Mess Menu</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.gridItem} onPress={() => navigation.navigate('FaceEnrollment')}>
            <Text style={styles.gridIcon}>📸</Text>
            <Text style={styles.gridLabel}>Identity Verification</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.gridItem} onPress={() => navigation.navigate('NotificationCenter')}>
            <Text style={styles.gridIcon}>🔔</Text>
            <Text style={styles.gridLabel}>Notices</Text>
          </TouchableOpacity>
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
    paddingBottom: 56,
  },
  profileCard: {
    marginTop: 12,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primary,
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
    fontSize: 20,
    fontWeight: '800',
    color: colors.textInverse,
  },
  profileDetails: {
    flex: 1,
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  regNo: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  hostelInfo: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  attendanceBanner: {
    backgroundColor: colors.surface,
    borderLeftWidth: 4,
    borderLeftColor: colors.primary,
  },
  bannerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  bannerDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: 12,
  },
  actionBtn: {
    marginTop: 4,
  },
  statsRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
  },
  gridItem: {
    width: '30%',
    margin: '1.6%',
    backgroundColor: colors.surface,
    paddingVertical: 18,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridIcon: {
    fontSize: 26,
    marginBottom: 6,
  },
  gridLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textPrimary,
    textAlign: 'center',
  },
});
