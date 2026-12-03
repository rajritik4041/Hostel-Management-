import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Alert, RefreshControl
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../contexts/AuthContext';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { StatWidget } from '../components/StatWidget';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

export const PaymentDashboardScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation();
  const { user } = useAuth();
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [gatewayStatus, setGatewayStatus] = useState<any>(null);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const isSuperAdmin = user?.role === 'super_admin';

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [cfgRes, repRes] = await Promise.all([
        mainApi.get('/payments/config-status'),
        mainApi.get(`/payments/reports?period=${period}`),
      ]);
      setGatewayStatus(cfgRes.data);
      setReport(repRes.data);
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to load payment reports');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period]);

  const handleRefund = (tx: any) => {
    Alert.alert(
      'Confirm Refund',
      `Issue Razorpay refund of ₹${tx.amount} for ${tx.student_name || 'Student'} (${tx.receipt_number})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Refund',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await mainApi.post('/payments/refund', {
                payment_id: tx.id,
                amount_in_inr: tx.amount,
                reason: 'Refunded via Admin Payment Dashboard',
              });
              Alert.alert('Refund Processed', `Refund ID: ${res.data.refund_id}`);
              await fetchAll();
            } catch (e: any) {
              Alert.alert('Refund Failed', e.response?.data?.detail || 'Could not process refund');
            }
          },
        },
      ]
    );
  };

  const renderTx = ({ item }: { item: any }) => {
    const isRefunded = item.status === 'refunded';
    return (
      <Card style={styles.txCard}>
        <View style={styles.txRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.txName}>{item.student_name || 'Student'}</Text>
            <Text style={styles.txMeta}>{item.receipt_number} &bull; {item.hostel_id}</Text>
            <Text style={styles.txId}>RZP ID: {item.razorpay_payment_id}</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Text style={styles.txAmt}>₹{item.amount}</Text>
            <Badge label={item.status} variant={isRefunded ? 'warning' : 'success'} />
          </View>
        </View>
        {isSuperAdmin && !isRefunded && (
          <TouchableOpacity style={styles.refundBtn} onPress={() => handleRefund(item)}>
            <Text style={styles.refundBtnTxt}>Issue Razorpay Refund</Text>
          </TouchableOpacity>
        )}
      </Card>
    );
  };

  return (
    <View style={styles.container}>
      <Header title="Razorpay Payment Dashboard" subtitle="Transactions & Revenue" onBack={() => navigation.goBack()} />

      <FlatList
        data={report?.transactions || []}
        keyExtractor={(item) => item.id}
        renderItem={renderTx}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchAll} colors={[colors.accent]} />}
        contentContainerStyle={{ paddingBottom: 40 }}
        ListHeaderComponent={
          <View>
            <Card style={styles.gatewayCard}>
              <View style={styles.txRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.gwTitle}>Razorpay Gateway Mode</Text>
                  <Text style={styles.gwSub}>{gatewayStatus?.message || 'Checking configuration...'}</Text>
                </View>
                <Badge
                  label={gatewayStatus?.mode === 'live' ? 'LIVE' : gatewayStatus?.mode === 'test' ? 'TEST' : 'OFFLINE TEST'}
                  variant={gatewayStatus?.mode === 'live' ? 'success' : 'info'}
                />
              </View>
            </Card>

            <View style={styles.periodRow}>
              {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[styles.periodChip, period === p && styles.periodChipActive]}
                  onPress={() => setPeriod(p)}
                >
                  <Text style={[styles.periodTxt, period === p && styles.periodTxtActive]}>{p.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.statsRow}>
              <StatWidget label="Collected" value={`₹${report?.total_collected_inr || 0}`} color={colors.success} />
              <StatWidget label="Pending Dues" value={`₹${report?.pending_dues_inr || 0}`} color={colors.error} />
            </View>

            <Text style={styles.sectionTitle}>Transaction Ledger ({report?.transaction_count || 0})</Text>
          </View>
        }
        ListEmptyComponent={<Text style={styles.empty}>No transactions found in this period.</Text>}
      />
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  gatewayCard: { marginTop: 10, borderLeftWidth: 4, borderLeftColor: colors.accent },
  gwTitle: { fontSize: 15, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  gwSub: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  periodRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginVertical: 10 },
  periodChip: { flex: 1, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  periodChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  periodTxt: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.textSecondary },
  periodTxtActive: { color: colors.onAccent },
  statsRow: { flexDirection: 'row', paddingHorizontal: 12, gap: 4 },
  sectionTitle: { fontSize: 14, fontFamily: fontFamilies.bold, color: colors.textSecondary, marginHorizontal: 16, marginTop: 14, marginBottom: 6, textTransform: 'uppercase' },
  txCard: { marginHorizontal: 16, marginTop: 8 },
  txRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  txName: { fontSize: 15, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  txMeta: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  txId: { fontFamily: fontFamilies.regular, fontSize: 11, color: colors.textMuted, marginTop: 2 },
  txAmt: { fontSize: 16, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  refundBtn: { marginTop: 10, paddingVertical: 7, borderRadius: 8, backgroundColor: colors.warningSoft, alignItems: 'center', borderWidth: 1, borderColor: colors.warning },
  refundBtnTxt: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.warning },
  empty: { textAlign: 'center', marginTop: 30, color: colors.textMuted },
});
