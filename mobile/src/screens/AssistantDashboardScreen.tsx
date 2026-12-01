import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { colors } from '../theme/colors';

export const AssistantDashboardScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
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

  return (
    <View style={styles.container}>
      <Header
        title="Assistant Warden Portal"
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
        <Card>
          <View style={styles.badgeRow}>
            <Text style={styles.welcomeText}>Welcome, {user?.full_name}</Text>
            <Badge label="Assistant" variant="info" />
          </View>
          <Text style={styles.desc}>
            Assigned to {data?.hostel_name || hostelId}. You can inspect rooms, update inventory conditions, and assist during roll call sessions.
          </Text>
        </Card>

        <Text style={styles.sectionTitle}>Delegated Operations</Text>
        <Card>
          {(user?.permissions?.includes('set_attendance_schedule') || user?.permissions?.includes('manage_attendance')) && (
            <>
              <TouchableOpacity
                style={styles.menuRow}
                onPress={() => navigation.navigate('AttendanceSchedule', { hostelId })}
              >
                <Text style={styles.menuIcon}>⏰</Text>
                <View style={styles.menuText}>
                  <Text style={styles.menuTitle}>Attendance Schedule & Reports</Text>
                  <Text style={styles.menuDesc}>Configure roll call timings & view hostel reports</Text>
                </View>
                <Text style={styles.arrow}>›</Text>
              </TouchableOpacity>
              <View style={styles.divider} />
            </>
          )}

          {user?.permissions?.includes('view_students') && (
            <>
              <TouchableOpacity
                style={styles.menuRow}
                onPress={() => navigation.navigate('StudentManagement', { hostelId })}
              >
                <Text style={styles.menuIcon}>🎓</Text>
                <View style={styles.menuText}>
                  <Text style={styles.menuTitle}>Student Directory</Text>
                  <Text style={styles.menuDesc}>View assigned hostel students & profiles</Text>
                </View>
                <Text style={styles.arrow}>›</Text>
              </TouchableOpacity>
              <View style={styles.divider} />
            </>
          )}

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('RoomList', { hostelId })}
          >
            <Text style={styles.menuIcon}>🛏️</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Room & Furniture Inspection</Text>
              <Text style={styles.menuDesc}>Record conditions of fans, tables, chairs, and cupboards</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('AttendanceHistory', { hostelId })}
          >
            <Text style={styles.menuIcon}>📋</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Roll Call Records</Text>
              <Text style={styles.menuDesc}>Verify student check-in timestamps and GPS accuracy</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('FinesList')}
          >
            <Text style={styles.menuIcon}>💳</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Fine Management</Text>
              <Text style={styles.menuDesc}>Impose fines and view hostel payment status</Text>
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
              <Text style={styles.menuTitle}>Hostel Notices & Circulars</Text>
              <Text style={styles.menuDesc}>Create and publish hostel notices</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('MessMenu', { hostelId })}
          >
            <Text style={styles.menuIcon}>🍲</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Mess Menu</Text>
              <Text style={styles.menuDesc}>View or update hostel weekly mess schedule</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('ComplaintsList')}
          >
            <Text style={styles.menuIcon}>🔧</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Assigned Maintenance Complaints</Text>
              <Text style={styles.menuDesc}>Update resolution progress and notes</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>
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
    paddingBottom: 56,
    paddingTop: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  welcomeText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  desc: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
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
    fontSize: 14,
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
});
