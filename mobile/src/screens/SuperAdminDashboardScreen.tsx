import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  Linking,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { mainApi } from '../services/api';
import { config } from '../config/constants';
import { useTheme } from '../contexts/ThemeContext';
import { AppHeader } from '../components/Header';
import { AppCard } from '../components/Card';
import { StatWidget } from '../components/StatWidget';
import { AppButton } from '../components/Button';
import { SectionHeader } from '../components/SectionHeader';
import { AppIcon, IconName } from '../components/AppIcon';
import { AppBottomNavigation } from '../components/AppBottomNavigation';
import { fontFamilies } from '../theme/typography';

export const SuperAdminDashboardScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();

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

  const operations: Array<{
    title: string;
    desc: string;
    icon: IconName;
    tint: string;
    onPress: () => void;
  }> = [
    {
      title: 'Staff & Approvals (Wardens / Assistants)',
      desc: 'Create, edit, approve, assign hostels & view audit logs',
      icon: 'shield',
      tint: colors.accent,
      onPress: () => navigation.navigate('StaffManagement'),
    },
    {
      title: 'Student Directory & 6-Photo Registration',
      desc: 'Register Student IDs, 6 face references, room transfers & dues',
      icon: 'users',
      tint: colors.accent,
      onPress: () => navigation.navigate('StudentManagement', {}),
    },
    {
      title: 'Face Photo Change Approvals',
      desc: 'Verify 6 live photos, view request history by hostel & year',
      icon: 'camera',
      tint: colors.warning,
      onPress: () => navigation.navigate('FaceChangeApprovals'),
    },
    {
      title: 'Attendance Schedules & Reports',
      desc: 'Flexible hostel timings, overrides, daily/weekly/monthly reports',
      icon: 'calendar',
      tint: colors.info,
      onPress: () => navigation.navigate('AttendanceSchedule', {}),
    },
    {
      title: 'Razorpay Payment Dashboard',
      desc: 'Live/Test status, transaction ledger, revenue & refunds',
      icon: 'credit-card',
      tint: colors.success,
      onPress: () => navigation.navigate('PaymentDashboard', {}),
    },
    {
      title: 'Hostel Management',
      desc: 'Add hostels, edit hostel names/details & set GPS boundaries',
      icon: 'building',
      tint: colors.accentPurple,
      onPress: () => navigation.navigate('HostelList'),
    },
    {
      title: 'Rooms, Occupants & Inventory',
      desc: 'Add/edit/delete rooms, view occupants & furniture inventory',
      icon: 'bed',
      tint: colors.warning,
      onPress: () => navigation.navigate('RoomList', {}),
    },
    {
      title: 'Broadcast Campus Notice',
      desc: 'Send announcements and emergency updates to all hostels',
      icon: 'bell',
      tint: colors.error,
      onPress: () => navigation.navigate('NotificationCenter'),
    },
  ];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader
        title="Super Admin Console"
        subtitle="Central Hostel Administration"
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
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.accent]} />
        }
      >
        {/* Institutional Summary */}
        <SectionHeader title="Campus Overview" subtitle="Live operational metrics" />
        <View style={styles.statsRow}>
          <StatWidget label="Hostels" value={s.total_hostels ?? 3} color={colors.accent} />
          <StatWidget label="Students" value={s.total_students ?? 0} color={colors.accent} />
          <StatWidget label="Approvals" value={s.pending_approvals ?? 0} color={colors.warning} />
        </View>

        <View style={styles.statsRow}>
          <StatWidget label="Wardens" value={s.total_wardens ?? 0} color={colors.info} />
          <StatWidget label="Assistants" value={s.total_assistants ?? 0} color={colors.accentPurple} />
          <StatWidget label="Rooms" value={s.total_rooms ?? 0} color={colors.info} />
        </View>

        <View style={styles.statsRow}>
          <StatWidget label="Present" value={s.today_present ?? 0} color={colors.success} />
          <StatWidget label="Late" value={s.today_late ?? 0} color={colors.warning} />
          <StatWidget label="Absent" value={s.today_absent ?? 0} color={colors.error} />
        </View>

        <View style={styles.statsRow}>
          <StatWidget
            label="Occupancy"
            value={`${s.occupied_beds || 0} / ${s.total_capacity || 0}`}
            subtext={`${s.available_beds || 0} Beds Free`}
            color={colors.accent}
          />
          <StatWidget
            label="Fees Collected"
            value={`₹${s.total_payments_collected_inr || 0}`}
            subtext={`Pending: ₹${s.pending_dues_inr || 0}`}
            color={colors.success}
          />
        </View>

        {/* Central Management */}
        <SectionHeader
          title="Administrative Operations"
          subtitle="Your hostel, all in one place"
        />
        <AppCard style={{ paddingVertical: 6 }}>
          {operations.map((op, index) => (
            <View key={op.title}>
              <TouchableOpacity style={styles.menuRow} activeOpacity={0.75} onPress={op.onPress}>
                <View style={[styles.menuIconWrap, { backgroundColor: `${op.tint}1A` }]}>
                  <AppIcon name={op.icon} size={19} color={op.tint} />
                </View>
                <View style={styles.menuText}>
                  <Text style={[styles.menuTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                    {op.title}
                  </Text>
                  <Text style={[styles.menuDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                    {op.desc}
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={18} color={colors.textMuted} />
              </TouchableOpacity>
              {index < operations.length - 1 ? (
                <View style={[styles.divider, { backgroundColor: colors.border }]} />
              ) : null}
            </View>
          ))}
        </AppCard>

        {/* Data Export Box */}
        <AppCard style={{ marginTop: 10 }}>
          <Text style={[styles.exportTitle, { color: colors.textPrimary }]}>
            Audit & Reporting Exports
          </Text>
          <Text style={[styles.exportDesc, { color: colors.textSecondary }]}>
            Download attendance reports with GPS geofence verification status and Asia/Kolkata timestamps.
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
            <AppButton title="Export CSV" variant="outline" size="sm" onPress={handleExportCsv} style={{ flex: 1 }} />
            <AppButton title="Export PDF" variant="outline" size="sm" onPress={handleExportPdf} style={{ flex: 1 }} />
          </View>
        </AppCard>
      </ScrollView>

      <AppBottomNavigation
        items={[
          { key: 'home', label: 'Console', icon: 'home', active: true, onPress: () => {} },
          {
            key: 'students',
            label: 'Students',
            icon: 'users',
            onPress: () => navigation.navigate('StudentManagement', {}),
          },
          {
            key: 'hostels',
            label: 'Hostels',
            icon: 'building',
            onPress: () => navigation.navigate('HostelList'),
          },
          {
            key: 'payments',
            label: 'Payments',
            icon: 'credit-card',
            onPress: () => navigation.navigate('PaymentDashboard', {}),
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
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  menuIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  menuText: {
    flex: 1,
    paddingRight: 8,
  },
  menuTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 14,
  },
  menuDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    height: 1,
    marginLeft: 52,
  },
  exportTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
  },
  exportDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 4,
    lineHeight: 18,
  },
});
