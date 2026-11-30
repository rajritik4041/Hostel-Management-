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
      const todayStr = new Date().toISOString().split('T')[0];
      const res = await mainApi.post('/attendance/sessions', {
        hostel_id: hostelId,
        session_name: 'Night Attendance Roll Call',
        date: todayStr,
        start_time: '20:00',
        end_time: '22:30',
        late_time: '21:30',
        qr_expiry_seconds: 45,
        mode: 'check-in',
      });
      Alert.alert('Session Started', 'Attendance session is now live. Tap "Show Dynamic QR" to project to students.');
      await fetchDashboard();
      navigation.navigate('AttendanceQRGenerator', { sessionId: res.data.id, hostelId });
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
              <Text style={styles.cardTitle}>Fixed Roll Call Window</Text>
              <Text style={styles.subtext}>Face Biometrics & 4-Point Geofence</Text>
            </View>
            <Badge
              label={data?.active_attendance_session ? 'Window Open' : 'Window Closed'}
              variant={data?.active_attendance_session ? 'success' : 'neutral'}
            />
          </View>

          {data?.active_attendance_session ? (
            <>
              <Text style={styles.sessionDesc}>
                Active Roll Call Window is scheduled from 20:00 to 22:30. Students are strictly verified via Live Face Capture matched against their 6 signup reference photos and 4-point GPS geofence.
              </Text>
              <Button
                title="View Live Attendance Report"
                onPress={() => navigation.navigate('AttendanceHistory', {})}
              />
            </>
          ) : (
            <>
              <Text style={styles.sessionDesc}>
                No roll call session is active right now. Starting a session opens the fixed check-in window (20:00 – 22:30) for hostel residents.
              </Text>
              <Button
                title="Open Fixed Roll Call Window"
                onPress={handleStartSession}
                loading={startingSession}
              />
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
            onPress={() => navigation.navigate('RoomList', { hostelId })}
          >
            <Text style={styles.toolIcon}>🛏️</Text>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>Rooms & Furniture Inventory</Text>
              <Text style={styles.toolDesc}>Inspect individual room inventory (Fans, Chairs, Tables, Beds)</Text>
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
    paddingBottom: 24,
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
