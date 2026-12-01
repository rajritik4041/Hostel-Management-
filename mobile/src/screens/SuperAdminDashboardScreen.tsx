import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Alert, Linking } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { mainApi } from '../services/api';
import { config } from '../config/constants';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { StatWidget } from '../components/StatWidget';
import { Button } from '../components/Button';
import { colors } from '../theme/colors';

export const SuperAdminDashboardScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [data, setData] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchDashboard = async () => {
    try {
      const res = await mainApi.get('/dashboard/super-admin');
      setData(res.data);
    } catch (e) {
      console.warn('Error fetching super admin dashboard:', e);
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

  const handleExportCsv = async () => {
    const url = `${config.apiBaseUrl}/dashboard/export/attendance.csv`;
    Linking.openURL(url).catch(() => Alert.alert('CSV Export', `Download URL: ${url}`));
  };

  const handleExportPdf = async () => {
    const url = `${config.apiBaseUrl}/attendance/reports/export.pdf?period=monthly`;
    Linking.openURL(url).catch(() => Alert.alert('PDF Export', `Download URL: ${url}`));
  };

  const s = data?.summary || {};

  return (
    <View style={styles.container}>
      <Header
        title="Super Admin Dashboard"
        subtitle="Central Hostel Administration"
        rightAction={{
          label: 'Settings',
          onPress: () => navigation.navigate('Settings'),
        }}
      />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 56 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
      >
        {/* Institutional Summary */}
        <View style={styles.statsRow}>
          <StatWidget label="Hostels" value={s.total_hostels ?? 3} color={colors.primary} />
          <StatWidget label="Students" value={s.total_students ?? 0} color={colors.accentTeal} />
          <StatWidget label="Pending Approvals" value={s.pending_approvals ?? 0} color={colors.warning} />
        </View>

        <View style={styles.statsRow}>
          <StatWidget label="Wardens" value={s.total_wardens ?? 0} color={colors.navy} />
          <StatWidget label="Assistants" value={s.total_assistants ?? 0} color={colors.accentPurple} />
          <StatWidget label="Rooms" value={s.total_rooms ?? 0} color={colors.info} />
        </View>

        <View style={styles.statsRow}>
          <StatWidget label="Present Today" value={s.today_present ?? 0} color={colors.success} />
          <StatWidget label="Late Today" value={s.today_late ?? 0} color={colors.warning} />
          <StatWidget label="Absent Today" value={s.today_absent ?? 0} color={colors.error} />
        </View>

        <View style={styles.statsRow}>
          <StatWidget
            label="Occupancy"
            value={`${s.occupied_beds || 0} / ${s.total_capacity || 0}`}
            subtext={`${s.available_beds || 0} Beds Free`}
            color={colors.primary}
          />
          <StatWidget
            label="Fees Collected"
            value={`₹${s.total_payments_collected_inr || 0}`}
            subtext={`Pending: ₹${s.pending_dues_inr || 0}`}
            color={colors.success}
          />
        </View>

        {/* Central Management Navigation Cards */}
        <Text style={styles.sectionTitle}>Administrative Operations</Text>
        <Card>
          <TouchableOpacity style={styles.menuRow} onPress={() => navigation.navigate('StaffManagement')}>
            <Text style={styles.menuIcon}>🛡️</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Staff & Approvals (Wardens / Assistants)</Text>
              <Text style={styles.menuDesc}>Create, edit, approve, delete, assign hostels & view audit logs</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity style={styles.menuRow} onPress={() => navigation.navigate('StudentManagement', {})}>
            <Text style={styles.menuIcon}>🎓</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Student Directory & 6-Photo Registration</Text>
              <Text style={styles.menuDesc}>Register Student IDs, 6 face references, room transfers & dues</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity style={styles.menuRow} onPress={() => navigation.navigate('AttendanceSchedule', {})}>
            <Text style={styles.menuIcon}>⏰</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Attendance Schedules & Reports</Text>
              <Text style={styles.menuDesc}>Flexible hostel timings, overrides, daily/weekly/monthly reports</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity style={styles.menuRow} onPress={() => navigation.navigate('PaymentDashboard', {})}>
            <Text style={styles.menuIcon}>💳</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Razorpay Payment Dashboard</Text>
              <Text style={styles.menuDesc}>Live/Test status, transaction ledger, revenue & refunds</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity style={styles.menuRow} onPress={() => navigation.navigate('HostelList')}>
            <Text style={styles.menuIcon}>🏢</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Hostel Management</Text>
              <Text style={styles.menuDesc}>Manage Kaveri (Boys), Ganga (Girls), Yamuna (PG) independently</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity style={styles.menuRow} onPress={() => navigation.navigate('RoomList', {})}>
            <Text style={styles.menuIcon}>🛏️</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Rooms, Occupants & Inventory</Text>
              <Text style={styles.menuDesc}>Add/edit/delete rooms, view occupants & furniture inventory</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity style={styles.menuRow} onPress={() => navigation.navigate('NotificationCenter')}>
            <Text style={styles.menuIcon}>📢</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Broadcast Campus Notice</Text>
              <Text style={styles.menuDesc}>Send announcements and emergency updates to all hostels</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>
        </Card>

        {/* Data Export Box */}
        <Card style={styles.exportCard}>
          <Text style={styles.exportTitle}>Audit & Reporting Exports</Text>
          <Text style={styles.exportDesc}>
            Download attendance reports with GPS geofence verification status and Asia/Kolkata timestamps.
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Export CSV" variant="outline" onPress={handleExportCsv} style={{ flex: 1 }} />
            <Button title="Export PDF" variant="outline" onPress={handleExportPdf} style={{ flex: 1 }} />
          </View>
        </Card>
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
    paddingTop: 8,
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
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  menuIcon: {
    fontSize: 24,
    marginRight: 12,
  },
  menuText: {
    flex: 1,
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  menuDesc: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  arrow: {
    fontSize: 20,
    color: colors.textMuted,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
  exportCard: {
    marginTop: 12,
  },
  exportTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  exportDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: 12,
  },
});
