import React, { useState, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Alert, ActivityIndicator
} from 'react-native';
import { useRoute, useNavigation, useFocusEffect, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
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

type TabKey = 'overview' | 'approvals' | 'inspectors' | 'transactions';
type RouteP = RouteProp<RootStackParamList, 'WardenMessDashboard'>;

export const WardenMessDashboardScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const route = useRoute<RouteP>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const hostelId = route.params?.hostelId || user?.hostel_id || 'hostel-bh1';

  const [tab, setTab] = useState<TabKey>('overview');
  const [data, setData] = useState<any>(null);
  const [inspectors, setInspectors] = useState<any[]>([]);
  const [adjustments, setAdjustments] = useState<any[]>([]);
  const [disputes, setDisputes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Create Mess Inspector form
  const [inspName, setInspName] = useState('');
  const [inspEmail, setInspEmail] = useState('');
  const [inspPassword, setInspPassword] = useState('');
  const [inspPhone, setInspPhone] = useState('');
  const [creatingInsp, setCreatingInsp] = useState(false);

  const loadAll = async () => {
    try {
      const [dashRes, inspRes, adjRes, dispRes] = await Promise.all([
        mainApi.get('/mess-billing/dashboard/warden', { params: { hostel_id: hostelId } }),
        mainApi.get('/mess-billing/inspectors', { params: { hostel_id: hostelId } }),
        mainApi.get('/mess-billing/adjustments', { params: { hostel_id: hostelId, status: 'PENDING_APPROVAL' } }),
        mainApi.get('/mess-billing/disputes', { params: { hostel_id: hostelId } }),
      ]);
      setData(dashRes.data);
      setInspectors(inspRes.data || []);
      setAdjustments(adjRes.data || []);
      setDisputes(dispRes.data || []);
    } catch (e: any) {
      console.warn('Warden mess load error:', e?.response?.data || e.message);
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hostelId])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  };

  const handleBatchAction = async (batchId: string, action: 'approve' | 'reject') => {
    try {
      await mainApi.post(`/mess-billing/batches/${batchId}/${action}`, {
        remarks: action === 'approve' ? 'Approved by Hostel Warden' : 'Please review and resubmit',
      });
      Alert.alert('Success', `Billing batch ${action}d.`);
      await loadAll();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || `Failed to ${action} batch.`);
    }
  };

  const handleAdjustmentAction = async (adjId: string, action: 'approve' | 'reject') => {
    try {
      await mainApi.post(`/mess-billing/adjustments/${adjId}/${action}`);
      Alert.alert('Success', `Adjustment ${action}d.`);
      await loadAll();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || `Failed to ${action} adjustment.`);
    }
  };

  const handleResolveDispute = async (disputeId: string, status: 'RESOLVED' | 'REJECTED') => {
    try {
      await mainApi.post(`/mess-billing/disputes/${disputeId}/resolve`, {
        status,
        resolution_notes: status === 'RESOLVED' ? 'Resolved by Warden' : 'Dispute rejected after verification',
      });
      Alert.alert('Updated', `Dispute marked ${status}.`);
      await loadAll();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to update dispute.');
    }
  };

  const handleCreateInspector = async () => {
    if (!inspName.trim() || !inspEmail.trim() || inspPassword.length < 8) {
      Alert.alert('Validation', 'Enter name, valid email, and password (min 8 chars).');
      return;
    }
    setCreatingInsp(true);
    try {
      await mainApi.post('/mess-billing/inspectors', {
        full_name: inspName.trim(),
        email: inspEmail.trim(),
        password: inspPassword,
        phone_number: inspPhone.trim() || undefined,
        hostel_id: hostelId,
      });
      setInspName('');
      setInspEmail('');
      setInspPassword('');
      setInspPhone('');
      Alert.alert('Mess Inspector Assigned', 'Inspector account created and activated.');
      await loadAll();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Could not assign Mess Inspector.');
    } finally {
      setCreatingInsp(false);
    }
  };

  const handleRevokeInspector = async (assignmentId: string) => {
    Alert.alert('Revoke Access', 'Remove this Mess Inspector?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await mainApi.delete(`/mess-billing/inspectors/${assignmentId}`);
            await loadAll();
          } catch (e: any) {
            Alert.alert('Error', e.response?.data?.detail || 'Failed to revoke inspector.');
          }
        },
      },
    ]);
  };

  const overviewBills = (data?.student_billing_overview || []).filter((b: any) =>
    statusFilter === 'ALL' ? true : b.status === statusFilter
  );

  return (
    <View style={styles.container}>
      <Header title="Warden Mess Hub" subtitle={hostelId} onBack={() => navigation.goBack()} />

      <View style={styles.tabBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12 }}>
          {(
            [
              ['overview', 'Overview'],
              ['approvals', `Approvals (${(data?.pending_submissions?.length || 0) + adjustments.length})`],
              ['inspectors', 'Inspectors'],
              ['transactions', 'Transactions'],
            ] as [TabKey, string][]
          ).map(([k, lbl]) => (
            <TouchableOpacity key={k} style={[styles.tabPill, tab === k && styles.tabPillActive]} onPress={() => setTab(k)}>
              <Text style={[styles.tabText, tab === k && styles.tabTextActive]}>{lbl}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.accent} /></View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.accent]} />}
        >
          {tab === 'overview' && (
            <>
              <View style={styles.statsRow}>
                <StatWidget label="Mess Students" value={data?.total_mess_students || 0} color={colors.primary} />
                <StatWidget label="Pending Approval" value={`₹${data?.pending_approval_amount || 0}`} color={colors.warning} />
              </View>
              <View style={styles.statsRow}>
                <StatWidget label="Total Collected" value={`₹${data?.total_collected_amount || 0}`} color={colors.success} />
                <StatWidget label="Outstanding" value={`₹${data?.outstanding_amount || 0}`} color={colors.error} />
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 8 }}>
                {['ALL', 'PENDING_APPROVAL', 'APPROVED', 'PAID', 'REJECTED'].map((st) => (
                  <TouchableOpacity
                    key={st}
                    style={[styles.chip, statusFilter === st && styles.chipActive]}
                    onPress={() => setStatusFilter(st)}
                  >
                    <Text style={[styles.chipText, statusFilter === st && { color: colors.textInverse }]}>{st}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.sectionTitle}>Student Bills ({overviewBills.length})</Text>
              {overviewBills.map((b: any) => (
                <Card key={b.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{b.student_name}</Text>
                    <Badge label={b.status} variant={b.status === 'PAID' || b.status === 'APPROVED' ? 'success' : b.status === 'REJECTED' ? 'danger' : 'warning'} />
                  </View>
                  <Text style={styles.subtext}>{b.period_name} • Room {b.room_number || '-'}</Text>
                  <Text style={styles.subtext}>Final: ₹{b.final_amount} • Paid: ₹{b.paid_amount} • Due: ₹{b.outstanding_amount}</Text>
                </Card>
              ))}
            </>
          )}

          {tab === 'approvals' && (
            <>
              <Text style={styles.sectionTitle}>Pending Billing Batches</Text>
              {(data?.pending_submissions || []).length === 0 ? (
                <Card style={styles.card}><Text style={styles.subtext}>No pending batches.</Text></Card>
              ) : (
                (data?.pending_submissions || []).map((bt: any) => (
                  <Card key={bt.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.cardTitle}>{bt.period_name}</Text>
                      <Badge label={`₹${bt.total_amount}`} variant="warning" />
                    </View>
                    <Text style={styles.subtext}>{bt.total_bills} bills • Submitted by {bt.submitted_by_name}</Text>
                    <View style={styles.rowGap}>
                      <Button title="Approve Batch" onPress={() => handleBatchAction(bt.id, 'approve')} style={{ flex: 1 }} />
                      <Button title="Reject" variant="outline" onPress={() => handleBatchAction(bt.id, 'reject')} style={{ flex: 1 }} />
                    </View>
                  </Card>
                ))
              )}

              <Text style={styles.sectionTitle}>Pending Post-Approval Adjustments</Text>
              {adjustments.length === 0 ? (
                <Card style={styles.card}><Text style={styles.subtext}>No pending adjustments.</Text></Card>
              ) : (
                adjustments.map((adj) => (
                  <Card key={adj.id} style={styles.card}>
                    <Text style={styles.cardTitle}>{adj.student_name} ({adj.adjustment_type})</Text>
                    <Text style={styles.subtext}>₹{adj.amount} • {adj.reason}</Text>
                    <View style={styles.rowGap}>
                      <Button title="Approve" onPress={() => handleAdjustmentAction(adj.id, 'approve')} style={{ flex: 1 }} />
                      <Button title="Reject" variant="outline" onPress={() => handleAdjustmentAction(adj.id, 'reject')} style={{ flex: 1 }} />
                    </View>
                  </Card>
                ))
              )}

              <Text style={styles.sectionTitle}>Billing Disputes</Text>
              {disputes.map((d) => (
                <Card key={d.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{d.student_name}: {d.reason}</Text>
                    <Badge label={d.status} variant={d.status === 'RESOLVED' ? 'success' : 'warning'} />
                  </View>
                  <Text style={styles.subtext}>{d.description}</Text>
                  {['OPEN', 'UNDER_REVIEW'].includes(d.status) && (
                    <View style={styles.rowGap}>
                      <Button title="Resolve" onPress={() => handleResolveDispute(d.id, 'RESOLVED')} style={{ flex: 1 }} />
                      <Button title="Reject" variant="outline" onPress={() => handleResolveDispute(d.id, 'REJECTED')} style={{ flex: 1 }} />
                    </View>
                  )}
                </Card>
              ))}
            </>
          )}

          {tab === 'inspectors' && (
            <>
              <Card style={styles.card}>
                <Text style={styles.cardTitle}>Assign New Mess Inspector</Text>
                <Input label="Full Name" value={inspName} onChangeText={setInspName} />
                <Input label="Email" autoCapitalize="none" value={inspEmail} onChangeText={setInspEmail} />
                <Input label="Password" secureTextEntry value={inspPassword} onChangeText={setInspPassword} />
                <Input label="Phone (optional)" value={inspPhone} onChangeText={setInspPhone} />
                <Button title="Assign Mess Inspector" onPress={handleCreateInspector} loading={creatingInsp} />
              </Card>

              <Text style={styles.sectionTitle}>Assigned Mess Inspectors ({inspectors.length})</Text>
              {inspectors.map((ins) => (
                <Card key={ins.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View>
                      <Text style={styles.cardTitle}>{ins.full_name}</Text>
                      <Text style={styles.subtext}>{ins.email} • {ins.staff_id}</Text>
                    </View>
                    <Badge label={ins.is_active ? 'Active' : 'Revoked'} variant={ins.is_active ? 'success' : 'danger'} />
                  </View>
                  {ins.is_active && (
                    <Button
                      title="Revoke Access"
                      variant="outline"
                      onPress={() => handleRevokeInspector(ins.id)}
                      style={{ marginTop: 10 }}
                    />
                  )}
                </Card>
              ))}
            </>
          )}

          {tab === 'transactions' && (
            <>
              <Text style={styles.sectionTitle}>Recent Mess Payments</Text>
              {(data?.recent_transactions || []).length === 0 ? (
                <Card style={styles.card}><Text style={styles.subtext}>No transactions yet.</Text></Card>
              ) : (
                (data?.recent_transactions || []).map((p: any) => (
                  <Card key={p.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.cardTitle}>{p.student_name}</Text>
                      <Badge label={`₹${p.amount}`} variant="success" />
                    </View>
                    <Text style={styles.subtext}>{p.receipt_number} • {p.period_name}</Text>
                  </Card>
                ))
              )}

              <Text style={styles.sectionTitle}>Recent Leave Deductions</Text>
              {(data?.recent_leave_deductions || []).map((lv: any) => (
                <Card key={lv.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{lv.student_name}</Text>
                    <Badge label={`-₹${lv.deduction_amount}`} variant="primary" />
                  </View>
                  <Text style={styles.subtext}>{lv.start_date} to {lv.end_date} • {lv.reason}</Text>
                </Card>
              ))}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  tabBar: { backgroundColor: colors.surface, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  tabPill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, marginRight: 8, backgroundColor: colors.background },
  tabPillActive: { backgroundColor: colors.accent },
  tabText: { fontSize: 13, fontFamily: fontFamilies.semibold, color: colors.textSecondary },
  tabTextActive: { color: colors.onAccent },
  content: { padding: 14, paddingBottom: 48 },
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  sectionTitle: { fontSize: 13, fontFamily: fontFamilies.bold, color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.7, marginTop: 12, marginBottom: 8 },
  card: { marginBottom: 10 },
  cardTitle: { fontSize: 15, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  subtext: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textSecondary, marginTop: 3 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', gap: 10, marginTop: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginRight: 8 },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontSize: 12, fontFamily: fontFamilies.semibold, color: colors.textPrimary },
});
