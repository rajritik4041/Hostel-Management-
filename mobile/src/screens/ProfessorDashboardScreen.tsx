import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { colors } from '../theme/colors';

export const ProfessorDashboardScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();

  return (
    <View style={styles.container}>
      <Header
        title="Faculty Portal"
        subtitle="HostelOS Academic Interface"
        rightAction={{
          label: 'Settings',
          onPress: () => navigation.navigate('Settings'),
        }}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <Card>
          <View style={styles.badgeRow}>
            <Text style={styles.name}>{user?.full_name}</Text>
            <Badge label="Faculty" variant="primary" />
          </View>
          <Text style={styles.empId}>Employee ID: {user?.employee_id || 'EMP-2026'}</Text>
          <Text style={styles.desc}>
            Access official hostel circulars, institutional notices, and campus directory.
          </Text>
        </Card>

        <Text style={styles.sectionTitle}>Authorized Operations</Text>
        <Card>
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('NotificationCenter')}
          >
            <Text style={styles.menuIcon}>📢</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Hostel Notices & Circulars</Text>
              <Text style={styles.menuDesc}>View authorized notices and announcements</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('HostelList')}
          >
            <Text style={styles.menuIcon}>🏢</Text>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Hostels Directory</Text>
              <Text style={styles.menuDesc}>View hostel addresses and warden contacts</Text>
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
    paddingBottom: 24,
    paddingTop: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  empId: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: 8,
  },
  desc: {
    fontSize: 13,
    color: colors.textMuted,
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
