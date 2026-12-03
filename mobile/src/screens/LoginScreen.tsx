import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Linking,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { config } from '../config/constants';
import { AppInput } from '../components/Input';
import { AppButton } from '../components/Button';
import { HostelOSLogo } from '../components/HostelOSLogo';
import { AppIcon, IconName } from '../components/AppIcon';
import { fontFamilies } from '../theme/typography';

type LoginPortal = 'student' | 'warden' | 'admin';

const PORTAL_CONFIG: Record<
  LoginPortal,
  {
    key: LoginPortal;
    label: string;
    title: string;
    subtitle: string;
    idLabel: string;
    idPlaceholder: string;
    cta: string;
    icon: IconName;
    accent: string;
  }
> = {
  student: {
    key: 'student',
    label: 'Student',
    title: 'Student Login',
    subtitle: 'Sign in with your registration ID or college email',
    idLabel: 'Registration ID or College Email',
    idPlaceholder: 'REG2026001 or student@college.edu',
    cta: 'Sign In as Student',
    icon: 'user',
    accent: '#06B6D4',
  },
  warden: {
    key: 'warden',
    label: 'Warden',
    title: 'Warden & Staff Login',
    subtitle: 'Access hostel operations, attendance & mess oversight',
    idLabel: 'Warden / Staff Email',
    idPlaceholder: 'warden@college.edu',
    cta: 'Sign In as Warden',
    icon: 'shield',
    accent: '#6366F1',
  },
  admin: {
    key: 'admin',
    label: 'Admin',
    title: 'Admin Login',
    subtitle: 'Super Admin portal for multi-hostel & system control',
    idLabel: 'Administrator Email',
    idPlaceholder: 'admin@college.edu',
    cta: 'Sign In as Admin',
    icon: 'building',
    accent: '#3730A3',
  },
};

const GoogleGlyph: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#4285F4"
    />
    <Path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <Path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      fill="#FBBC05"
    />
    <Path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </Svg>
);

const GitHubGlyph: React.FC<{ size?: number; color: string }> = ({ size = 18, color }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      fill={color}
    />
  </Svg>
);

export const LoginScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Login'>>();
  const { login, completeOAuthLogin, setPassword: saveAccountPassword } = useAuth();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  const [portal, setPortal] = useState<LoginPortal>(route.params?.portal || 'student');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<'google' | 'github' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [showSetPasswordModal, setShowSetPasswordModal] = useState(false);
  const [newOAuthPassword, setNewOAuthPassword] = useState('');
  const [confirmOAuthPassword, setConfirmOAuthPassword] = useState('');
  const [setPasswordError, setSetPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const handleOAuthUrl = useCallback(
    async (url: string | null | undefined) => {
      if (!url || !url.startsWith('hostelos://oauth-callback')) return;

      const queryStart = url.indexOf('?');
      const rawQuery = queryStart >= 0 ? url.slice(queryStart + 1) : '';
      const params: Record<string, string> = {};
      rawQuery.split('&').forEach((pair) => {
        if (!pair) return;
        const [k, ...rest] = pair.split('=');
        params[decodeURIComponent(k)] = decodeURIComponent((rest.join('=') || '').replace(/\+/g, ' '));
      });

      if (params.error) {
        setOauthLoading(null);
        setErrorMsg(params.message || 'OAuth authentication failed.');
        return;
      }

      if (params.access_token && params.refresh_token) {
        setOauthLoading(null);
        setLoading(true);
        const res = await completeOAuthLogin(params.access_token, params.refresh_token);
        setLoading(false);
        if (res.success) {
          if (res.hasPassword === false) {
            setShowSetPasswordModal(true);
          } else {
            navigation.replace('Splash');
          }
        } else {
          setErrorMsg(res.message || 'OAuth login verification failed.');
        }
      }
    },
    [completeOAuthLogin, navigation]
  );

  useEffect(() => {
    Linking.getInitialURL().then(handleOAuthUrl).catch(() => {});
    const sub = Linking.addEventListener('url', (event) => {
      handleOAuthUrl(event.url);
    });
    const handleSaveOAuthPassword = async () => {
    if (!newOAuthPassword || newOAuthPassword.length < 8) {
      setSetPasswordError('Password must be at least 8 characters long.');
      return;
    }
    if (newOAuthPassword !== confirmOAuthPassword) {
      setSetPasswordError('Passwords do not match.');
      return;
    }
    setSavingPassword(true);
    setSetPasswordError('');
    const res = await saveAccountPassword(newOAuthPassword);
    setSavingPassword(false);
    if (res.success) {
      setShowSetPasswordModal(false);
      navigation.replace('Splash');
    } else {
      setSetPasswordError(res.message || 'Could not save password.');
    }
  };

  return () => sub.remove();
  }, [handleOAuthUrl]);

  const handleOAuthPress = async (provider: 'google' | 'github') => {
    setErrorMsg('');
    setOauthLoading(provider);
    const redirectUri = encodeURIComponent('hostelos://oauth-callback');
    const authUrl = `${config.authBaseUrl}/${provider}/authorize?portal=${portal}&redirect_uri=${redirectUri}`;
    try {
      await Linking.openURL(authUrl);
    } catch {
      setOauthLoading(null);
      setErrorMsg(`Unable to open browser for ${provider === 'google' ? 'Google' : 'GitHub'} sign-in.`);
    }
  };

  const activePortal = PORTAL_CONFIG[portal];

  const handlePortalChange = (nextPortal: LoginPortal) => {
    setPortal(nextPortal);
    setErrorMsg('');
  };

  const handleLogin = async () => {
    if (!email || !password) {
      setErrorMsg('Please enter both email / registration number and password.');
      return;
    }

    setLoading(true);
    setErrorMsg('');

    const res = await login(email.trim(), password, portal);
    setLoading(false);

    if (res.success) {
      navigation.replace('Splash');
    } else {
      setErrorMsg(res.message || 'Login failed.');
    }
  };

  const handleSaveOAuthPassword = async () => {
    if (!newOAuthPassword || newOAuthPassword.length < 8) {
      setSetPasswordError('Password must be at least 8 characters long.');
      return;
    }
    if (newOAuthPassword !== confirmOAuthPassword) {
      setSetPasswordError('Passwords do not match.');
      return;
    }
    setSavingPassword(true);
    setSetPasswordError('');
    const res = await saveAccountPassword(newOAuthPassword);
    setSavingPassword(false);
    if (res.success) {
      setShowSetPasswordModal(false);
      navigation.replace('Splash');
    } else {
      setSetPasswordError(res.message || 'Could not save password.');
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 16) + 12,
          paddingBottom: Math.max(insets.bottom, 20) + 16,
        },
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Branded Header */}
      <View style={styles.header}>
        <HostelOSLogo variant="mark" size={52} />
        <Text style={[styles.welcomeHeading, { color: colors.textPrimary }]}>
          Welcome to Hostel<Text style={{ color: colors.accent }}>OS</Text>
        </Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Select your role portal to sign in
        </Text>
      </View>

      {/* Role Portal Switcher (Student / Warden / Admin) */}
      <View
        style={[
          styles.portalSwitcher,
          {
            backgroundColor: colors.surfaceSubtle,
            borderColor: colors.border,
          },
        ]}
      >
        {(Object.keys(PORTAL_CONFIG) as LoginPortal[]).map((key) => {
          const item = PORTAL_CONFIG[key];
          const isSelected = portal === key;
          const handleSaveOAuthPassword = async () => {
    if (!newOAuthPassword || newOAuthPassword.length < 8) {
      setSetPasswordError('Password must be at least 8 characters long.');
      return;
    }
    if (newOAuthPassword !== confirmOAuthPassword) {
      setSetPasswordError('Passwords do not match.');
      return;
    }
    setSavingPassword(true);
    setSetPasswordError('');
    const res = await saveAccountPassword(newOAuthPassword);
    setSavingPassword(false);
    if (res.success) {
      setShowSetPasswordModal(false);
      navigation.replace('Splash');
    } else {
      setSetPasswordError(res.message || 'Could not save password.');
    }
  };

  return (
            <TouchableOpacity
              key={key}
              activeOpacity={0.8}
              onPress={() => handlePortalChange(key)}
              style={[
                styles.portalTab,
                isSelected && {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  shadowColor: isDark ? '#000' : '#0F172A',
                  shadowOpacity: 0.08,
                  shadowRadius: 4,
                  shadowOffset: { width: 0, height: 2 },
                  elevation: 2,
                },
              ]}
            >
              <AppIcon
                name={item.icon}
                size={15}
                color={isSelected ? item.accent : colors.textSecondary}
              />
              <Text
                style={[
                  styles.portalTabText,
                  { color: isSelected ? colors.textPrimary : colors.textSecondary },
                ]}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Main Sign-In Card */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            shadowColor: isDark ? '#000' : '#0F172A',
          },
        ]}
      >
        {/* Portal Banner */}
        <View style={styles.portalHeaderRow}>
          <View style={[styles.portalBadgeIcon, { backgroundColor: `${activePortal.accent}1A` }]}>
            <AppIcon name={activePortal.icon} size={18} color={activePortal.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.portalTitle, { color: colors.textPrimary }]}>
              {activePortal.title}
            </Text>
            <Text style={[styles.portalSubtitle, { color: colors.textSecondary }]}>
              {activePortal.subtitle}
            </Text>
          </View>
        </View>

        {errorMsg ? (
          <View style={[styles.errorBanner, { backgroundColor: colors.errorSoft, borderColor: colors.error }]}>
            <AppIcon name="alert" size={16} color={colors.error} />
            <Text style={[styles.errorText, { color: colors.error }]}>{errorMsg}</Text>
          </View>
        ) : null}

        <AppInput
          label={activePortal.idLabel}
          placeholder={activePortal.idPlaceholder}
          keyboardType="default"
          autoCapitalize="none"
          value={email}
          leftIcon={<AppIcon name="mail" size={17} color={colors.textSecondary} />}
          onChangeText={(txt) => {
            setEmail(txt);
            setErrorMsg('');
          }}
        />

        <AppInput
          label="Password"
          placeholder="Enter your password"
          secureTextEntry
          showPasswordToggle
          value={password}
          leftIcon={<AppIcon name="lock" size={17} color={colors.textSecondary} />}
          onChangeText={(txt) => {
            setPassword(txt);
            setErrorMsg('');
          }}
        />

        <View style={styles.forgotRow}>
          <TouchableOpacity
            onPress={() => navigation.navigate('ForgotPassword')}
            activeOpacity={0.7}
          >
            <Text style={[styles.forgotText, { color: colors.primary }]}>Forgot password?</Text>
          </TouchableOpacity>
        </View>

        <AppButton
          title={activePortal.cta}
          onPress={handleLogin}
          loading={loading}
          style={styles.submitBtn}
        />

        {/* Institutional SSO (Stacked vertically) */}
        <View style={styles.divider}>
          <View style={[styles.line, { backgroundColor: colors.border }]} />
          <Text style={[styles.dividerText, { color: colors.textMuted }]}>SINGLE SIGN-ON</Text>
          <View style={[styles.line, { backgroundColor: colors.border }]} />
        </View>

        <View style={styles.oauthColumn}>
          <TouchableOpacity
            activeOpacity={0.8}
            disabled={loading || oauthLoading !== null}
            onPress={() => handleOAuthPress('google')}
            style={[
              styles.ssoBtn,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderDark,
                opacity: loading || oauthLoading !== null ? 0.7 : 1,
              },
            ]}
          >
            {oauthLoading === 'google' ? (
              <ActivityIndicator size="small" color={colors.textPrimary} />
            ) : (
              <GoogleGlyph size={19} />
            )}
            <Text style={[styles.ssoBtnText, { color: colors.textPrimary }]}>
              Continue with Google
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            disabled={loading || oauthLoading !== null}
            onPress={() => handleOAuthPress('github')}
            style={[
              styles.ssoBtn,
              {
                backgroundColor: isDark ? '#1E293B' : '#0F172A',
                borderColor: isDark ? colors.borderDark : '#0F172A',
                opacity: loading || oauthLoading !== null ? 0.7 : 1,
              },
            ]}
          >
            {oauthLoading === 'github' ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <GitHubGlyph size={19} color="#FFFFFF" />
            )}
            <Text style={[styles.ssoBtnText, { color: '#FFFFFF' }]}>
              Continue with GitHub
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Account Activation / Portal Note */}
      <View style={styles.footer}>
        {portal === 'student' ? (
          <>
            <Text style={[styles.footerText, { color: colors.textSecondary }]}>
              New to HostelOS?
            </Text>
            <TouchableOpacity onPress={() => navigation.navigate('Register', {})} activeOpacity={0.7}>
              <Text style={[styles.registerLink, { color: colors.primary }]}>
                {' '}
                Activate Account / Register
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <Text style={[styles.footerText, { color: colors.textMuted, textAlign: 'center' }]}>
            {portal === 'warden'
              ? 'Warden & staff accounts are provisioned by your Hostel Administrator.'
              : 'Restricted to authorized HostelOS Super Administrators.'}
          </Text>
        )}
      </View>

      <Modal visible={showSetPasswordModal} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              Create Login Password
            </Text>
            <Text style={[styles.modalDesc, { color: colors.textSecondary }]}>
              Set a password so you can also sign in with your email and password anytime.
            </Text>

            {setPasswordError ? (
              <View style={[styles.errorBanner, { backgroundColor: colors.errorSoft, borderColor: colors.error }]}>
                <Text style={[styles.errorText, { color: colors.error }]}>{setPasswordError}</Text>
              </View>
            ) : null}

            <AppInput
              label="New Password (min 8 chars)"
              placeholder="Create a strong password"
              secureTextEntry
              showPasswordToggle
              value={newOAuthPassword}
              onChangeText={(txt) => {
                setNewOAuthPassword(txt);
                setSetPasswordError('');
              }}
            />

            <AppInput
              label="Confirm Password"
              placeholder="Re-enter password"
              secureTextEntry
              showPasswordToggle
              value={confirmOAuthPassword}
              onChangeText={(txt) => {
                setConfirmOAuthPassword(txt);
                setSetPasswordError('');
              }}
            />

            <AppButton
              title="Save Password & Continue"
              onPress={handleSaveOAuthPassword}
              loading={savingPassword}
              style={{ marginTop: 8 }}
            />

            <TouchableOpacity
              onPress={() => {
                setShowSetPasswordModal(false);
                navigation.replace('Splash');
              }}
              style={styles.skipBtn}
            >
              <Text style={[styles.skipBtnText, { color: colors.textSecondary }]}>
                Skip for now
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 16,
  },
  welcomeHeading: {
    fontFamily: fontFamilies.bold,
    fontSize: 22,
    marginTop: 10,
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    marginTop: 4,
    textAlign: 'center',
  },
  portalSwitcher: {
    flexDirection: 'row',
    borderRadius: 16,
    padding: 4,
    borderWidth: 1,
    marginBottom: 14,
    gap: 4,
  },
  portalTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  portalTabText: {
    fontFamily: fontFamilies.bold,
    fontSize: 13,
  },
  card: {
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  portalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  portalBadgeIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  portalTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
  },
  portalSubtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginTop: 2,
    marginBottom: 6,
  },
  forgotText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
  submitBtn: {
    marginTop: 4,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 16,
  },
  line: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontFamily: fontFamilies.bold,
    fontSize: 10,
    marginHorizontal: 10,
    letterSpacing: 0.8,
  },
  oauthColumn: {
    flexDirection: 'column',
    gap: 10,
  },
  ssoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 10,
  },
  ssoBtnText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
    letterSpacing: 0.1,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
    flexWrap: 'wrap',
    paddingHorizontal: 8,
  },
  footerText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
  registerLink: {
    fontFamily: fontFamilies.bold,
    fontSize: 13,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
  },
  modalTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    marginBottom: 6,
  },
  modalDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  skipBtn: {
    marginTop: 12,
    alignItems: 'center',
    paddingVertical: 8,
  },
  skipBtnText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
});
