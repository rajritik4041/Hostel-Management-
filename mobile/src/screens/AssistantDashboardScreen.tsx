import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { mainApi } from '../services/api';
import { AppHeader } from '../components/Header';
import { AppCard } from '../components/Card';
import { StatusBadge } from '../components/Badge';
import { SectionHeader } from '../components/SectionHeader';
import { AppIcon, IconName } from '../components/AppIcon';
import { fontFamilies } from '../theme/typography';

export const AssistantDashboardScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const { colors } = useTheme();
  const [data, setData] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);

  const hostelId = user?.hostel_id || 'hostel-bh1';

  const fetchDashboard = async () => {
    try {
      const res = await mainApi.get('/dashboard/warden');
      setData(res.data);
    } catch (e) {
      console.warn('Error fetching assistant dashboard:', e);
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

  const ops: Array<{
    visible: boolean;
    title: string;
    desc: string;
    icon: IconName;
    tint: string;
    onPress: () => void;
  }> = [
    {
      visible: Boolean(
        user?.permissions?.includes('set_attendance_schedule') ||
          user?.permissions?.includes('manage_attendance')
      ),
      title: 'Attendance Schedule & Reports',
      desc: 'Configure roll call timings & view hostel reports',
      icon: 'calendar',
      tint: colors.primary,
      onPress: () => navigation.navigate('AttendanceSchedule', { hostelId }),
    },
    {
      visible: Boolean(user?.permissions?.includes('view_students')),
      title: 'Student Directory',
      desc: 'View assigned hostel students & profiles',
      icon: 'users',
      tint: colors.accent,
      onPress: () => navigation.navigate('StudentManagement', { hostelId }),
    },
    {
      visible: true,
      title: 'Room & Furniture Inspection',
      desc: 'Record conditions of fans, tables, chairs, and cupboards',
      icon: 'bed',
      tint: colors.primaryLight,
      onPress: () => navigation.navigate('RoomList', { hostelId }),
    },
    {
      visible: true,
      title: 'Roll Call Records',
      desc: 'Verify student check-in timestamps and GPS accuracy',
      icon: 'activity',
      tint: colors.success,
      onPress: () => navigation.navigate('AttendanceHistory', { hostelId }),
    },
    {
      visible: true,
      title: 'Fine Management',
      desc: 'Impose fines and view hostel payment status',
      icon: 'credit-card',
      tint: colors.error,
      onPress: () => navigation.navigate('FinesList'),
    },
    {
      visible: true,
      title: 'Notices & Circulars',
      desc: 'View and manage hostel announcements',
      icon: 'bell',
      tint: colors.warning,
      onPress: () => navigation.navigate('NotificationCenter'),
    },
  ];

  const visibleOps = ops.filter((o) => o.visible);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader
        title="Assistant Warden"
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
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
        }
      >
        <AppCard>
          <View style={styles.badgeRow}>
            <Text style={[styles.welcomeText, { color: colors.textPrimary }]}>
              Welcome, {user?.full_name}
            </Text>
            <StatusBadge label="Assistant" variant="info" dot />
          </View>
          <Text style={[styles.desc, { color: colors.textSecondary }]}>
            Assigned to {data?.hostel_name || hostelId}. Inspect rooms, update inventory conditions, and assist during roll call sessions.
          </Text>
        </AppCard>

        <SectionHeader title="Delegated Operations" subtitle="Stay connected. Stay organized." />
        <AppCard style={{ paddingVertical: 6 }}>
          {visibleOps.map((op, index) => (
            <View key={op.title}>
              <TouchableOpacity style={styles.menuRow} activeOpacity={0.75} onPress={op.onPress}>
                <View style={[styles.menuIconWrap, { backgroundColor: `${op.tint}1A` }]}>
                  <AppIcon name={op.icon} size={19} color={op.tint} />
                </View>
                <View style={styles.menuText}>
                  <Text style={[styles.menuTitle, { color: colors.textPrimary }]}>{op.title}</Text>
                  <Text style={[styles.menuDesc, { color: colors.textSecondary }]}>{op.desc}</Text>
                </View>
                <AppIcon name="chevron-right" size={18} color={colors.textMuted} />
              </TouchableOpacity>
              {index < visibleOps.length - 1 ? (
                <View style={[styles.divider, { backgroundColor: colors.border }]} />
              ) : null}
            </View>
          ))}
        </AppCard>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: 24, paddingTop: 8 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  welcomeText: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
    flex: 1,
    paddingRight: 8,
  },
  desc: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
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
});
