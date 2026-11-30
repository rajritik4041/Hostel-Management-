import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { Button } from '../components/Button';
import { colors } from '../theme/colors';

export const OnboardingScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Welcome to HostelOS</Text>
        <Text style={styles.subtitle}>Smart College Hostel Management & 4-Point GPS Attendance</Text>
      </View>

      <View style={styles.features}>
        <View style={styles.featureItem}>
          <Text style={styles.featureIcon}>📍</Text>
          <View style={styles.featureText}>
            <Text style={styles.featureTitle}>Smart GPS Geofencing</Text>
            <Text style={styles.featureDesc}>Four-point boundary verification ensures attendance is marked strictly inside your hostel premises.</Text>
          </View>
        </View>

        <View style={styles.featureItem}>
          <Text style={styles.featureIcon}>⚡</Text>
          <View style={styles.featureText}>
            <Text style={styles.featureTitle}>Dynamic QR Attendance</Text>
            <Text style={styles.featureDesc}>Cryptographic 45-second dynamic QR code prevents replay and proxy attendance.</Text>
          </View>
        </View>

        <View style={styles.featureItem}>
          <Text style={styles.featureIcon}>💳</Text>
          <View style={styles.featureText}>
            <Text style={styles.featureTitle}>Instant Fine Settlement</Text>
            <Text style={styles.featureDesc}>Pay hostel dues and penalties seamlessly via Razorpay integration with verifiable receipts.</Text>
          </View>
        </View>
      </View>

      <View style={styles.footer}>
        <Button title="Get Started / Login" onPress={() => navigation.navigate('Login')} />
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: colors.navy,
    padding: 24,
    justifyContent: 'space-between',
  },
  header: {
    marginTop: 40,
    alignItems: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.textInverse,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  features: {
    marginVertical: 36,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginVertical: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  featureIcon: {
    fontSize: 28,
    marginRight: 14,
  },
  featureText: {
    flex: 1,
  },
  featureTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textInverse,
    marginBottom: 4,
  },
  featureDesc: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
  },
  footer: {
    marginBottom: 20,
  },
});
