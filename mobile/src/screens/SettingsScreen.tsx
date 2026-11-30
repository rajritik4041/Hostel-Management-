import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { config } from '../config/constants';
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

  const [hostIp, setHostIp] = useState(Platform.OS === 'android' ? '10.0.2.2' : 'localhost');
  const [testing, setTesting] = useState(false);
  const [authHealth, setAuthHealth] = useState<string | null>(null);
  const [backendHealth, setBackendHealth] = useState<string | null>(null);

  const handleUpdateHost = () => {
    config.updateHost(hostIp.trim());
    authApi.defaults.baseURL = config.authBaseUrl;
    mainApi.defaults.baseURL = config.apiBaseUrl;
    Alert.alert('Server Endpoint Updated', `Auth: ${config.authBaseUrl}\nBackend: ${config.apiBaseUrl}`);
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setAuthHealth(null);
    setBackendHealth(null);

    // Test Auth service
    try {
      const authRes = await authApi.get('/health', { baseURL: `http://${hostIp}:5001` });
      setAuthHealth(authRes.data?.status || 'Online');
    } catch (e: any) {
      setAuthHealth('Offline / Unreachable');
    }

    // Test FastAPI backend
    try {
      const beRes = await mainApi.get('/health', { baseURL: `http://${hostIp}:8000` });
      setBackendHealth(beRes.data?.status || 'Online');
    } catch (e: any) {
      setBackendHealth('Offline / Unreachable');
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
        {/* Network & Server Configuration */}
        <Card>
          <Text style={styles.sectionTitle}>Backend Connectivity</Text>
          <Text style={styles.desc}>
            Configure host address. For Android Emulator use 10.0.2.2. For physical test devices, enter your computer's Wi-Fi IP address.
          </Text>

          <Input
            label="Host IP / Domain"
            placeholder="10.0.2.2 or 192.168.1.100"
            value={hostIp}
            onChangeText={setHostIp}
          />

          <View style={styles.btnRow}>
            <Button
              title="Apply Host IP"
              variant="outline"
              onPress={handleUpdateHost}
              style={{ flex: 1, marginRight: 6 }}
            />
            <Button
              title="Ping Services"
              onPress={handleTestConnection}
              loading={testing}
              style={{ flex: 1, marginLeft: 6 }}
            />
          </View>

          {/* Diagnostics output */}
          <View style={styles.diagBox}>
            <View style={styles.diagRow}>
              <Text style={styles.diagLabel}>Node.js Auth (Port 5001):</Text>
              <Badge
                label={authHealth || 'Not Checked'}
                variant={authHealth === 'healthy' ? 'success' : authHealth ? 'danger' : 'neutral'}
              />
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagLabel}>FastAPI Backend (Port 8000):</Text>
              <Badge
                label={backendHealth || 'Not Checked'}
                variant={backendHealth === 'healthy' ? 'success' : backendHealth ? 'danger' : 'neutral'}
              />
            </View>
          </View>
        </Card>

        {/* Security & System Info */}
        <Card>
          <Text style={styles.sectionTitle}>HostelOS Platform Info</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Application Version:</Text>
            <Text style={styles.infoVal}>1.0.0 (Production Architecture)</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Geofence Engine:</Text>
            <Text style={styles.infoVal}>Ray-Casting Point-in-Polygon</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Dynamic QR Life:</Text>
            <Text style={styles.infoVal}>45 Seconds Cryptographic Token</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Payment Integration:</Text>
            <Text style={styles.infoVal}>Razorpay Test Mode</Text>
          </View>
        </Card>

        <View style={styles.logoutArea}>
          <Button
            title="Log Out of HostelOS"
            variant="danger"
            onPress={handleLogout}
          />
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
    paddingBottom: 28,
    paddingTop: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 6,
  },
  desc: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: 10,
  },
  btnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  diagBox: {
    backgroundColor: colors.surfaceSubtle,
    padding: 12,
    borderRadius: 10,
    marginTop: 14,
  },
  diagRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 4,
  },
  diagLabel: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  infoLabel: {
    fontSize: 12,
    color: colors.textMuted,
  },
  infoVal: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  logoutArea: {
    paddingHorizontal: 16,
    marginTop: 16,
  },
});
