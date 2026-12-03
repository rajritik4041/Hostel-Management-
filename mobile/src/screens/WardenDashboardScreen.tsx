import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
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

export const WardenDashboardScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const { colors } = useTheme();

  const [data, setData] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [startingSession, setStartingSession] = useState(false);

  const hostelId = user?.hostel_id || 'hostel-bh1';

  const fetchDashboard = async () => {
    try {
      const res = await mainApi.get('/dashboard/warden');
      setData(res.data);
    } catch (e) {
      console.warn('Error fetching warden dashboard:', e);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchDashboard();
    setRefreshing(false);
  };

  const handleStartSession = async () => {
    setStartingSession(true);
    try {
      const res = await mainApi.post('/attendance/sessions', {
        hostel_id: hostelId,
        session_name: 'Hostel Roll Call',
        mode: 'check-in',
      });
      Alert.alert(
        'Session Started',
        `Attendance window (${res.data.start_time} – ${res.data.end_time} IST) is now active for ${hostelId}.`
      );
      await fetchDashboard();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to start attendance session');
    } finally {
      setStartingSession(false);
    }
  };

  const tools: Array<{
    title: string;
    desc: string;
    icon: IconName;
    tint: string;
    onPress: () => void;
  }> = [
    {
      title: 'Student Directory & Biometrics',
      desc: 'Register students, 6 face photos, room transfers & dues',
      icon: 'users',
      tint: colors.primary,
      onPress: () => navigation.navigate('StudentManagement', { hostelId }),
    },
    {
      title: 'Rooms, Occupants & Inventory',
      desc: 'Add/edit rooms, view occupants & inspect furniture',
      icon: 'bed',
      tint: colors.accent,
      onPress: () => navigation.navigate('RoomList', { hostelId }),
    },
    {
      title: 'Mess Management & Billing',
      desc: 'Approve bills, manage mess inspectors & deductions',
      icon: 'utensils',
      tint: colors.success,
      onPress: () => navigation.navigate('WardenMessDashboard', { hostelId }),
    },
    {
      title: 'Hostel Complaints',
      desc: `${data?.pending_complaints || 0} pending resolution`,
      icon: 'alert',
      tint: colors.warning,
      onPress: () => navigation.navigate('ComplaintsList'),
    },
    {
      title: 'Leave & Outpass Approvals',
      desc: `${data?.pending_leave_requests || 0} requests awaiting review`,
      icon: 'calendar',
      tint: colors.primaryLight,
      onPress: () => navigation.navigate('LeaveList'),
    },
    {
      title: 'Face Photo Change Approvals',
      desc: 'Verify 6 live photos for your hostel students',
      icon: 'camera',
      tint: colors.accent,
      onPress: () => navigation.navigate('FaceChangeApprovals'),
    },
    {
      title: 'Attendance Reports & Audit',
      desc: 'Audit roll calls, review flags, export attendance logs',
      icon: 'activity',
      tint: '#8B5CF6',
      onPress: () => navigation.navigate('AttendanceHistory', { hostelId }),
    },
    {
      title: 'Fine Management & Dues',
      desc: 'Impose student fines, track payments & overdue dues',
      icon: 'credit-card',
      tint: colors.error,
      onPress: () => navigation.navigate('FinesList'),
    },
  ];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader
        title="Warden Control Hub"
        subtitle={data?.hostel_name || hostelId}
        rightElement={
          <TouchableOpacity
            onPress={() => navigation.navigate('Settings')}
            style={[styles.iconBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
          >
            <AppIcon name="settings" size={18} color={colors.textPrimary} />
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
        {/* Roll Call Card */}
        <AppCard>
          <View style={styles.cardHeader}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                Flexible Roll Call Schedule
              </Text>
              <Text style={[styles.subtext, { color: colors.textSecondary }]}>
                Face Biometrics & 4-Point Geofence
              </Text>
            </View>
            <StatusBadge
              label={data?.active_attendance_session ? 'Session Active' : 'Idle'}
              variant={data?.active_attendance_session ? 'success' : 'neutral'}
              dot
            />
          </View>

          <Text style={[styles.sessionDesc, { color: colors.textSecondary }]}>
            {data?.active_attendance_session
              ? `Roll call session "${data.active_attendance_session.name}" is active using your hostel's configured schedule.`
              : 'Start roll call using your hostel’s configured schedule or customize start and closing times.'}
          </Text>

          <View style={styles.btnRow}>
            <AppButton
              title={data?.active_attendance_session ? 'Edit Schedule' : 'Set Schedule'}
              variant="outline"
              size="sm"
              onPress={() => navigation.navigate('AttendanceSchedule', { hostelId })}
              style={{ flex: 1 }}
            />
            <View style={{ width: 10 }} />
            <AppButton
              title={data?.active_attendance_session ? 'Live Report' : 'Start Roll Call'}
              size="sm"
              loading={startingSession}
              onPress={
                data?.active_attendance_session
                  ? () => navigation.navigate('AttendanceHistory', { hostelId })
                  : handleStartSession
              }
              style={{ flex: 1 }}
            />
          </View>
        </AppCard>

        {/* Live Attendance Stats */}
        <View style={styles.statsRow}>
          <StatWidget label="Present" value={data?.today_present || 0} color={colors.success} />
          <StatWidget label="Late" value={data?.today_late || 0} color={colors.warning} />
          <StatWidget label="Absent" value={data?.today_absent || 0} color={colors.error} />
        </View>

        {/* Geofence Configuration Card */}
        <AppCard>
          <View style={styles.cardHeader}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                4-Point Hostel Geofence
              </Text>
              <Text style={[styles.subtext, { color: colors.textSecondary }]}>
                {data?.geofence_configured ? 'Polygon configured & active' : 'GPS Boundary not set'}
              </Text>
            </View>
            <StatusBadge
              label={data?.geofence_configured ? 'Configured' : 'Needs Setup'}
              variant={data?.geofence_configured ? 'success' : 'danger'}
              dot
            />
          </View>
          <AppButton
            title="Configure GPS Boundary Points"
            variant="outline"
            size="sm"
            onPress={() => navigation.navigate('HostelBoundaryMap', { hostelId })}
            style={{ marginTop: 10 }}
          />
        </AppCard>

        {/* Hostel Management Tools */}
        <SectionHeader
          title="Hostel Management"
          subtitle="Manage your hostel smarter"
        />
        <AppCard style={{ paddingVertical: 6 }}>
          {tools.map((tool, index) => (
            <View key={tool.title}>
              <TouchableOpacity
                style={styles.toolItem}
                activeOpacity={0.75}
                onPress={tool.onPress}
              >
                <View style={[styles.toolIconWrap, { backgroundColor: `${tool.tint}1A` }]}>
                  <AppIcon name={tool.icon} size={19} color={tool.tint} />
                </View>
                <View style={styles.toolText}>
                  <Text style={[styles.toolTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                    {tool.title}
                  </Text>
                  <Text style={[styles.toolDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                    {tool.desc}
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={18} color={colors.textMuted} />
              </TouchableOpacity>
              {index < tools.length - 1 ? (
                <View style={[styles.divider, { backgroundColor: colors.border }]} />
              ) : null}
            </View>
          ))}
        </AppCard>
      </ScrollView>

      <AppBottomNavigation
        items={[
          { key: 'home', label: 'Overview', icon: 'home', active: true, onPress: () => {} },
          {
            key: 'students',
            label: 'Students',
            icon: 'users',
            onPress: () => navigation.navigate('StudentManagement', { hostelId }),
          },
          {
            key: 'rooms',
            label: 'Rooms',
            icon: 'bed',
            onPress: () => navigation.navigate('RoomList', { hostelId }),
          },
          {
            key: 'reports',
            label: 'Attendance',
            icon: 'activity',
            onPress: () => navigation.navigate('AttendanceHistory', { hostelId }),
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
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  cardTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
  },
  subtext: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 2,
  },
  sessionDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    marginVertical: 10,
  },
  btnRow: {
    flexDirection: 'row',
  },
  statsRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    marginVertical: 4,
  },
  toolItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  toolIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  toolText: {
    flex: 1,
    paddingRight: 8,
  },
  toolTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 14,
  },
  toolDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    height: 1,
    marginLeft: 52,
  },
});
