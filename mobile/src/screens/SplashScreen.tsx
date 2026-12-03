import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Animated, StatusBar } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { HostelOSLogo } from '../components/HostelOSLogo';
import { fontFamilies } from '../theme/typography';

export const SplashScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, isLoading } = useAuth();
  const { colors, isDark } = useTheme();

  const scaleAnim = useRef(new Animated.Value(0.9)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: 1,
        tension: 60,
        friction: 7,
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 450,
        useNativeDriver: true,
      }),
    ]).start();
  }, [scaleAnim, opacityAnim]);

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
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Animated.View
        style={[
          styles.logoContainer,
          { opacity: opacityAnim, transform: [{ scale: scaleAnim }] },
        ]}
      >
        <HostelOSLogo variant="full" size={76} lightText={isDark} />
      </Animated.View>

      <View style={styles.footer}>
        <ActivityIndicator size="small" color={colors.accent} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          Initializing HostelOS Workspace...
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  logoContainer: {
    alignItems: 'center',
  },
  footer: {
    position: 'absolute',
    bottom: 52,
    alignItems: 'center',
  },
  loadingText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 10,
    letterSpacing: 0.3,
  },
});
