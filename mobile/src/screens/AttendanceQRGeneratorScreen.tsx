import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert } from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, QRTokenResponse } from '../types';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

type QRGenRouteProp = RouteProp<RootStackParamList, 'AttendanceQRGenerator'>;

export const AttendanceQRGeneratorScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const route = useRoute<QRGenRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { sessionId, hostelId } = route.params;

  const [qrToken, setQrToken] = useState<QRTokenResponse | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(45);
  const [report, setReport] = useState<any>(null);

  const timerRef = useRef<any>(null);

  const fetchNewQR = async () => {
    try {
      const res = await mainApi.post('/attendance/qr/generate', {
        session_id: sessionId,
        hostel_id: hostelId,
      });
      setQrToken(res.data);
      setTimeLeft(res.data.expires_in_seconds || 45);
    } catch (e: any) {
      console.warn('Error generating QR token:', e);
    }
  };

  const fetchLiveSessionReport = async () => {
    try {
      const res = await mainApi.get(`/attendance/session/${sessionId}/report`);
      setReport(res.data);
    } catch (e) {
      console.warn('Error fetching session report:', e);
    }
  };

  useEffect(() => {
    fetchNewQR();
    fetchLiveSessionReport();

    const reportInterval = setInterval(fetchLiveSessionReport, 5000);

    return () => {
      clearInterval(reportInterval);
      if (timerRef.current) clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);

    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          fetchNewQR();
          return 45;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrToken?.token]);

  const handleCloseSession = async () => {
    Alert.alert('Close Roll Call', 'Are you sure you want to conclude roll call for this session?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Close Session',
        style: 'destructive',
        onPress: async () => {
          try {
            await mainApi.post(`/attendance/sessions/${sessionId}/close`);
            Alert.alert('Session Closed', 'Roll call closed. No further check-ins permitted.');
            navigation.goBack();
          } catch (e: any) {
            Alert.alert('Error', e.response?.data?.detail || 'Failed to close session');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <Header
        title="Dynamic Roll Call QR"
        subtitle={`Hostel: ${hostelId}`}
        onBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Dynamic QR Presentation Box */}
        <Card style={styles.qrCard}>
          <View style={styles.qrHeader}>
            <View>
              <Text style={styles.qrTitle}>Live Attendance QR</Text>
              <Text style={styles.qrSubtitle}>Project this screen to students</Text>
            </View>
            <View style={[styles.timerBadge, timeLeft <= 10 && styles.timerUrgent]}>
              <Text style={styles.timerText}>{timeLeft}s</Text>
            </View>
          </View>

          {/* Visual QR Code Display */}
          <View style={styles.qrBox}>
            <View style={styles.qrPatternSim}>
              <Text style={styles.qrSimIcon}>📱</Text>
              <Text style={styles.qrTokenText} numberOfLines={2}>
                {qrToken ? qrToken.token.substring(0, 24) + '...' : 'Generating Cryptographic Token...'}
              </Text>
              <Text style={styles.securitySeal}>ENCRYPTED DYNAMIC QR &bull; 45S EXPIRY</Text>
            </View>
          </View>

          <View style={styles.progressContainer}>
            <View style={[styles.progressBar, { width: `${(timeLeft / 45) * 100}%` }]} />
          </View>

          <Text style={styles.helperText}>
            This token automatically changes every 45 seconds to prevent replay and proxy attendance. Students must be inside the hostel GPS geofence.
          </Text>

          <Button
            title="Force Refresh QR Now"
            variant="outline"
            onPress={fetchNewQR}
            style={{ marginTop: 8 }}
          />
        </Card>

        {/* Live Attendance Audit Feed */}
        <Text style={styles.sectionTitle}>
          Live Check-ins ({report?.total_marked || 0} Students)
        </Text>
        <Card>
          {report?.records && report.records.length > 0 ? (
            report.records.map((rec: any, idx: number) => (
              <View key={rec._id || idx} style={styles.attendeeRow}>
                <View style={styles.attendeeInfo}>
                  <Text style={styles.attendeeName}>{rec.student_name || 'Resident Student'}</Text>
                  <Text style={styles.attendeeReg}>
                    {rec.registration_number || 'REG2026'} &bull; Marked {rec.marked_at?.substring(11, 16)} UTC
                  </Text>
                </View>
                <Badge
                  label={rec.status === 'present' ? 'Present' : 'Late'}
                  variant={rec.status === 'present' ? 'success' : 'warning'}
                />
              </View>
            ))
          ) : (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>Waiting for students to scan...</Text>
            </View>
          )}
        </Card>

        <View style={styles.actions}>
          <Button
            title="Conclude Attendance Session"
            variant="danger"
            onPress={handleCloseSession}
          />
        </View>
      </ScrollView>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingBottom: 32,
  },
  qrCard: {
    padding: 20,
    marginTop: 12,
    alignItems: 'center',
  },
  qrHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 16,
  },
  qrTitle: {
    fontSize: 18,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  qrSubtitle: {
    fontFamily: fontFamilies.regular, fontSize: 12,
    color: colors.textMuted,
  },
  timerBadge: {
    backgroundColor: colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  timerUrgent: {
    backgroundColor: colors.error,
  },
  timerText: {
    color: colors.onAccent,
    fontFamily: fontFamilies.bold,
    fontSize: 14,
  },
  qrBox: {
    width: 220,
    height: 220,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.borderDark,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    marginVertical: 12,
  },
  qrPatternSim: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrSimIcon: {
    fontFamily: fontFamilies.regular, fontSize: 48,
    marginBottom: 8,
  },
  qrTokenText: {
    fontSize: 11,
    fontFamily: fontFamilies.medium,
    color: colors.textSecondary,
    textAlign: 'center',
    fontWeight: '600',
  },
  securitySeal: {
    fontSize: 9,
    fontFamily: fontFamilies.bold,
    color: colors.accent,
    letterSpacing: 0.8,
    marginTop: 10,
    textAlign: 'center',
  },
  progressContainer: {
    width: '100%',
    height: 6,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: 3,
    overflow: 'hidden',
    marginVertical: 8,
  },
  progressBar: {
    height: '100%',
    backgroundColor: colors.accent,
  },
  helperText: {
    fontFamily: fontFamilies.regular, fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 16,
    marginVertical: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontFamily: fontFamilies.bold,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 8,
  },
  attendeeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  attendeeInfo: {
    flex: 1,
  },
  attendeeName: {
    fontSize: 14,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  attendeeReg: {
    fontFamily: fontFamilies.regular, fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  emptyState: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontFamily: fontFamilies.regular, fontSize: 13,
    color: colors.textMuted,
  },
  actions: {
    paddingHorizontal: 16,
    marginTop: 12,
  },
});
