import React from 'react';
import { View, Text, StyleSheet, ScrollView, StatusBar } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { useTheme } from '../contexts/ThemeContext';
import { AppButton } from '../components/Button';
import { HostelOSLogo } from '../components/HostelOSLogo';
import { AppIcon, IconName } from '../components/AppIcon';
import { fontFamilies } from '../theme/typography';

const HIGHLIGHTS: Array<{ icon: IconName; title: string; desc: string; tint: string }> = [
  {
    icon: 'map',
    title: 'Smart GPS Geofencing',
    desc: 'Four-point boundary verification ensures attendance is marked strictly inside your hostel premises.',
    tint: '#06B6D4',
  },
  {
    icon: 'qr',
    title: 'Dynamic QR & Face Biometrics',
    desc: 'Cryptographic 45-second QR codes paired with AI face verification prevent proxy attendance.',
    tint: '#6366F1',
  },
  {
    icon: 'credit-card',
    title: 'Instant Fine & Fee Settlement',
    desc: 'Pay hostel dues and penalties seamlessly via Razorpay integration with verifiable receipts.',
    tint: '#10B981',
  },
];

export const OnboardingScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 24) + 16,
          paddingBottom: Math.max(insets.bottom, 24) + 16,
        },
      ]}
    >
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={styles.header}>
        <HostelOSLogo variant="full" size={64} />
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Everything you need for a connected, organized campus residence experience.
        </Text>
      </View>

      <View style={styles.features}>
        {HIGHLIGHTS.map((item) => (
          <View
            key={item.title}
            style={[
              styles.featureCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={[styles.iconCircle, { backgroundColor: `${item.tint}1A` }]}>
              <AppIcon name={item.icon} size={22} color={item.tint} />
            </View>
            <View style={styles.featureText}>
              <Text style={[styles.featureTitle, { color: colors.textPrimary }]}>{item.title}</Text>
              <Text style={[styles.featureDesc, { color: colors.textSecondary }]}>{item.desc}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.footer}>
        <AppButton title="Get Started — Sign In" onPress={() => navigation.navigate('Login')} />
        <Text style={[styles.footerNote, { color: colors.textMuted }]}>
          Your Digital Hostel Experience • HostelOS
        </Text>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    paddingHorizontal: 20,
    justifyContent: 'space-between',
  },
  header: {
    alignItems: 'center',
  },
  subtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 20,
    maxWidth: 300,
  },
  features: {
    marginVertical: 24,
  },
  featureCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginVertical: 7,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  featureText: {
    flex: 1,
  },
  featureTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
    marginBottom: 4,
  },
  featureDesc: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
  },
  footer: {
    marginTop: 8,
  },
  footerNote: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 10,
  },
});
