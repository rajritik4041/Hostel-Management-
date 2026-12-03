import React, { useState, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Modal, Alert, RefreshControl, ScrollView, Linking
} from 'react-native';
import { useRoute, useNavigation, RouteProp, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { mainApi } from '../services/api';
import { config } from '../config/constants';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { StatWidget } from '../components/StatWidget';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';
import { ACADEMIC_YEAR_FILTERS } from '../config/academics';

type HistoryRouteProp = RouteProp<RootStackParamList, 'AttendanceHistory'>;

export const AttendanceHistoryScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const route = useRoute<HistoryRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const isStaff = user?.role === 'warden' || user?.role === 'super_admin' || user?.role === 'assistant_warden';
  const [selectedHostel, setSelectedHostel] = useState<string>(route.params?.hostelId || user?.hostel_id || '');
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const now = new Date();
    const istOffsetMs = 5.5 * 3600 * 1000;
    return new Date(now.getTime() + istOffsetMs).toISOString().slice(0, 10);
  });
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  const [records, setRecords] = useState<any[]>([]);
  const [counts, setCounts] = useState<any>({ present: 0, late: 0, absent: 0, excused: 0 });
  const [loading, setLoading] = useState(false);

  // Manual Correction Modal
  const [correctionModal, setCorrectionModal] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<any>(null);
  const [newStatus, setNewStatus] = useState('present');
  const [remarks, setRemarks] = useState('');

  const fetchRecords = async () => {
    setLoading(true);
    try {
      if (!isStaff) {
        const res = await mainApi.get('/attendance/student/me');
        setRecords(res.data || []);
        return;
      }

      if (period === 'daily') {
        const params = new URLSearchParams();
        params.append('date', selectedDate);
        if (selectedHostel) params.append('hostel_id', selectedHostel);
        if (statusFilter !== 'ALL') params.append('status', statusFilter.toLowerCase());
        if (yearFilter) params.append('academic_year', yearFilter);
        if (searchQuery.trim()) params.append('q', searchQuery.trim());
        const res = await mainApi.get(`/attendance/reports/date-wise?${params.toString()}`);
        setCounts(res.data?.counts || { present: 0, late: 0, absent: 0, excused: 0 });
        setRecords(res.data?.rows || []);
      } else {
        const params = new URLSearchParams();
        params.append('period', period);
        if (selectedHostel) params.append('hostel_id', selectedHostel);
        if (statusFilter !== 'ALL') params.append('status', statusFilter.toLowerCase());
        if (yearFilter) params.append('academic_year', yearFilter);
        if (searchQuery.trim()) params.append('q', searchQuery.trim());
        const res = await mainApi.get(`/attendance/reports/summary?${params.toString()}`);
        setCounts(res.data?.counts || { present: 0, late: 0, absent: 0, excused: 0 });
        setRecords(res.data?.records || []);
      }
    } catch (e: any) {
      Alert.alert('Report Error', e.response?.data?.detail || 'Could not load attendance records.');
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchRecords();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [period, selectedDate, selectedHostel, statusFilter, yearFilter])
  );

  const handleManualCorrection = async () => {
    if (!selectedRecord || !selectedRecord.has_record && period === 'daily' && String(selectedRecord.id).startsWith('absent_')) {
      Alert.alert('No Check-In Record', 'Only existing attendance records can be overridden.');
      return;
    }
    try {
      await mainApi.post('/attendance/manual-correction', {
        record_id: selectedRecord.id,
        new_status: newStatus,
        remarks: remarks || 'Manual verification by warden',
      });
      Alert.alert('Correction Saved', `Record updated to ${newStatus}`);
      setCorrectionModal(false);
      fetchRecords();
    } catch (e: any) {
      Alert.alert('Correction Failed', e.response?.data?.detail || 'Failed to update record');
    }
  };

  const handleExport = (type: 'csv' | 'pdf') => {
    const qs = selectedHostel ? `?hostel_id=${selectedHostel}&period=${period}` : `?period=${period}`;
    const url =
      type === 'csv'
        ? `${config.apiBaseUrl}/dashboard/export/attendance.csv${selectedHostel ? `?hostel_id=${selectedHostel}` : ''}`
        : `${config.apiBaseUrl}/attendance/reports/export.pdf${qs}`;
    Linking.openURL(url).catch(() => Alert.alert('Export', `Report URL: ${url}`));
  };

  const renderRecord = ({ item }: { item: any }) => {
    const st = String(item.status || 'present').toLowerCase();
    const isPresent = st === 'present';
    const isLate = st === 'late';
    const isExcused = st === 'excused';
    const displayName = item.student_name || 'Student';
    const displayRoll = item.roll_number || item.registration_number || '';
    const displayTime = item.check_in_time || item.marked_at_ist || (item.marked_at ? `${item.marked_at.substring(11, 16)} UTC` : '--');

    return (
      <Card style={styles.card}>
        <View style={styles.row}>
          <View style={{ flex: 1, marginRight: 8 }}>
            {isStaff ? (
              <Text style={styles.stuTitle}>
                {displayName} {displayRoll ? `(${displayRoll})` : ''}
              </Text>
            ) : null}
            <Text style={styles.date}>
              {item.attendance_date} {item.hostel_id ? `• ${item.hostel_id}` : ''}
            </Text>
            <Text style={styles.time}>Check-in: {displayTime}</Text>
          </View>
          <Badge
            label={st.toUpperCase()}
            variant={isPresent ? 'success' : isLate ? 'warning' : isExcused ? 'info' : 'danger'}
          />
        </View>

        {!isStaff && (
          <View style={styles.verificationRow}>
            <Text style={styles.verificationText}>
              ✓ 4-Point GPS Geofence &bull; {item.identity_method || 'face_geofence'}
            </Text>
          </View>
        )}

        {isStaff && !String(item.id).startsWith('absent_') ? (
          <TouchableOpacity
            style={styles.correctBtn}
            onPress={() => {
              setSelectedRecord(item);
              setNewStatus(st);
              setRemarks('');
              setCorrectionModal(true);
            }}
          >
            <Text style={styles.correctText}>Manual Correction / Override ›</Text>
          </TouchableOpacity>
        ) : null}
      </Card>
    );
  };

  return (
    <View style={styles.container}>
      <Header
        title={isStaff ? 'Attendance Reports' : 'My Attendance History'}
        subtitle={isStaff ? `${period.toUpperCase()} • ${selectedHostel || 'All Hostels'}` : 'IST Roll Call Records'}
        onBack={() => navigation.goBack()}
      />

      <FlatList
        data={records}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderRecord}
        contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 20) + 32 }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchRecords} colors={[colors.primary]} />}
        ListHeaderComponent={
          isStaff ? (
            <View style={styles.reportHeader}>
              {/* Period Tabs */}
              <View style={styles.periodRow}>
                {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.periodBtn, period === p && styles.periodBtnActive]}
                    onPress={() => setPeriod(p)}
                  >
                    <Text style={[styles.periodTxt, period === p && styles.periodTxtActive]}>{p.toUpperCase()}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }} contentContainerStyle={{ gap: 6 }}>
                {['', ...ACADEMIC_YEAR_FILTERS].map((yr) => (
                  <TouchableOpacity
                    key={yr || 'all-yrs'}
                    style={[styles.periodBtn, yearFilter === yr && styles.periodBtnActive, { paddingHorizontal: 12 }]}
                    onPress={() => setYearFilter(yr)}
                  >
                    <Text style={[styles.periodTxt, yearFilter === yr && styles.periodTxtActive]}>{yr || 'All Years'}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {/* Date + Search */}
              <View style={{ paddingHorizontal: 16 }}>
                {period === 'daily' && (
                  <Input
                    label="Date (IST YYYY-MM-DD)"
                    value={selectedDate}
                    onChangeText={setSelectedDate}
                    placeholder="2026-12-02"
                  />
                )}
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <Input
                    placeholder="Search name or roll number..."
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    style={{ flex: 1, marginBottom: 0 }}
                  />
                  <TouchableOpacity style={styles.searchGoBtn} onPress={fetchRecords}>
                    <Text style={styles.searchGoTxt}>Go</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Hostel Filter */}
              {user?.role === 'super_admin' && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                  {['', 'hostel-bh1', 'hostel-gh1', 'hostel-pg1'].map((hid) => (
                    <TouchableOpacity
                      key={hid || 'all'}
                      style={[styles.filterChip, selectedHostel === hid && styles.filterChipActive]}
                      onPress={() => setSelectedHostel(hid)}
                    >
                      <Text style={[styles.filterTxt, selectedHostel === hid && styles.filterTxtActive]}>
                        {hid || 'All Hostels'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              {/* Status Filter */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                {['ALL', 'PRESENT', 'LATE', 'ABSENT', 'EXCUSED'].map((st) => (
                  <TouchableOpacity
                    key={st}
                    style={[styles.filterChip, statusFilter === st && styles.filterChipActive]}
                    onPress={() => setStatusFilter(st)}
                  >
                    <Text style={[styles.filterTxt, statusFilter === st && styles.filterTxtActive]}>{st}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {/* Summary Stats */}
              <View style={styles.statsRow}>
                <StatWidget label="Present" value={counts.present || 0} color={colors.success} />
                <StatWidget label="Late" value={counts.late || 0} color={colors.warning} />
                <StatWidget label="Absent" value={counts.absent || 0} color={colors.error} />
                <StatWidget label="Excused" value={counts.excused || 0} color={colors.primary} />
              </View>

              {/* Export Buttons */}
              <View style={styles.exportRow}>
                <TouchableOpacity style={styles.exportBtn} onPress={() => handleExport('csv')}>
                  <Text style={styles.exportTxt}>⬇ Export CSV</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.exportBtn} onPress={() => handleExport('pdf')}>
                  <Text style={styles.exportTxt}>📄 Export PDF</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>📋</Text>
            <Text style={styles.emptyTitle}>No Attendance Records Found</Text>
            <Text style={styles.emptyDesc}>Records will appear here once marked during roll call sessions.</Text>
          </View>
        }
      />

      {/* Manual Correction Modal */}
      <Modal visible={correctionModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Manual Attendance Correction</Text>
            <Text style={styles.modalSub}>Date: {selectedRecord?.attendance_date}</Text>

            <View style={styles.statusChips}>
              {['present', 'late', 'excused', 'absent'].map((s) => (
                <TouchableOpacity
                  key={s}
                  style={[styles.chip, newStatus === s && styles.chipActive]}
                  onPress={() => setNewStatus(s)}
                >
                  <Text style={[styles.chipText, newStatus === s && styles.chipTextActive]}>{s}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Input
              label="Correction Justification"
              placeholder="e.g. Valid medical leave certificate approved..."
              value={remarks}
              onChangeText={setRemarks}
            />

            <View style={styles.modalBtns}>
              <Button title="Cancel" variant="ghost" onPress={() => setCorrectionModal(false)} style={{ flex: 1 }} />
              <Button title="Save Override" onPress={handleManualCorrection} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { paddingVertical: 10 },
  reportHeader: { marginBottom: 8 },
  periodRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 10 },
  periodBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  periodBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  periodTxt: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.textSecondary },
  periodTxtActive: { color: colors.onAccent },
  searchGoBtn: { backgroundColor: colors.accent, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10 },
  searchGoTxt: { color: colors.onAccent, fontFamily: fontFamilies.bold, fontSize: 13 },
  filterRow: { paddingHorizontal: 16, gap: 6, marginTop: 8 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  filterChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  filterTxt: { fontSize: 11, fontFamily: fontFamilies.bold, color: colors.textSecondary },
  filterTxtActive: { color: colors.onAccent },
  statsRow: { flexDirection: 'row', paddingHorizontal: 10, marginTop: 10, gap: 2 },
  exportRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 8 },
  exportBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  exportTxt: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  card: { padding: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  stuTitle: { fontSize: 15, fontFamily: fontFamilies.bold, color: colors.textPrimary, marginBottom: 2 },
  date: { fontSize: 13, fontFamily: fontFamilies.semibold, color: colors.textSecondary },
  time: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textMuted, marginTop: 2 },
  verificationRow: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border },
  verificationText: { fontSize: 12, color: colors.success, fontFamily: fontFamilies.semibold },
  correctBtn: { marginTop: 10, backgroundColor: colors.surfaceSubtle, padding: 8, borderRadius: 8, alignItems: 'center' },
  correctText: { fontSize: 12, color: colors.accent, fontFamily: fontFamilies.bold },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', padding: 40 },
  emptyIcon: { fontFamily: fontFamilies.regular, fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 16, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  emptyDesc: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: 6 },
  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: 20 },
  modalBox: { backgroundColor: colors.modalBackground, borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  modalSub: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.textMuted, marginTop: 2, marginBottom: 12 },
  statusChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSubtle },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontSize: 12, fontFamily: fontFamilies.semibold, color: colors.textSecondary, textTransform: 'capitalize' },
  chipTextActive: { color: colors.onAccent },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 8 },
});
