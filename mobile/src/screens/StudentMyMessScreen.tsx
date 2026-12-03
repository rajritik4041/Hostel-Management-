import React, { useState, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Modal, Alert, ActivityIndicator
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

type TabKey = 'overview' | 'bills' | 'meals' | 'leaves' | 'receipts' | 'disputes';

export const StudentMyMessScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');

  // Dispute Modal
  const [disputeModalVisible, setDisputeModalVisible] = useState(false);
  const [disputeBillId, setDisputeBillId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeDescription, setDisputeDescription] = useState('');
  const [disputeAmount, setDisputeAmount] = useState('');
  const [submittingDispute, setSubmittingDispute] = useState(false);

  const fetchMyMess = async () => {
    try {
      const res = await mainApi.get('/mess-billing/dashboard/student');
      setData(res.data);
    } catch (e: any) {
      console.warn('Error loading My Mess:', e?.response?.data || e.message);
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchMyMess();
    }, [])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchMyMess();
    setRefreshing(false);
  };

  const openDisputeModal = (billId: string) => {
    setDisputeBillId(billId);
    setDisputeReason('');
    setDisputeDescription('');
    setDisputeAmount('');
    setDisputeModalVisible(true);
  };

  const handleSubmitDispute = async () => {
    if (!disputeBillId || !disputeReason.trim() || !disputeDescription.trim()) {
      Alert.alert('Validation', 'Please enter both reason and description.');
      return;
    }
    setSubmittingDispute(true);
    try {
      await mainApi.post('/mess-billing/disputes', {
        bill_id: disputeBillId,
        reason: disputeReason.trim(),
        description: disputeDescription.trim(),
        disputed_amount: disputeAmount ? Number(disputeAmount) : undefined,
      });
      setDisputeModalVisible(false);
      Alert.alert('Dispute Submitted', 'Your billing dispute has been sent to the Warden and Mess Inspector.');
      await fetchMyMess();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Could not submit dispute.');
    } finally {
      setSubmittingDispute(false);
    }
  };

  const statusVariant = (status: string): 'success' | 'warning' | 'danger' | 'primary' | 'neutral' => {
    if (status === 'PAID' || status === 'RESOLVED') return 'success';
    if (status === 'APPROVED' || status === 'PARTIALLY_PAID') return 'primary';
    if (status === 'OVERDUE' || status === 'REJECTED') return 'danger';
    if (status === 'OPEN' || status === 'UNDER_REVIEW') return 'warning';
    return 'neutral';
  };

  const currentBill = data?.current_bill;
  const todaysMenu = data?.todays_menu;
  const todaysPrices = data?.todays_prices || { breakfast: 20, lunch: 50, dinner: 55 };

  const renderMealCard = (mealType: 'breakfast' | 'lunch' | 'dinner', label: string, defaultTiming: string) => {
    const entry = todaysMenu?.meals?.find((m: any) => m.meal_type === mealType);
    const price = entry?.price ?? todaysPrices[mealType] ?? 0;
    const items: string[] = entry?.items || [];
    const timings = entry?.timings || defaultTiming;

    return (
      <Card key={mealType} style={styles.card}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.mealTitle}>{label}</Text>
            <Text style={styles.subtext}>{timings}</Text>
          </View>
          <Badge label={`₹${price}`} variant="primary" />
        </View>
        {items.length > 0 ? (
          <View style={styles.itemsWrap}>
            {items.map((it, idx) => (
              <View key={idx} style={styles.itemChip}>
                <Text style={styles.itemText}>{it}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.emptyText}>Menu not published for today yet.</Text>
        )}
      </Card>
    );
  };

  const renderBillCard = (bill: any, isCurrent = false) => (
    <Card key={bill.id} style={styles.card}>
      <View style={styles.rowBetween}>
        <View>
          <Text style={styles.billTitle}>{bill.period_name}</Text>
          <Text style={styles.subtext}>{bill.start_date} to {bill.end_date}</Text>
        </View>
        <Badge label={bill.status} variant={statusVariant(bill.status)} />
      </View>

      <View style={styles.breakdownBox}>
        <View style={styles.breakRow}>
          <Text style={styles.breakLabel}>Breakfast ({bill.breakfast_count} × ₹{bill.breakfast_unit_price})</Text>
          <Text style={styles.breakVal}>₹{bill.breakfast_total}</Text>
        </View>
        <View style={styles.breakRow}>
          <Text style={styles.breakLabel}>Lunch ({bill.lunch_count} × ₹{bill.lunch_unit_price})</Text>
          <Text style={styles.breakVal}>₹{bill.lunch_total}</Text>
        </View>
        <View style={styles.breakRow}>
          <Text style={styles.breakLabel}>Dinner ({bill.dinner_count} × ₹{bill.dinner_unit_price})</Text>
          <Text style={styles.breakVal}>₹{bill.dinner_total}</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.breakRow}>
          <Text style={styles.breakLabel}>Gross Charges</Text>
          <Text style={styles.breakVal}>₹{bill.gross_amount}</Text>
        </View>
        <View style={styles.breakRow}>
          <Text style={[styles.breakLabel, { color: colors.success }]}>Leave Deductions</Text>
          <Text style={[styles.breakVal, { color: colors.success }]}>-₹{bill.leave_deductions}</Text>
        </View>
        {bill.other_adjustments !== 0 && (
          <View style={styles.breakRow}>
            <Text style={styles.breakLabel}>Adjustments</Text>
            <Text style={styles.breakVal}>₹{bill.other_adjustments}</Text>
          </View>
        )}
        <View style={styles.divider} />
        <View style={styles.breakRow}>
          <Text style={styles.finalLabel}>Final Payable</Text>
          <Text style={styles.finalVal}>₹{bill.final_amount}</Text>
        </View>
        {bill.outstanding_amount > 0 && bill.paid_amount > 0 && (
          <View style={styles.breakRow}>
            <Text style={styles.breakLabel}>Outstanding</Text>
            <Text style={[styles.breakVal, { color: colors.error }]}>₹{bill.outstanding_amount}</Text>
          </View>
        )}
      </View>

      <View style={styles.actionsRow}>
        {bill.outstanding_amount > 0 && ['APPROVED', 'PAYMENT_PENDING', 'PARTIALLY_PAID', 'OVERDUE'].includes(bill.status) && (
          <Button
            title={`Pay ₹${bill.outstanding_amount}`}
            onPress={() =>
              navigation.navigate('RazorpayCheckout', {
                messBillId: bill.id,
                amount: bill.outstanding_amount,
                title: `Mess Bill - ${bill.period_name}`,
              })
            }
            style={{ flex: 1 }}
          />
        )}
        {isCurrent && (
          <Button
            title="Raise Dispute"
            variant="outline"
            onPress={() => openDisputeModal(bill.id)}
            style={{ flex: 1 }}
          />
        )}
      </View>
    </Card>
  );

  return (
    <View style={styles.container}>
      <Header
        title="My Mess"
        subtitle={data?.hostel_id || 'Student Mess Portal'}
        onBack={() => navigation.goBack()}
      />

      {/* Horizontal Tab Bar */}
      <View style={styles.tabBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12 }}>
          {(
            [
              ['overview', 'Today & Bill'],
              ['bills', 'All Bills'],
              ['meals', 'Meals'],
              ['leaves', 'Leaves'],
              ['receipts', 'Receipts'],
              ['disputes', 'Disputes'],
            ] as [TabKey, string][]
          ).map(([key, label]) => (
            <TouchableOpacity
              key={key}
              style={[styles.tabPill, activeTab === key && styles.tabPillActive]}
              onPress={() => setActiveTab(key)}
            >
              <Text style={[styles.tabText, activeTab === key && styles.tabTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.accent]} />}
        >
          {activeTab === 'overview' && (
            <>
              <Text style={styles.sectionTitle}>Current Approved Bill</Text>
              {currentBill ? (
                renderBillCard(currentBill, true)
              ) : (
                <Card style={styles.card}>
                  <Text style={styles.emptyText}>No approved mess bill available yet.</Text>
                </Card>
              )}

              <Text style={styles.sectionTitle}>Today's Menu ({data?.today})</Text>
              {renderMealCard('breakfast', 'Breakfast', '07:30 - 09:30')}
              {renderMealCard('lunch', 'Lunch', '12:30 - 14:30')}
              {renderMealCard('dinner', 'Dinner', '19:30 - 21:30')}
            </>
          )}

          {activeTab === 'bills' && (
            <>
              <Text style={styles.sectionTitle}>Approved & Paid Bills</Text>
              {currentBill ? (
                [currentBill, ...(data?.previous_bills || [])].map((b: any) => renderBillCard(b, true))
              ) : (
                <Card style={styles.card}>
                  <Text style={styles.emptyText}>No bills found.</Text>
                </Card>
              )}
            </>
          )}

          {activeTab === 'meals' && (
            <>
              <Text style={styles.sectionTitle}>Recent Meal Participation</Text>
              {(data?.meal_history || []).length === 0 ? (
                <Card style={styles.card}><Text style={styles.emptyText}>No meal records yet.</Text></Card>
              ) : (
                (data?.meal_history || []).map((rec: any) => (
                  <Card key={rec.id} style={styles.card}>
                    <Text style={styles.billTitle}>{rec.meal_date}</Text>
                    <View style={[styles.rowBetween, { marginTop: 8 }]}>
                      <Text style={styles.subtext}>B: {rec.breakfast_status} (₹{rec.breakfast_price})</Text>
                      <Text style={styles.subtext}>L: {rec.lunch_status} (₹{rec.lunch_price})</Text>
                      <Text style={styles.subtext}>D: {rec.dinner_status} (₹{rec.dinner_price})</Text>
                    </View>
                  </Card>
                ))
              )}
            </>
          )}

          {activeTab === 'leaves' && (
            <>
              <Text style={styles.sectionTitle}>Mess Leave & Deductions</Text>
              {(data?.leave_history || []).length === 0 ? (
                <Card style={styles.card}><Text style={styles.emptyText}>No mess leaves recorded.</Text></Card>
              ) : (
                (data?.leave_history || []).map((lv: any) => (
                  <Card key={lv.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.billTitle}>{lv.start_date} to {lv.end_date}</Text>
                      <Badge label={lv.status} variant={lv.status === 'approved' ? 'success' : 'warning'} />
                    </View>
                    <Text style={styles.subtext}>Meals: {(lv.affected_meals || []).join(', ')}</Text>
                    <Text style={styles.subtext}>Deduction: ₹{lv.deduction_amount} • {lv.reason}</Text>
                  </Card>
                ))
              )}
            </>
          )}

          {activeTab === 'receipts' && (
            <>
              <Text style={styles.sectionTitle}>Payment Receipts</Text>
              {(data?.payment_receipts || []).length === 0 ? (
                <Card style={styles.card}><Text style={styles.emptyText}>No payment receipts yet.</Text></Card>
              ) : (
                (data?.payment_receipts || []).map((p: any) => (
                  <Card key={p.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.billTitle}>{p.receipt_number}</Text>
                      <Badge label={`₹${p.amount}`} variant="success" />
                    </View>
                    <Text style={styles.subtext}>Period: {p.period_name}</Text>
                    <Text style={styles.subtext}>Payment ID: {p.razorpay_payment_id}</Text>
                  </Card>
                ))
              )}
            </>
          )}

          {activeTab === 'disputes' && (
            <>
              <Text style={styles.sectionTitle}>Billing Disputes</Text>
              {(data?.disputes || []).length === 0 ? (
                <Card style={styles.card}><Text style={styles.emptyText}>No disputes raised.</Text></Card>
              ) : (
                (data?.disputes || []).map((d: any) => (
                  <Card key={d.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.billTitle}>{d.reason}</Text>
                      <Badge label={d.status} variant={statusVariant(d.status)} />
                    </View>
                    <Text style={styles.subtext}>{d.description}</Text>
                    {d.resolution_notes && <Text style={[styles.subtext, { color: colors.primary }]}>Resolution: {d.resolution_notes}</Text>}
                  </Card>
                ))
              )}
            </>
          )}
        </ScrollView>
      )}

      {/* Raise Dispute Modal */}
      <Modal visible={disputeModalVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Raise Billing Dispute</Text>
            <Input label="Reason" placeholder="e.g. Incorrect meal count" value={disputeReason} onChangeText={setDisputeReason} />
            <Input label="Description" placeholder="Describe the discrepancy" value={disputeDescription} onChangeText={setDisputeDescription} multiline />
            <Input label="Disputed Amount (₹, optional)" placeholder="e.g. 125" keyboardType="numeric" value={disputeAmount} onChangeText={setDisputeAmount} />
            <View style={styles.actionsRow}>
              <Button title="Cancel" variant="outline" onPress={() => setDisputeModalVisible(false)} style={{ flex: 1 }} />
              <Button title="Submit" onPress={handleSubmitDispute} loading={submittingDispute} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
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
  sectionTitle: { fontSize: 13, fontFamily: fontFamilies.bold, color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.7, marginTop: 12, marginBottom: 8 },
  card: { marginBottom: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mealTitle: { fontSize: 16, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  billTitle: { fontSize: 15, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  subtext: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  itemsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  itemChip: { backgroundColor: colors.background, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  itemText: { fontSize: 12, color: colors.textPrimary, fontFamily: fontFamilies.medium },
  emptyText: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.textMuted, marginTop: 6 },
  breakdownBox: { marginTop: 12, backgroundColor: colors.background, padding: 10, borderRadius: 8 },
  breakRow: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 3 },
  breakLabel: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.textSecondary },
  breakVal: { fontSize: 13, fontFamily: fontFamilies.semibold, color: colors.textPrimary },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 6 },
  finalLabel: { fontSize: 14, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  finalVal: { fontSize: 16, fontFamily: fontFamilies.bold, color: colors.accent },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  modalBackdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: colors.modalBackground, borderRadius: 16, padding: 18 },
  modalTitle: { fontSize: 18, fontFamily: fontFamilies.bold, color: colors.textPrimary, marginBottom: 12 },
});
