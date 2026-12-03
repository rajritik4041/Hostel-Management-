import React, { useState, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Alert, RefreshControl, Modal, ScrollView
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { mainApi } from '../services/api';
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

const FINE_CATEGORIES = [
  'Late Entry',
  'Hostel Rule Violation',
  'Room Damage',
  'Furniture Damage',
  'Mess Related Fine',
  'Cleaning / Maintenance',
  'Other',
];

export const FinesScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const isStaff = user?.role === 'super_admin' || user?.role === 'warden' || user?.role === 'assistant_warden';
  const canCancel = user?.role === 'super_admin' || user?.role === 'warden';

  const [fines, setFines] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('');
  const [loading, setLoading] = useState(false);

  // Impose Fine Modal (Staff only)
  const [modalVisible, setModalVisible] = useState(false);
  const [students, setStudents] = useState<any[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [category, setCategory] = useState(FINE_CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date(Date.now() + 7 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchFines = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.append('status', statusFilter);
      if (isStaff && yearFilter) params.append('academic_year', yearFilter);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const [finesResult, sumResult] = await Promise.allSettled([
        mainApi.get(`/fines${qs}`),
        mainApi.get('/fines/summary'),
      ]);
      if (finesResult.status === 'rejected') {
        throw finesResult.reason;
      }
      const list = finesResult.value.data || [];
      setFines(list);
      if (sumResult.status === 'fulfilled') {
        setSummary(sumResult.value.data);
      } else {
        const pendingAmt = list.reduce(
          (acc: number, f: any) => acc + (String(f.status).toUpperCase() === 'PAID' || String(f.status).toUpperCase() === 'CANCELLED' ? 0 : Number(f.outstanding_amount ?? f.amount ?? 0)),
          0
        );
        const paidAmt = list.reduce(
          (acc: number, f: any) => acc + (String(f.status).toUpperCase() === 'PAID' ? Number(f.amount ?? 0) : Number(f.paid_amount ?? 0)),
          0
        );
        setSummary({
          total_fines: list.length,
          total_amount: pendingAmt + paidAmt,
          paid_amount: paidAmt,
          pending_amount: pendingAmt,
          overdue_amount: 0,
        });
      }
    } catch (e: any) {
      Alert.alert('Error Loading Fines', e.response?.data?.detail || e.message || 'Could not load fines from server.');
    } finally {
      setLoading(false);
    }
  };

  const fetchStudentsForPicker = async (q = '') => {
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.append('q', q.trim());
      if (user?.hostel_id && user.role !== 'super_admin') {
        params.append('hostel_id', user.hostel_id);
      }
      const res = await mainApi.get(`/students?${params.toString()}`);
      setStudents(res.data || []);
    } catch {
      setStudents([]);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchFines();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [statusFilter, yearFilter])
  );

  const openImposeModal = () => {
    setSelectedStudent(null);
    setStudentSearch('');
    setAmount('');
    setDescription('');
    setRemarks('');
    setModalVisible(true);
    fetchStudentsForPicker();
  };

  const handleImposeFine = async () => {
    if (!selectedStudent) {
      Alert.alert('Select Student', 'Please select a student to impose the fine on.');
      return;
    }
    const parsedAmt = parseFloat(amount);
    if (isNaN(parsedAmt) || parsedAmt <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid positive fine amount.');
      return;
    }
    if (!description.trim()) {
      Alert.alert('Reason Required', 'Please enter the reason for this fine.');
      return;
    }

    setSubmitting(true);
    try {
      await mainApi.post('/fines', {
        student_id: selectedStudent.id,
        hostel_id: selectedStudent.hostel_id || user?.hostel_id || 'hostel-bh1',
        room_number: selectedStudent.room_number || null,
        category,
        description: description.trim(),
        amount: parsedAmt,
        issue_date: `${issueDate}T00:00:00`,
        due_date: `${dueDate}T23:59:59`,
        remarks: remarks.trim() || null,
      });
      Alert.alert('Fine Imposed', `₹${parsedAmt} fine issued to ${selectedStudent.full_name}.`);
      setModalVisible(false);
      await fetchFines();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to impose fine.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelFine = (fineId: string) => {
    Alert.alert('Cancel Fine', 'Are you sure you want to cancel this fine?', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Yes, Cancel Fine',
        style: 'destructive',
        onPress: async () => {
          try {
            await mainApi.put(`/fines/${fineId}/cancel`, { reason: 'Cancelled by Warden/Admin' });
            Alert.alert('Cancelled', 'Fine has been cancelled.');
            fetchFines();
          } catch (e: any) {
            Alert.alert('Error', e.response?.data?.detail || 'Could not cancel fine.');
          }
        },
      },
    ]);
  };

  const handleDispute = (fineId: string) => {
    if (Alert.prompt) {
      Alert.prompt('Dispute Fine', 'State your reason for disputing this penalty:', async (reason) => {
        if (!reason) return;
        try {
          await mainApi.post(`/fines/${fineId}/dispute`, { dispute_reason: reason });
          Alert.alert('Dispute Submitted', 'The hostel warden will review your explanation.');
          fetchFines();
        } catch {
          Alert.alert('Error submitting dispute');
        }
      });
    } else {
      Alert.alert('Confirm Dispute', 'Submit this fine for Warden review?', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Submit Dispute',
          onPress: async () => {
            try {
              await mainApi.post(`/fines/${fineId}/dispute`, { dispute_reason: 'Requested warden review from mobile app.' });
              Alert.alert('Dispute Submitted', 'The hostel warden will review your explanation.');
              fetchFines();
            } catch {
              Alert.alert('Error submitting dispute');
            }
          },
        },
      ]);
    }
  };

  const renderFine = ({ item }: { item: any }) => {
    const st = String(item.status || 'PENDING').toUpperCase();
    const isPaid = st === 'PAID';
    const isCancelled = st === 'CANCELLED';
    const isPayable = !isPaid && !isCancelled && Number(item.outstanding_amount ?? item.amount) > 0;
    const outstanding = Number(item.outstanding_amount ?? (isPaid ? 0 : item.amount) ?? 0);
    const paidAmt = Number(item.paid_amount ?? (isPaid ? item.amount : 0) ?? 0);

    return (
      <Card style={styles.card}>
        <View style={styles.row}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Text style={styles.category}>{item.category}</Text>
            {isStaff && (
              <Text style={styles.studentName}>
                {item.student_name || 'Student'} {item.registration_number ? `(${item.registration_number})` : ''} &bull; {item.hostel_id}
              </Text>
            )}
            <Text style={styles.desc}>{item.description}</Text>
            {item.remarks ? <Text style={styles.remarks}>Note: {item.remarks}</Text> : null}
          </View>
          <Badge
            label={st.replace('_', ' ')}
            variant={isPaid ? 'success' : st === 'OVERDUE' || st === 'PENDING' ? 'danger' : 'warning'}
          />
        </View>

        <View style={styles.detailsRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.issuedText}>
              Fine ID: {item.id?.slice(-8).toUpperCase()} &bull; By {item.issued_by}
            </Text>
            <Text style={styles.issuedText}>
              Issued: {item.issue_date?.substring(0, 10) || '-'} &bull; Due: {item.due_date?.substring(0, 10) || '-'}
            </Text>
            {paidAmt > 0 && (
              <Text style={[styles.issuedText, { color: colors.success, fontFamily: fontFamilies.bold }]}>
                Paid: ₹{paidAmt.toFixed(0)} &bull; Outstanding: ₹{outstanding.toFixed(0)}
              </Text>
            )}
          </View>
          <Text style={[styles.amount, isPaid && { color: colors.success }]}>
            ₹{(isPaid ? Number(item.amount || 0) : outstanding).toFixed(0)}
          </Text>
        </View>

        {!isStaff && isPayable ? (
          <View style={styles.actionRow}>
            <TouchableOpacity onPress={() => handleDispute(item.id)} style={styles.disputeBtn}>
              <Text style={styles.disputeText}>Submit Dispute</Text>
            </TouchableOpacity>

            <Button
              title={`Pay ₹${outstanding.toFixed(0)}`}
              onPress={() => navigation.navigate('RazorpayCheckout', {
                fineId: item.id,
                amount: outstanding,
                title: item.category,
              })}
              style={styles.payBtn}
            />
          </View>
        ) : isStaff && isPayable && canCancel ? (
          <TouchableOpacity onPress={() => handleCancelFine(item.id)} style={styles.cancelBtn}>
            <Text style={styles.cancelBtnText}>Cancel Fine</Text>
          </TouchableOpacity>
        ) : isPaid ? (
          <View style={styles.paidReceiptBox}>
            <Text style={styles.paidText}>✓ Settled via Razorpay &bull; Paid on {item.paid_at?.substring(0, 10) || 'Verified'}</Text>
          </View>
        ) : null}
      </Card>
    );
  };

  return (
    <View style={styles.container}>
      <Header
        title={isStaff ? 'Fine Management' : 'Hostel Fines & Dues'}
        subtitle={isStaff ? 'Impose & Track Student Penalties' : 'Pending & Paid Penalties'}
        onBack={() => navigation.goBack()}
        rightAction={isStaff ? { label: '+ Impose Fine', onPress: openImposeModal } : undefined}
      />

      <FlatList
        data={fines}
        keyExtractor={(item) => item.id}
        renderItem={renderFine}
        contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 20) + 32 }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchFines} colors={[colors.primary]} />}
        ListHeaderComponent={
          summary ? (
            <View style={styles.summaryWrap}>
              <View style={styles.summaryRow}>
                <StatWidget label="Pending" value={`₹${summary.pending_amount || 0}`} color={colors.error} />
                <StatWidget label="Paid" value={`₹${summary.paid_amount || 0}`} color={colors.success} />
                <StatWidget label="Overdue" value={`₹${summary.overdue_amount || 0}`} color={colors.warning} />
              </View>
              {isStaff && (
                <Text style={styles.summaryMeta}>
                  Total Fines Issued: {summary.total_fines || 0} &bull; Total Amount: ₹{summary.total_amount || 0}
                </Text>
              )}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 4 }}>
                {['ALL', 'PENDING', 'OVERDUE', 'PAID'].map((st) => (
                  <TouchableOpacity
                    key={st}
                    style={[styles.catChip, statusFilter === st && styles.catChipActive]}
                    onPress={() => setStatusFilter(st)}
                  >
                    <Text style={[styles.catChipText, statusFilter === st && styles.catChipTextActive]}>{st}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              {isStaff && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 4 }}>
                  {['', ...ACADEMIC_YEAR_FILTERS].map((yr) => (
                    <TouchableOpacity
                      key={yr || 'all-yrs'}
                      style={[styles.catChip, yearFilter === yr && styles.catChipActive]}
                      onPress={() => setYearFilter(yr)}
                    >
                      <Text style={[styles.catChipText, yearFilter === yr && styles.catChipTextActive]}>{yr || 'All Years'}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>🎉</Text>
            <Text style={styles.emptyTitle}>No Fines or Penalties</Text>
            <Text style={styles.emptyDesc}>
              {isStaff ? 'No fines have been issued for this hostel yet.' : 'Your hostel account has zero outstanding penalties.'}
            </Text>
          </View>
        }
      />

      {/* Impose Fine Modal (Warden / Admin) */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Impose Student Fine</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Text style={styles.closeBtn}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
              <Text style={styles.fieldLabel}>1. Select Student *</Text>
              <View style={styles.searchRow}>
                <Input
                  placeholder="Search student name or reg no..."
                  value={studentSearch}
                  onChangeText={(t) => {
                    setStudentSearch(t);
                    fetchStudentsForPicker(t);
                  }}
                  style={{ flex: 1, marginBottom: 0 }}
                />
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 8 }} contentContainerStyle={{ gap: 8 }}>
                {students.slice(0, 15).map((stu) => {
                  const active = selectedStudent?.id === stu.id;
                  return (
                    <TouchableOpacity
                      key={stu.id}
                      style={[styles.stuChip, active && styles.stuChipActive]}
                      onPress={() => setSelectedStudent(stu)}
                    >
                      <Text style={[styles.stuChipText, active && styles.stuChipTextActive]}>
                        {stu.full_name} ({stu.registration_number || stu.room_number || 'STU'})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {selectedStudent && (
                <Text style={styles.selectedInfo}>
                  Selected: {selectedStudent.full_name} &bull; {selectedStudent.hostel_id} &bull; Room {selectedStudent.room_number || 'N/A'}
                </Text>
              )}

              <Text style={styles.fieldLabel}>2. Fine Category *</Text>
              <View style={styles.catGrid}>
                {FINE_CATEGORIES.map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.catChip, category === cat && styles.catChipActive]}
                    onPress={() => setCategory(cat)}
                  >
                    <Text style={[styles.catChipText, category === cat && styles.catChipTextActive]}>{cat}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input
                label="3. Fine Amount (₹) *"
                placeholder="e.g. 500"
                keyboardType="numeric"
                value={amount}
                onChangeText={setAmount}
              />

              <Input
                label="4. Fine Reason / Description *"
                placeholder="Explain the violation or damage..."
                value={description}
                onChangeText={setDescription}
              />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Input label="Issue Date" value={issueDate} onChangeText={setIssueDate} placeholder="YYYY-MM-DD" />
                </View>
                <View style={{ flex: 1 }}>
                  <Input label="Payment Deadline *" value={dueDate} onChangeText={setDueDate} placeholder="YYYY-MM-DD" />
                </View>
              </View>

              <Input
                label="Optional Remarks"
                placeholder="Additional notes..."
                value={remarks}
                onChangeText={setRemarks}
              />

              <Button title="Submit Fine" onPress={handleImposeFine} loading={submitting} style={{ marginTop: 10 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { paddingVertical: 10 },
  summaryWrap: { paddingHorizontal: 12, marginBottom: 8 },
  summaryRow: { flexDirection: 'row', gap: 4 },
  summaryMeta: { fontSize: 12, color: colors.textSecondary, fontFamily: fontFamilies.semibold, textAlign: 'center', marginTop: 6 },
  card: { padding: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  category: { fontSize: 16, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  studentName: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.primary, marginTop: 2 },
  desc: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  remarks: { fontFamily: fontFamilies.regular, fontSize: 11, color: colors.textMuted, fontStyle: 'italic', marginTop: 2 },
  detailsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 10, backgroundColor: colors.surfaceSubtle, padding: 10, borderRadius: 8 },
  issuedText: { fontFamily: fontFamilies.regular, fontSize: 11, color: colors.textMuted },
  amount: { fontSize: 18, fontFamily: fontFamilies.bold, color: colors.error, marginLeft: 8 },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  disputeBtn: { paddingVertical: 8, paddingHorizontal: 12 },
  disputeText: { fontSize: 12, color: colors.textSecondary, fontFamily: fontFamilies.bold },
  payBtn: { paddingHorizontal: 20 },
  cancelBtn: { alignSelf: 'flex-end', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.errorSoft },
  cancelBtnText: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.error },
  paidReceiptBox: { backgroundColor: colors.successSoft, padding: 8, borderRadius: 8, marginTop: 4 },
  paidText: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.success },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', padding: 40 },
  emptyIcon: { fontFamily: fontFamilies.regular, fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 16, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  emptyDesc: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: 6 },
  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalContent: { backgroundColor: colors.modalBackground, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '90%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 18, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  closeBtn: { fontFamily: fontFamilies.regular, fontSize: 20, color: colors.textMuted, padding: 4 },
  fieldLabel: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.textSecondary, marginTop: 8, marginBottom: 4 },
  searchRow: { flexDirection: 'row', alignItems: 'center' },
  stuChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.border },
  stuChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  stuChipText: { fontSize: 12, fontFamily: fontFamilies.semibold, color: colors.textPrimary },
  stuChipTextActive: { color: colors.onAccent },
  selectedInfo: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.success, marginBottom: 8 },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  catChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.border },
  catChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  catChipText: { fontSize: 11, fontFamily: fontFamilies.semibold, color: colors.textSecondary },
  catChipTextActive: { color: colors.onAccent },
});
