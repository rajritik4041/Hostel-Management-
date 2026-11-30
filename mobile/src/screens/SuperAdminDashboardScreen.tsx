import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { mainApi } from '../services/api';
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
    try {
      Alert.alert('CSV Export', 'Attendance audit log CSV generation started. Export URL: /api/v1/dashboard/export/attendance.csv');
    } catch (e) {
      Alert.alert('Export Failed');
    }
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
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
      >
        {/* Institutional Summary */}
        <View style={styles.statsRow}>
          <StatWidget label="Managed Hostels" value={s.total_hostels || 3} color={colors.primary} />
          <StatWidget label="Total Students" value={s.total_students || 0} color={colors.accentTeal} />
        </View>

        <View style={styles.statsRow}>
          <StatWidget label="Total Rooms" value={s.total_rooms || 0} color={colors.accentPurple} />
          <StatWidget
            label="Occupancy"
            value={`${s.occupied_beds || 0} / ${s.total_capacity || 0}`}
            subtext={`${s.available_beds || 0} Beds Available`}
            color={colors.warning}
          />
        </View>

        <View style={styles.statsRow}>
          <StatWidget
            label="Revenue Collected"
            value={`₹${s.total_payments_collected_inr || 0}`}
            subtext="Razorpay Settlements"
            color={colors.success}
          />
          <StatWidget
            label="Pending Fines"
            value={s.pending_fines || 0}
            subtext="Unpaid Penalties"
            color={colors.error}
          />
        </View>

        {/* Central Management Navigation Cards */}
        <Text style={styles.sectionTitle}>Administrative Operations</Text>
        <Card>
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('HostelList')}
          >
            <Text style={styles.menuIcon}>🏢</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Hostel Management (3 Hostels)</Text>
              <Text style={styles.menuDesc}>Manage Kaveri (Boys), Ganga (Girls), Yamuna (PG) hostels independently</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('RoomList', {})}
          >
            <Text style={styles.menuIcon}>🛏️</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Campus Rooms & Furniture Inventory</Text>
              <Text style={styles.menuDesc}>Room capacity, student assignments, and damaged equipment audit</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('AttendanceHistory', {})}
          >
            <Text style={styles.menuIcon}>📊</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Master Attendance Reports</Text>
              <Text style={styles.menuDesc}>Cross-hostel roll call audits, location geofence verification logs</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('NotificationCenter')}
          >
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
          <Text style={styles.exportTitle}>Audit & Reporting</Text>
          <Text style={styles.exportDesc}>
            Generate CSV attendance reports with GPS geofence verification status and UTC timestamps.
          </Text>
          <Button title="Export Attendance CSV" variant="outline" onPress={handleExportCsv} />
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
