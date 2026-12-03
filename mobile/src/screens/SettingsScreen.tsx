import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  TouchableOpacity,
  Modal,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useTheme, ThemeMode } from '../contexts/ThemeContext';
import { config } from '../config/constants';
import { authApi, mainApi } from '../services/api';
import { AppHeader } from '../components/Header';
import { AppCard } from '../components/Card';
import { AppButton } from '../components/Button';
import { AppInput } from '../components/Input';
import { StatusBadge } from '../components/Badge';
import { SectionHeader } from '../components/SectionHeader';
import { SettingsItem } from '../components/SettingsItem';
import { HostelOSLogo } from '../components/HostelOSLogo';
import { AppIcon, IconName } from '../components/AppIcon';
import { fontFamilies } from '../theme/typography';

type ServiceStatus = 'checking' | 'operational' | 'unavailable';

const THEME_OPTIONS: Array<{ mode: ThemeMode; label: string; desc: string; icon: IconName }> = [
  { mode: 'system', label: 'System Auto', desc: 'Follows Android', icon: 'smartphone' },
  { mode: 'light', label: 'Light', desc: 'Crisp daylight', icon: 'sun' },
  { mode: 'dark', label: 'Dark', desc: 'Midnight slate', icon: 'moon' },
];

export const SettingsScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, logout, setPassword } = useAuth();
  const { themeMode, setThemeMode, colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  const [authStatus, setAuthStatus] = useState<ServiceStatus>('checking');
  const [attendanceStatus, setAttendanceStatus] = useState<ServiceStatus>('checking');
  const [dbStatus, setDbStatus] = useState<ServiceStatus>('checking');
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [lastChecked, setLastChecked] = useState<string>('Checking now...');
  const [checking, setChecking] = useState(false);

  const [infoModal, setInfoModal] = useState<{ title: string; body: string } | null>(null);

  const checkSystemStatus = useCallback(async () => {
    setChecking(true);
    setAuthStatus('checking');
    setAttendanceStatus('checking');
    setDbStatus('checking');

    // Check Authentication Service health without exposing internal endpoints
    try {
      const authOrigin = config.authBaseUrl.replace(/\/auth$/, '');
      const authRes = await authApi.get('/health', { baseURL: authOrigin, timeout: 15000 });
      const ok = authRes.status >= 200 && authRes.status < 300;
      setAuthStatus(ok ? 'operational' : 'unavailable');
    } catch {
      setAuthStatus('unavailable');
    }

    // Check Attendance / Main Backend & Database health
    try {
      const apiOrigin = config.apiBaseUrl.replace(/\/api\/v1$/, '');
      const beRes = await mainApi.get('/health', { baseURL: apiOrigin, timeout: 15000 });
      const ok = beRes.status >= 200 && beRes.status < 300;
      setAttendanceStatus(ok ? 'operational' : 'unavailable');

      const dbField = beRes.data?.database ?? beRes.data?.db ?? beRes.data?.status;
      if (typeof dbField === 'string') {
        const norm = dbField.toLowerCase();
        setDbStatus(
          norm === 'connected' || norm === 'healthy' || norm === 'ok' || norm === 'online'
            ? 'operational'
            : 'unavailable'
        );
      } else {
        setDbStatus(ok ? 'operational' : 'unavailable');
      }
    } catch {
      setAttendanceStatus('unavailable');
      setDbStatus('unavailable');
    }

    setLastChecked(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    setChecking(false);
  }, []);

  useEffect(() => {
    checkSystemStatus();
  }, [checkSystemStatus]);

  const overallStatus: ServiceStatus =
    authStatus === 'checking' || attendanceStatus === 'checking' || dbStatus === 'checking'
      ? 'checking'
      : authStatus === 'operational' && attendanceStatus === 'operational' && dbStatus === 'operational'
      ? 'operational'
      : 'unavailable';

  const statusBadgeProps = (status: ServiceStatus) => {
    if (status === 'operational') return { label: 'Operational', variant: 'success' as const };
    if (status === 'checking') return { label: 'Checking', variant: 'warning' as const };
    return { label: 'Service Unavailable', variant: 'danger' as const };
  };

  const handleLogout = () => {
    Alert.alert('Sign Out of HostelOS', 'Are you sure you want to log out of your account?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: async () => {
          await logout();
          navigation.replace('Login');
        },
      },
    ]);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader
        title="Settings"
        subtitle="Preferences, Account & System Health"
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) + 20 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* A. Account Settings */}
        <SectionHeader title="Account Settings" subtitle="Manage your identity & security" />
        <AppCard style={styles.cardPad}>
          <SettingsItem
            icon="user"
            title="My Profile"
            subtitle={user?.full_name ? `${user.full_name} • ${user.email}` : 'View your resident or staff profile'}
            onPress={() => navigation.navigate('Profile')}
          />
          <SettingsItem
            icon="file-text"
            iconColor={colors.accent}
            iconBg={colors.accentSoft}
            title="Edit Profile"
            subtitle="Review hostel, room & contact information"
            onPress={() => navigation.navigate('Profile')}
          />
          <SettingsItem
            icon="lock"
            iconColor={colors.accent}
            iconBg={colors.accentSoft}
            title={user?.has_password === false ? 'Create Login Password' : 'Change Password'}
            subtitle={
              user?.has_password === false
                ? 'Set a password for email + password login'
                : 'Reset or update your login credentials'
            }
            onPress={() => {
              if (user?.has_password === false) {
                setPasswordModalVisible(true);
              } else {
                navigation.navigate('ForgotPassword');
              }
            }}
          />
          <SettingsItem
            icon="shield"
            iconColor={colors.success}
            iconBg={colors.successSoft}
            title="Account Security"
            subtitle="6-photo face biometric & GPS verification"
            value="Protected"
            showDivider={false}
            onPress={() =>
              setInfoModal({
                title: 'Account Security',
                body: 'Your HostelOS account is protected with JWT session rotation, role-based access control, and 6-angle biometric face verification for attendance.',
              })
            }
          />
        </AppCard>

        {/* B. App Preferences */}
        <SectionHeader title="App Preferences" subtitle="Customize your HostelOS experience" />
        <AppCard style={styles.cardPad}>
          <View style={styles.themeBlock}>
            <View style={styles.themeHeaderRow}>
              <View style={[styles.themeIconBox, { backgroundColor: colors.accentSoft }]}>
                <AppIcon name={isDark ? 'moon' : 'sun'} size={18} color={colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.themeTitle, { color: colors.textPrimary }]}>
                  Theme Preferences
                </Text>
                <Text style={[styles.themeSub, { color: colors.textSecondary }]}>
                  Auto-sync with Android system theme or choose manually
                </Text>
              </View>
            </View>

            <View style={styles.themePillRow}>
              {THEME_OPTIONS.map((opt) => {
                const active = themeMode === opt.mode;
                return (
                  <TouchableOpacity
                    key={opt.mode}
                    activeOpacity={0.78}
                    onPress={() => setThemeMode(opt.mode)}
                    style={[
                      styles.themeOption,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.surfaceSecondary,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <AppIcon
                      name={opt.icon}
                      size={16}
                      color={active ? colors.accent : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.themeOptionLabel,
                        { color: active ? colors.accent : colors.textPrimary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                    <Text
                      style={[styles.themeOptionDesc, { color: colors.textSecondary }]}
                      numberOfLines={1}
                    >
                      {opt.desc}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <SettingsItem
            icon="bell"
            iconColor={colors.warning}
            iconBg={colors.warningSoft}
            title="Notifications"
            subtitle="Hostel circulars, attendance & mess alerts"
            onPress={() => navigation.navigate('NotificationCenter')}
          />
          <SettingsItem
            icon="globe"
            iconColor={colors.accent}
            iconBg={colors.accentSoft}
            title="Language"
            subtitle="App display language"
            value="English"
            onPress={() =>
              setInfoModal({
                title: 'Language',
                body: 'HostelOS currently uses English (India) across all institutional portals and notifications.',
              })
            }
          />
          <SettingsItem
            icon="shield"
            title="Privacy Settings"
            subtitle="Biometric & location data usage"
            showDivider={false}
            onPress={() =>
              setInfoModal({
                title: 'Privacy Settings',
                body: 'GPS coordinates are checked only during active attendance roll-call verification inside your hostel geofence. Face reference photos are used strictly for identity matching.',
              })
            }
          />
        </AppCard>

        {/* C. HostelOS Information */}
        <SectionHeader title="HostelOS Information" subtitle="Your Digital Hostel Experience" />
        <AppCard style={styles.cardPad}>
          <View style={[styles.brandBanner, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <HostelOSLogo variant="compact" size={40} />
            <StatusBadge label={`v${config.version}`} variant="primary" />
          </View>

          <SettingsItem
            icon="info"
            title="App Version"
            value={`${config.version} (Production)`}
          />
          <SettingsItem
            icon="smartphone"
            iconColor={colors.accent}
            iconBg={colors.accentSoft}
            title="Build Information"
            value="Android • Release"
          />
          <SettingsItem
            icon="building"
            title="About HostelOS"
            subtitle="Smart campus hostel management platform"
            onPress={() =>
              setInfoModal({
                title: 'About HostelOS',
                body: 'HostelOS unifies student directory management, 4-point GPS geofenced attendance, face verification, mess billing, leave approvals, and fine settlements in one modern platform.',
              })
            }
          />
          <SettingsItem
            icon="file-text"
            title="Privacy Policy"
            onPress={() =>
              setInfoModal({
                title: 'Privacy Policy',
                body: 'HostelOS collects only institutional records, attendance timestamps, geofence verification status, and consented biometric references required by your college hostel administration.',
              })
            }
          />
          <SettingsItem
            icon="check-circle"
            title="Terms and Conditions"
            showDivider={false}
            onPress={() =>
              setInfoModal({
                title: 'Terms & Conditions',
                body: 'Use of HostelOS is governed by your institution’s hostel code of conduct. Proxy attendance or unauthorized access attempts are logged and reported to hostel authorities.',
              })
            }
          />
        </AppCard>

        {/* D. Support & Help */}
        <SectionHeader title="Support & Help" subtitle="Stay connected. Stay organized." />
        <AppCard style={styles.cardPad}>
          <SettingsItem
            icon="help"
            title="Help Center"
            subtitle="Guides for attendance, mess & outpass"
            onPress={() =>
              setInfoModal({
                title: 'Help Center',
                body: '1. Attendance: Enable GPS and scan inside your hostel boundary during the active roll-call window.\n2. Outpass: Submit leave requests in advance for warden approval.\n3. Fines: Pay dues directly with instant digital receipts.',
              })
            }
          />
          <SettingsItem
            icon="mail"
            iconColor={colors.accent}
            iconBg={colors.accentSoft}
            title="Contact Support"
            subtitle="Reach your hostel administration desk"
            onPress={() =>
              setInfoModal({
                title: 'Contact Support',
                body: 'For account activation, room allocation, or biometric updates, contact your Hostel Warden Office or email support@hostelos.edu.',
              })
            }
          />
          <SettingsItem
            icon="alert"
            iconColor={colors.warning}
            iconBg={colors.warningSoft}
            title="Report a Problem"
            subtitle="Log a maintenance or app issue"
            onPress={() => navigation.navigate('ComplaintsList')}
          />
          <SettingsItem
            icon="file-text"
            title="FAQs"
            subtitle="Frequently asked questions"
            showDivider={false}
            onPress={() =>
              setInfoModal({
                title: 'Frequently Asked Questions',
                body: 'Q: Why is GPS required?\nA: To verify you are physically inside your hostel’s 4-point boundary.\n\nQ: How do I switch Dark Mode?\nA: Choose System Auto, Light, or Dark under App Preferences above.',
              })
            }
          />
        </AppCard>

        {/* E. System Status (Live Health Check — No Internal URLs) */}
        <SectionHeader title="System Status" subtitle="Live platform health" />
        <AppCard style={styles.cardPad}>
          <View style={styles.statusHeader}>
            <View>
              <Text style={[styles.statusMainTitle, { color: colors.textPrimary }]}>
                Overall System Status
              </Text>
              <Text style={[styles.lastChecked, { color: colors.textSecondary }]}>
                Last Checked: {lastChecked}
              </Text>
            </View>
            <StatusBadge {...statusBadgeProps(overallStatus)} dot />
          </View>

          <View style={[styles.statusList, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <View style={styles.statusRow}>
              <Text style={[styles.statusLabel, { color: colors.textPrimary }]}>Authentication Service</Text>
              <StatusBadge {...statusBadgeProps(authStatus)} dot />
            </View>
            <View style={[styles.statusDivider, { backgroundColor: colors.border }]} />
            <View style={styles.statusRow}>
              <Text style={[styles.statusLabel, { color: colors.textPrimary }]}>Attendance Service</Text>
              <StatusBadge {...statusBadgeProps(attendanceStatus)} dot />
            </View>
            <View style={[styles.statusDivider, { backgroundColor: colors.border }]} />
            <View style={styles.statusRow}>
              <Text style={[styles.statusLabel, { color: colors.textPrimary }]}>Database Connectivity</Text>
              <StatusBadge {...statusBadgeProps(dbStatus)} dot />
            </View>
          </View>

          <AppButton
            title="Refresh System Status"
            variant="outline"
            size="sm"
            loading={checking}
            leftIcon={<AppIcon name="refresh" size={15} color={colors.accent} />}
            onPress={checkSystemStatus}
            style={{ marginTop: 12 }}
          />
        </AppCard>

        {/* F. Logout */}
        <View style={styles.logoutWrap}>
          <AppButton
            title="Log Out"
            variant="danger"
            leftIcon={<AppIcon name="logout" size={17} color={colors.onAccent} />}
            onPress={handleLogout}
          />
        </View>
      </ScrollView>

      {/* Info Modal */}
      <Modal visible={Boolean(infoModal)} animationType="fade" transparent>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[styles.modalCard, { backgroundColor: colors.modalBackground, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>{infoModal?.title}</Text>
            <Text style={[styles.modalBody, { color: colors.textSecondary }]}>{infoModal?.body}</Text>
            <AppButton title="Close" size="sm" onPress={() => setInfoModal(null)} style={{ marginTop: 14 }} />
          </View>
        </View>
      </Modal>

      {/* Create Password Modal for OAuth users */}
      <Modal visible={passwordModalVisible} animationType="fade" transparent>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Create Login Password</Text>
            <Text style={[styles.modalBody, { color: colors.textSecondary, marginBottom: 12 }]}>
              Add a password so you can also log in using your email and password.
            </Text>
            <AppInput
              label="New Password (min 8 chars)"
              value={newPwd}
              onChangeText={setNewPwd}
              placeholder="Enter password"
              secureTextEntry
              showPasswordToggle
            />
            <AppInput
              label="Confirm Password"
              value={confirmPwd}
              onChangeText={setConfirmPwd}
              placeholder="Re-enter password"
              secureTextEntry
              showPasswordToggle
            />
            <AppButton
              title="Save Password"
              loading={pwdSaving}
              onPress={async () => {
                if (!newPwd || newPwd.length < 8) {
                  Alert.alert('Weak Password', 'Password must be at least 8 characters long.');
                  return;
                }
                if (newPwd !== confirmPwd) {
                  Alert.alert('Mismatch', 'Passwords do not match.');
                  return;
                }
                setPwdSaving(true);
                const res = await setPassword(newPwd);
                setPwdSaving(false);
                if (res.success) {
                  setPasswordModalVisible(false);
                  setNewPwd('');
                  setConfirmPwd('');
                  Alert.alert('Success', res.message || 'Password saved! You can now log in with email & password.');
                } else {
                  Alert.alert('Error', res.message || 'Could not save password.');
                }
              }}
              style={{ marginTop: 8 }}
            />
            <AppButton
              title="Cancel"
              size="sm"
              variant="outline"
              onPress={() => setPasswordModalVisible(false)}
              style={{ marginTop: 8 }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: 4 },
  cardPad: { paddingVertical: 6 },
  themeBlock: { paddingVertical: 10 },
  themeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  themeIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  themeTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
  },
  themeSub: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 1,
  },
  themePillRow: {
    flexDirection: 'row',
    gap: 8,
  },
  themeOption: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  themeOptionLabel: {
    fontFamily: fontFamilies.bold,
    fontSize: 12,
    marginTop: 6,
  },
  themeOptionDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 10,
    marginTop: 1,
  },
  divider: {
    height: 1,
    marginVertical: 4,
  },
  brandBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginVertical: 8,
  },
  statusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  statusMainTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
  },
  lastChecked: {
    fontFamily: fontFamilies.regular,
    fontSize: 11,
    marginTop: 2,
  },
  statusList: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    marginTop: 8,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
  },
  statusLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
  statusDivider: {
    height: 1,
  },
  logoutWrap: {
    marginHorizontal: 16,
    marginTop: 18,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.65)',
    justifyContent: 'center',
    padding: 22,
  },
  modalCard: {
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
  },
  modalTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    marginBottom: 8,
  },
  modalBody: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 20,
  },
});
