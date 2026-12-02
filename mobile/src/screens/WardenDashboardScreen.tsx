import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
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

export const WardenDashboardScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();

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

  return (
    <View style={styles.container}>
      <Header
        title="Warden Control Hub"
        subtitle={data?.hostel_name || hostelId}
        rightAction={{
          label: 'Settings',
          onPress: () => navigation.navigate('Settings'),
        }}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
      >
        {/* Attendance Session Control Box */}
        <Card style={styles.sessionCard}>
          <View style={styles.cardHeader}>
            <View>
              <Text style={styles.cardTitle}>Flexible Roll Call Schedule</Text>
              <Text style={styles.subtext}>Face Biometrics & 4-Point Geofence</Text>
            </View>
            <Badge
              label={data?.active_attendance_session ? 'Session Active' : 'Idle'}
              variant={data?.active_attendance_session ? 'success' : 'neutral'}
            />
          </View>

          {data?.active_attendance_session ? (
            <>
              <Text style={styles.sessionDesc}>
                Roll call session "{data.active_attendance_session.name}" is active using your hostel's configured schedule.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button
                  title="Edit Schedule"
                  variant="outline"
                  onPress={() => navigation.navigate('AttendanceSchedule', { hostelId })}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Live Report"
                  onPress={() => navigation.navigate('AttendanceHistory', { hostelId })}
                  style={{ flex: 1 }}
                />
              </View>
            </>
          ) : (
            <>
              <Text style={styles.sessionDesc}>
                Start roll call using your hostel's configured schedule or customize start/closing times (including overnight windows).
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button
                  title="Set Schedule"
                  variant="outline"
                  onPress={() => navigation.navigate('AttendanceSchedule', { hostelId })}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Start Roll Call"
                  onPress={handleStartSession}
                  loading={startingSession}
                  style={{ flex: 1 }}
                />
              </View>
            </>
          )}
        </Card>

        {/* Live Attendance Stats */}
        <View style={styles.statsRow}>
          <StatWidget label="Present Today" value={data?.today_present || 0} color={colors.success} />
          <StatWidget label="Late Arrivals" value={data?.today_late || 0} color={colors.warning} />
          <StatWidget label="Absent / Pending" value={data?.today_absent || 0} color={colors.error} />
        </View>

        {/* Geofence Configuration Card */}
        <Card style={styles.geofenceCard}>
          <View style={styles.cardHeader}>
            <View>
              <Text style={styles.cardTitle}>4-Point Hostel Geofence</Text>
              <Text style={styles.subtext}>
                {data?.geofence_configured ? 'Polygon configured & active' : 'GPS Boundary not set'}
              </Text>
            </View>
            <Badge
              label={data?.geofence_configured ? 'Configured' : 'Needs Setup'}
              variant={data?.geofence_configured ? 'success' : 'danger'}
            />
          </View>
          <Button
            title="Configure GPS Boundary Points"
            variant="outline"
            onPress={() => navigation.navigate('HostelBoundaryMap', { hostelId })}
            style={styles.outlineBtn}
          />
        </Card>

        {/* Warden Quick Tools */}
        <Text style={styles.sectionTitle}>Hostel Management</Text>
        <View style={styles.toolsList}>
          <TouchableOpacity
            style={styles.toolItem}
            onPress={() => navigation.navigate('StudentManagement', { hostelId })}
          >
            <Text style={styles.toolIcon}>🎓</Text>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>Student Directory & Biometrics</Text>
              <Text style={styles.toolDesc}>Register students, 6 face photos, room transfers & dues</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolItem}
            onPress={() => navigation.navigate('RoomList', { hostelId })}
          >
            <Text style={styles.toolIcon}>🛏️</Text>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>Rooms, Occupants & Inventory</Text>
              <Text style={styles.toolDesc}>Add/edit/delete rooms, view occupants & inspect furniture</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolItem}
            onPress={() => navigation.navigate('WardenMessDashboard', { hostelId })}
          >
            <Text style={styles.toolIcon}>🍽️</Text>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>Mess Management & Billing</Text>
              <Text style={styles.toolDesc}>Approve bills, manage mess inspectors, deductions & collections</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolItem}
            onPress={() => navigation.navigate('ComplaintsList')}
          >
            <Text style={styles.toolIcon}>🔧</Text>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>Hostel Complaints</Text>
              <Text style={styles.toolDesc}>{data?.pending_complaints || 0} pending resolution</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolItem}
            onPress={() => navigation.navigate('LeaveList')}
          >
            <Text style={styles.toolIcon}>📋</Text>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>Leave & Outpass Approvals</Text>
              <Text style={styles.toolDesc}>{data?.pending_leave_requests || 0} requests awaiting review</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolItem}
            onPress={() => navigation.navigate('AttendanceHistory', { hostelId })}
          >
            <Text style={styles.toolIcon}>📊</Text>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>Attendance Reports & Manual Correction</Text>
              <Text style={styles.toolDesc}>Audit roll calls, review flags, export attendance logs</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolItem}
            onPress={() => navigation.navigate('FinesList')}
          >
            <Text style={styles.toolIcon}>💳</Text>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>Fine Management & Dues</Text>
              <Text style={styles.toolDesc}>Impose student fines, track payments & overdue dues</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolItem}
            onPress={() => navigation.navigate('NotificationCenter')}
          >
            <Text style={styles.toolIcon}>📢</Text>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>Hostel Notices & Circulars</Text>
              <Text style={styles.toolDesc}>Publish notices & announcements for hostel students</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolItem}
            onPress={() => navigation.navigate('MessMenu', { hostelId })}
          >
            <Text style={styles.toolIcon}>🍲</Text>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>Weekly Mess Schedule</Text>
              <Text style={styles.toolDesc}>Update breakfast, lunch, and dinner menus</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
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
  sessionCard: {
    marginTop: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  sessionDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: 12,
  },
  statsRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
  },
  geofenceCard: {
    backgroundColor: colors.surface,
  },
  subtext: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  outlineBtn: {
    marginTop: 10,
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
  toolsList: {
    paddingHorizontal: 16,
  },
  toolItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  toolIcon: {
    fontSize: 24,
    marginRight: 12,
  },
  toolText: {
    flex: 1,
  },
  toolTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  toolDesc: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  arrow: {
    fontSize: 20,
    color: colors.textMuted,
    marginLeft: 8,
  },
});
