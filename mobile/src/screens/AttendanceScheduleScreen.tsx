import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Linking, Switch
} from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { mainApi } from '../services/api';
import { config } from '../config/constants';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

export const AttendanceScheduleScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const route = useRoute<RouteProp<RootStackParamList, 'AttendanceSchedule'>>();
  const navigation = useNavigation();
  const { user } = useAuth();

  const [hostelId, setHostelId] = useState(route.params?.hostelId || user?.hostel_id || 'hostel-bh1');
  const [hostels, setHostels] = useState<any[]>([]);
  const [startTime, setStartTime] = useState('20:00');
  const [endTime, setEndTime] = useState('22:30');
  const [lateTime, setLateTime] = useState('21:30');
  const [requireFace, setRequireFace] = useState(true);
  const [allowFallback, setAllowFallback] = useState(true);
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);

  // Reports
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [reportData, setReportData] = useState<any>(null);

  const isSuperAdmin = user?.role === 'super_admin';

  useEffect(() => {
    loadHostelsAndSchedule();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostelId]);

  useEffect(() => {
    loadReport();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostelId, period]);

  const loadHostelsAndSchedule = async () => {
    try {
      if (isSuperAdmin && hostels.length === 0) {
        const hRes = await mainApi.get('/hostels');
        setHostels(hRes.data || []);
      }
      const res = await mainApi.get(`/attendance/schedules/${hostelId}`);
      setStartTime(res.data.start_time || '20:00');
      setEndTime(res.data.end_time || '22:30');
      setLateTime(res.data.late_time || '');
      setRequireFace(res.data.require_face_verification ?? true);
      setAllowFallback(res.data.allow_manual_fallback ?? true);
    } catch (e) {
      console.warn('Error loading schedule:', e);
    }
  };

  const loadReport = async () => {
    try {
      const res = await mainApi.get(`/attendance/reports/summary?hostel_id=${hostelId}&period=${period}`);
      setReportData(res.data);
    } catch (e) {
      console.warn('Error loading report:', e);
    }
  };

  const handleSaveSchedule = async () => {
    const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!hhmmRegex.test(startTime.trim()) || !hhmmRegex.test(endTime.trim())) {
      Alert.alert('Invalid Time Format', 'Please enter valid 24-hour times in HH:MM format (e.g., 20:00 or 01:30).');
      return;
    }
    if (lateTime.trim() && !hhmmRegex.test(lateTime.trim())) {
      Alert.alert('Invalid Late Cutoff', 'Late cutoff must be HH:MM (e.g., 21:30).');
      return;
    }
    setSaving(true);
    try {
      await mainApi.put(`/attendance/schedules/${hostelId}`, {
        start_time: startTime.trim(),
        end_time: endTime.trim(),
        late_time: lateTime.trim() || null,
        require_face_verification: requireFace,
        allow_manual_fallback: allowFallback,
        is_override: isSuperAdmin,
        remarks: remarks.trim() || 'Schedule updated via mobile app',
      });
      Alert.alert(
        'Schedule Saved',
        `Attendance window for ${hostelId} updated to ${startTime} – ${endTime} IST (midnight/overnight supported).`
      );
      setRemarks('');
    } catch (e: any) {
      Alert.alert('Update Failed', e.response?.data?.detail || 'You may lack permission to modify this schedule.');
    } finally {
      setSaving(false);
    }
  };

  const handleStartCustomSession = async () => {
    setSaving(true);
    try {
      await mainApi.post('/attendance/sessions', {
        hostel_id: hostelId,
        session_name: `Roll Call (${startTime} - ${endTime})`,
        start_time: startTime.trim(),
        end_time: endTime.trim(),
        late_time: lateTime.trim() || null,
        mode: 'check-in',
      });
      Alert.alert('Session Active', `Roll call session started for ${hostelId} (${startTime} – ${endTime} IST).`);
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to start session');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = (type: 'csv' | 'pdf') => {
    const url =
      type === 'csv'
        ? `${config.apiBaseUrl}/dashboard/export/attendance.csv?hostel_id=${hostelId}`
        : `${config.apiBaseUrl}/attendance/reports/export.pdf?hostel_id=${hostelId}&period=${period}`;
    Linking.openURL(url).catch(() =>
      Alert.alert('Export Ready', `Report endpoint:\n${url}`)
    );
  };

  return (
    <View style={styles.container}>
      <Header
        title="Attendance Schedule & Reports"
        subtitle={`Hostel: ${hostelId} (Asia/Kolkata)`}
        onBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {isSuperAdmin && hostels.length > 0 && (
          <Card>
            <Text style={styles.sectionTitle}>Select Hostel</Text>
            <View style={styles.rowGap}>
              {hostels.map((h: any) => (
                <TouchableOpacity
                  key={h.hostel_id}
                  style={[styles.chip, hostelId === h.hostel_id && styles.chipActive]}
                  onPress={() => setHostelId(h.hostel_id)}
                >
                  <Text style={[styles.chipTxt, hostelId === h.hostel_id && styles.chipTxtActive]}>{h.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </Card>
        )}

        <Card>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Flexible Roll Call Window</Text>
            <Badge label="IST / Overnight OK" variant="primary" />
          </View>
          <Text style={styles.desc}>
            Configure custom start and closing times. Overnight schedules (e.g. 22:00 to 02:00) are handled automatically. All changes are audit-logged.
          </Text>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Input label="Start Time (HH:MM)" value={startTime} onChangeText={setStartTime} placeholder="20:00" />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="Closing Time (HH:MM)" value={endTime} onChangeText={setEndTime} placeholder="22:30" />
            </View>
          </View>

          <Input label="Late Cutoff (HH:MM, optional)" value={lateTime} onChangeText={setLateTime} placeholder="21:30" />
          <Input label="Change Remarks (for Audit Log)" value={remarks} onChangeText={setRemarks} placeholder="Reason for schedule adjustment" />

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Require Face Verification</Text>
            <Switch value={requireFace} onValueChange={setRequireFace} trackColor={{ true: colors.primary }} />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Allow Manual Staff Fallback</Text>
            <Switch value={allowFallback} onValueChange={setAllowFallback} trackColor={{ true: colors.primary }} />
          </View>

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <Button title="Save Schedule" onPress={handleSaveSchedule} loading={saving} style={{ flex: 1 }} />
            <Button title="Start Session Now" variant="secondary" onPress={handleStartCustomSession} loading={saving} style={{ flex: 1 }} />
          </View>
        </Card>

        {/* Reports & Export */}
        <Card style={{ marginTop: 12 }}>
          <Text style={styles.sectionTitle}>Attendance Reports</Text>
          <View style={styles.rowGap}>
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <TouchableOpacity
                key={p}
                style={[styles.chip, period === p && styles.chipActive]}
                onPress={() => setPeriod(p)}
              >
                <Text style={[styles.chipTxt, period === p && styles.chipTxtActive]}>{p.toUpperCase()}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {reportData && (
            <View style={styles.statsGrid}>
              <View style={[styles.statBox, { backgroundColor: colors.successSoft }]}>
                <Text style={[styles.statNum, { color: colors.success }]}>{reportData.counts?.present || 0}</Text>
                <Text style={styles.statLbl}>Present</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: colors.warningSoft }]}>
                <Text style={[styles.statNum, { color: colors.warning }]}>{reportData.counts?.late || 0}</Text>
                <Text style={styles.statLbl}>Late</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: colors.errorSoft }]}>
                <Text style={[styles.statNum, { color: colors.error }]}>{reportData.counts?.absent || 0}</Text>
                <Text style={styles.statLbl}>Absent</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: colors.infoSoft }]}>
                <Text style={[styles.statNum, { color: colors.info }]}>{reportData.counts?.excused || 0}</Text>
                <Text style={styles.statLbl}>Excused</Text>
              </View>
            </View>
          )}

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <Button title="Export CSV" variant="outline" onPress={() => handleExport('csv')} style={{ flex: 1 }} />
            <Button title="Export PDF" variant="outline" onPress={() => handleExport('pdf')} style={{ flex: 1 }} />
          </View>
        </Card>
      </ScrollView>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: 40, paddingTop: 8 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  sectionTitle: { fontSize: 16, fontFamily: fontFamilies.bold, color: colors.textPrimary, marginBottom: 6 },
  desc: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textSecondary, lineHeight: 17, marginBottom: 12 },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipTxt: { fontSize: 12, fontFamily: fontFamilies.semibold, color: colors.textSecondary },
  chipTxtActive: { color: colors.onAccent },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  switchLabel: { fontSize: 13, fontFamily: fontFamilies.semibold, color: colors.textPrimary },
  statsGrid: { flexDirection: 'row', gap: 8, marginTop: 14 },
  statBox: { flex: 1, padding: 10, borderRadius: 10, alignItems: 'center' },
  statNum: { fontSize: 18, fontFamily: fontFamilies.bold },
  statLbl: { fontSize: 11, fontFamily: fontFamilies.semibold, color: colors.textSecondary, marginTop: 2 },
});
