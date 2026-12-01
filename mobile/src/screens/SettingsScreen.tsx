import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { config, PRODUCTION_AUTH_URL, PRODUCTION_API_URL } from '../config/constants';
import { authApi, mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Input } from '../components/Input';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { colors } from '../theme/colors';

export const SettingsScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { logout } = useAuth();

  const [authUrlInput, setAuthUrlInput] = useState(config.authBaseUrl);
  const [apiUrlInput, setApiUrlInput] = useState(config.apiBaseUrl);
  const [testing, setTesting] = useState(false);
  const [authHealth, setAuthHealth] = useState<string | null>(null);
  const [backendHealth, setBackendHealth] = useState<string | null>(null);

  const handleUpdateEndpoints = () => {
    config.updateEndpoints(authUrlInput, apiUrlInput);
    authApi.defaults.baseURL = config.authBaseUrl;
    mainApi.defaults.baseURL = config.apiBaseUrl;
    Alert.alert('Endpoints Saved', `Auth: ${config.authBaseUrl}\nBackend: ${config.apiBaseUrl}`);
  };

  const handleResetToProduction = () => {
    config.resetToProduction();
    setAuthUrlInput(PRODUCTION_AUTH_URL);
    setApiUrlInput(PRODUCTION_API_URL);
    authApi.defaults.baseURL = PRODUCTION_AUTH_URL;
    mainApi.defaults.baseURL = PRODUCTION_API_URL;
    Alert.alert('Reset Complete', 'Switched back to official Render cloud backends.');
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setAuthHealth(null);
    setBackendHealth(null);

    // Test Auth service health (strip /auth if present to get origin health)
    try {
      const authOrigin = config.authBaseUrl.replace(/\/auth$/, '');
      const authRes = await authApi.get('/health', { baseURL: authOrigin, timeout: 60000 });
      setAuthHealth(authRes.data?.status || 'Online');
    } catch (e: any) {
      setAuthHealth('Offline / Error');
    }

    // Test FastAPI backend health
    try {
      const apiOrigin = config.apiBaseUrl.replace(/\/api\/v1$/, '');
      const beRes = await mainApi.get('/health', { baseURL: apiOrigin, timeout: 60000 });
      setBackendHealth(beRes.data?.status || 'Online');
    } catch (e: any) {
      setBackendHealth('Offline / Error');
    }

    setTesting(false);
  };

  const handleLogout = async () => {
    Alert.alert('Sign Out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await logout();
          navigation.replace('Login');
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <Header title="Settings & Network" onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Active Cloud Endpoints */}
        <Card style={styles.activeCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Cloud Deployment Mode</Text>
            <Badge label="Render Production" variant="success" />
          </View>
          <Text style={styles.desc}>
            HostelOS mobile is configured to communicate directly with your live Render cloud microservices.
          </Text>

          <View style={styles.urlDisplayBox}>
            <Text style={styles.urlLabel}>Node.js Auth API:</Text>
            <Text style={styles.urlValue} numberOfLines={1}>{config.authBaseUrl}</Text>

            <View style={{ height: 6 }} />

            <Text style={styles.urlLabel}>FastAPI Main Backend:</Text>
            <Text style={styles.urlValue} numberOfLines={1}>{config.apiBaseUrl}</Text>
          </View>

          <Button
            title="Ping Cloud Services"
            onPress={handleTestConnection}
            loading={testing}
            style={{ marginTop: 10 }}
          />

          {/* Diagnostics output */}
          <View style={styles.diagBox}>
            <View style={styles.diagRow}>
              <Text style={styles.diagLabel}>Auth Microservice:</Text>
              <Badge
                label={authHealth || 'Untested'}
                variant={authHealth === 'healthy' || authHealth === 'Online' ? 'success' : authHealth ? 'danger' : 'neutral'}
              />
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagLabel}>FastAPI Backend:</Text>
              <Badge
                label={backendHealth || 'Untested'}
                variant={backendHealth === 'healthy' || backendHealth === 'Online' ? 'success' : backendHealth ? 'danger' : 'neutral'}
              />
            </View>
          </View>
        </Card>

        {/* Custom Server Configuration Card */}
        <Card style={{ marginTop: 14 }}>
          <Text style={styles.sectionTitle}>Custom Server URLs</Text>
          <Text style={styles.desc}>
            You can override server URLs for local development or custom cloud deployments.
          </Text>

          <Input
            label="Auth Service Endpoint"
            placeholder="https://.../auth"
            value={authUrlInput}
            onChangeText={setAuthUrlInput}
          />

          <Input
            label="FastAPI Backend Endpoint"
            placeholder="https://.../api/v1"
            value={apiUrlInput}
            onChangeText={setApiUrlInput}
          />

          <View style={styles.btnRow}>
            <Button
              title="Save Custom"
              variant="outline"
              onPress={handleUpdateEndpoints}
              style={{ flex: 1, marginRight: 6 }}
            />
            <Button
              title="Reset to Render"
              variant="secondary"
              onPress={handleResetToProduction}
              style={{ flex: 1, marginLeft: 6 }}
            />
          </View>
        </Card>

        {/* App Info Card */}
        <Card style={{ marginTop: 14 }}>
          <Text style={styles.sectionTitle}>About HostelOS</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>App Version</Text>
            <Text style={styles.infoVal}>1.0.0 (Production Release)</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Attendance Engine</Text>
            <Text style={styles.infoVal}>Face Verification + 4-Point GPS</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Build Profile</Text>
            <Text style={styles.infoVal}>Release / Standalone APK</Text>
          </View>
        </Card>

        {/* Sign Out Button */}
        <View style={styles.logoutContainer}>
          <Button title="Sign Out of HostelOS" variant="danger" onPress={handleLogout} />
        </View>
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
    paddingBottom: 32,
    paddingTop: 8,
  },
  activeCard: {
    borderLeftWidth: 4,
    borderLeftColor: colors.success,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  desc: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 16,
    marginBottom: 10,
  },
  urlDisplayBox: {
    backgroundColor: colors.surfaceSubtle,
    padding: 10,
    borderRadius: 8,
    marginBottom: 4,
  },
  urlLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  urlValue: {
    fontSize: 12,
    fontFamily: 'Courier',
    fontWeight: '600',
    color: colors.primary,
  },
  btnRow: {
    flexDirection: 'row',
    marginTop: 6,
  },
  diagBox: {
    marginTop: 12,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: 8,
    padding: 10,
  },
  diagRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  diagLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  infoKey: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  infoVal: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  logoutContainer: {
    paddingHorizontal: 16,
    marginTop: 20,
  },
});
