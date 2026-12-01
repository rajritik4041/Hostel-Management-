import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { Input } from '../components/Input';
import { Button } from '../components/Button';
import { colors } from '../theme/colors';

export const LoginScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { login } = useAuth();
  const insets = useSafeAreaInsets();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleLogin = async () => {
    if (!email || !password) {
      setErrorMsg('Please enter both email / registration number and password.');
      return;
    }

    setLoading(true);
    setErrorMsg('');

    const res = await login(email.trim(), password);
    setLoading(false);

    if (res.success) {
      navigation.replace('Splash');
    } else {
      setErrorMsg(res.message || 'Login failed.');
    }
  };

  const setDemoCredentials = (roleEmail: string) => {
    setEmail(roleEmail);
    setPassword('Password@123');
    setErrorMsg('');
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        { paddingTop: Math.max(insets.top, 20) + 12, paddingBottom: Math.max(insets.bottom, 24) + 32 },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <Text style={styles.brandTitle}>HostelOS</Text>
        <Text style={styles.subtitle}>Sign in with your official college credentials</Text>
      </View>

      <View style={styles.card}>
        {errorMsg ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        ) : null}

        <Input
          label="Email or Registration / ID"
          placeholder="your.name@college.edu or REG2026001"
          keyboardType="default"
          autoCapitalize="none"
          value={email}
          onChangeText={(txt) => { setEmail(txt); setErrorMsg(''); }}
        />

        <Input
          label="Password"
          placeholder="••••••••"
          secureTextEntry
          value={password}
          onChangeText={(txt) => { setPassword(txt); setErrorMsg(''); }}
        />

        <TouchableOpacity onPress={() => navigation.navigate('ForgotPassword')} style={styles.forgotBtn}>
          <Text style={styles.forgotText}>Forgot password?</Text>
        </TouchableOpacity>

        <Button title="Sign In" onPress={handleLogin} loading={loading} style={styles.submitBtn} />

        <View style={styles.divider}>
          <View style={styles.line} />
          <Text style={styles.dividerText}>OR FAST DEMO LOGIN</Text>
          <View style={styles.line} />
        </View>

        <View style={styles.demoPills}>
          <TouchableOpacity style={styles.demoPill} onPress={() => setDemoCredentials('student.alex@college.edu')}>
            <Text style={styles.demoText}>Student (Alex)</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.demoPill} onPress={() => setDemoCredentials('warden.kaveri@college.edu')}>
            <Text style={styles.demoText}>Warden (Kaveri)</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.demoPill} onPress={() => setDemoCredentials('admin@college.edu')}>
            <Text style={styles.demoText}>Super Admin</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.divider}>
          <View style={styles.line} />
          <Text style={styles.dividerText}>INSTITUTIONAL SINGLE SIGN-ON</Text>
          <View style={styles.line} />
        </View>

        <View style={styles.oauthRow}>
          <Button
            title="Continue with Google"
            variant="outline"
            onPress={() => Alert.alert('Google OAuth', 'Google Sign-In is configured on the backend. When run on Android with client ID, Google SDK tokens are validated automatically.')}
            style={styles.oauthBtn}
          />
          <Button
            title="Continue with GitHub"
            variant="outline"
            onPress={() => Alert.alert('GitHub OAuth', 'GitHub Sign-In is configured on the backend. Validated via verified college email.')}
            style={styles.oauthBtn}
          />
        </View>
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>Approved student or faculty?</Text>
        <TouchableOpacity onPress={() => navigation.navigate('Register', {})}>
          <Text style={styles.registerLink}> Activate Account / Register</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: colors.navy,
    padding: 20,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  brandTitle: {
    fontSize: 32,
    fontWeight: '900',
    color: colors.textInverse,
    letterSpacing: 1,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 6,
    textAlign: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },
  errorBanner: {
    backgroundColor: colors.errorSoft,
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  errorText: {
    color: colors.error,
    fontSize: 13,
    fontWeight: '500',
  },
  forgotBtn: {
    alignSelf: 'flex-end',
    marginTop: 4,
    marginBottom: 12,
  },
  forgotText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  submitBtn: {
    marginTop: 8,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 16,
  },
  line: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    marginHorizontal: 8,
    letterSpacing: 0.8,
  },
  demoPills: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  demoPill: {
    backgroundColor: colors.surfaceSubtle,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    flex: 1,
    marginHorizontal: 3,
    alignItems: 'center',
  },
  demoText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
  },
  oauthRow: {
    marginTop: 4,
  },
  oauthBtn: {
    marginVertical: 4,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
  },
  footerText: {
    color: colors.textMuted,
    fontSize: 14,
  },
  registerLink: {
    color: colors.primaryLight,
    fontWeight: '700',
    fontSize: 14,
  },
});
