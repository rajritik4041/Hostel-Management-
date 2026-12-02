import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { AppHeader } from '../components/Header';
import { AppCard } from '../components/Card';
import { StatusBadge } from '../components/Badge';
import { SectionHeader } from '../components/SectionHeader';
import { AppIcon } from '../components/AppIcon';
import { fontFamilies } from '../theme/typography';

export const ProfessorDashboardScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader
        title="Faculty Portal"
        subtitle="HostelOS Academic Interface"
        rightElement={
          <TouchableOpacity
            onPress={() => navigation.navigate('Settings')}
            style={[styles.iconBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
          >
            <AppIcon name="settings" size={18} color={colors.textPrimary} />
          </TouchableOpacity>
        }
      />

      <ScrollView contentContainerStyle={styles.content}>
        <AppCard>
          <View style={styles.badgeRow}>
            <Text style={[styles.name, { color: colors.textPrimary }]}>{user?.full_name}</Text>
            <StatusBadge label="Faculty" variant="primary" dot />
          </View>
          <Text style={[styles.empId, { color: colors.accent }]}>
            Employee ID: {user?.employee_id || 'EMP-2026'}
          </Text>
          <Text style={[styles.desc, { color: colors.textSecondary }]}>
            Access official hostel circulars, institutional notices, and the campus hostel directory.
          </Text>
        </AppCard>

        <SectionHeader title="Authorized Operations" subtitle="Simplifying Hostel Management" />
        <AppCard style={{ paddingVertical: 6 }}>
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('NotificationCenter')}
          >
            <View style={[styles.menuIconWrap, { backgroundColor: colors.primarySoft }]}>
              <AppIcon name="bell" size={19} color={colors.primary} />
            </View>
            <View style={styles.menuText}>
              <Text style={[styles.menuTitle, { color: colors.textPrimary }]}>
                Hostel Notices & Circulars
              </Text>
              <Text style={[styles.menuDesc, { color: colors.textSecondary }]}>
                View authorized notices and announcements
              </Text>
            </View>
            <AppIcon name="chevron-right" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('HostelList')}
          >
            <View style={[styles.menuIconWrap, { backgroundColor: colors.accentSoft }]}>
              <AppIcon name="building" size={19} color={colors.accent} />
            </View>
            <View style={styles.menuText}>
              <Text style={[styles.menuTitle, { color: colors.textPrimary }]}>
                Hostels Directory
              </Text>
              <Text style={[styles.menuDesc, { color: colors.textSecondary }]}>
                View hostel addresses and warden contacts
              </Text>
            </View>
            <AppIcon name="chevron-right" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => navigation.navigate('Profile')}
          >
            <View style={[styles.menuIconWrap, { backgroundColor: colors.successSoft }]}>
              <AppIcon name="user" size={19} color={colors.success} />
            </View>
            <View style={styles.menuText}>
              <Text style={[styles.menuTitle, { color: colors.textPrimary }]}>My Profile</Text>
              <Text style={[styles.menuDesc, { color: colors.textSecondary }]}>
                View faculty credentials and contact details
              </Text>
            </View>
            <AppIcon name="chevron-right" size={18} color={colors.textMuted} />
          </TouchableOpacity>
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
    marginBottom: 4,
  },
  name: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
  },
  empId: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    marginBottom: 8,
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
  menuText: { flex: 1, paddingRight: 8 },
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
