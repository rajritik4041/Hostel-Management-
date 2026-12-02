import React, { useEffect } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { colors } from '../theme/colors';

export const SplashScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading) {
      if (user) {
        switch (user.role) {
          case 'super_admin':
            navigation.replace('SuperAdminDashboard');
            break;
          case 'warden':
            navigation.replace('WardenDashboard');
            break;
          case 'assistant_warden':
            navigation.replace('AssistantDashboard');
            break;
          case 'mess_inspector':
            navigation.replace('MessInspectorDashboard');
            break;
          case 'professor':
            navigation.replace('ProfessorDashboard');
            break;
          default:
            navigation.replace('StudentDashboard');
        }
      } else {
        navigation.replace('Login');
      }
    }
  }, [user, isLoading, navigation]);

  return (
    <View style={styles.container}>
      <View style={styles.logoContainer}>
        <Text style={styles.logoBadge}>HOSTELOS</Text>
        <Text style={styles.tagline}>Smart Hostel Management & Geo-Fenced Attendance</Text>
      </View>
      <ActivityIndicator size="large" color={colors.primaryLight} style={styles.loader} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.navy,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoContainer: {
    alignItems: 'center',
  },
  logoBadge: {
    fontSize: 40,
    fontWeight: '900',
    color: colors.textInverse,
    letterSpacing: 2,
  },
  tagline: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 8,
    textAlign: 'center',
    paddingHorizontal: 32,
    fontWeight: '500',
  },
  loader: {
    marginTop: 40,
  },
});
