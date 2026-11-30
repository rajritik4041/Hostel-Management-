import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { colors } from '../theme/colors';

type CheckoutRouteProp = RouteProp<RootStackParamList, 'RazorpayCheckout'>;

export const RazorpayCheckoutScreen: React.FC = () => {
  const route = useRoute<CheckoutRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { fineId, amount, title } = route.params;

  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [receiptNumber, setReceiptNumber] = useState<string | null>(null);

  useEffect(() => {
    initiateOrder();
  }, [fineId]);

  const initiateOrder = async () => {
    setLoading(true);
    try {
      const res = await mainApi.post('/payments/create-order', { fine_id: fineId });
      setOrder(res.data);
    } catch (e: any) {
      Alert.alert('Order Creation Failed', e.response?.data?.detail || 'Cannot initialize payment.');
    } finally {
      setLoading(false);
    }
  };

  const handleSimulatePayment = async () => {
    if (!order) return;
    setPaying(true);

    try {
      const simulatedPaymentId = `pay_rzp_${Date.now()}`;
      const simulatedSignature = 'mock_valid_signature';

      // Send to backend for signature verification and atomic database update
      const res = await mainApi.post('/payments/verify', {
        fine_id: fineId,
        razorpay_order_id: order.order_id,
        razorpay_payment_id: simulatedPaymentId,
        razorpay_signature: simulatedSignature,
      });

      setReceiptNumber(res.data.receipt_number);
      Alert.alert(
        'Payment Successful!',
        `Fine marked as Paid.\nReceipt: ${res.data.receipt_number}\nAmount: ₹${amount}`,
        [
          {
            text: 'View Fines',
            onPress: () => navigation.goBack(),
          },
        ]
      );
    } catch (e: any) {
      Alert.alert('Payment Verification Failed', e.response?.data?.detail || 'Signature mismatch');
    } finally {
      setPaying(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Initializing Razorpay Checkout...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Header title="Razorpay Checkout" onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Order Details Card */}
        <Card style={styles.card}>
          <View style={styles.badgeRow}>
            <Text style={styles.badgeLabel}>TEST MODE GATEWAY</Text>
            <Badge label="Razorpay Test" variant="info" />
          </View>

          <Text style={styles.fineTitle}>{title}</Text>
          <Text style={styles.amountText}>₹{amount.toFixed(2)}</Text>

          <View style={styles.divider} />

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Merchant:</Text>
            <Text style={styles.detailVal}>HostelOS Administration</Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Order ID:</Text>
            <Text style={styles.detailVal} numberOfLines={1}>{order?.order_id}</Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Currency:</Text>
            <Text style={styles.detailVal}>{order?.currency || 'INR'}</Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Fine Reference ID:</Text>
            <Text style={styles.detailVal}>{fineId}</Text>
          </View>
        </Card>

        {receiptNumber ? (
          <Card style={styles.receiptCard}>
            <Text style={styles.receiptTitle}>Official Digital Receipt</Text>
            <Text style={styles.receiptNo}>Receipt No: {receiptNumber}</Text>
            <Text style={styles.receiptTime}>Settled in full &bull; Verified via Razorpay</Text>
          </Card>
        ) : null}

        <View style={styles.actionArea}>
          <Button
            title={`Complete Test Payment (₹${amount})`}
            onPress={handleSimulatePayment}
            loading={paying}
          />
          <Text style={styles.disclaimer}>
            🛡️ Secure End-to-End Encryption. Signatures are verified by the FastAPI backend using HMAC-SHA256 before marking fine records as paid.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: colors.textSecondary,
  },
  content: {
    paddingBottom: 24,
    paddingTop: 10,
  },
  card: {
    padding: 20,
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  badgeLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 0.8,
  },
  fineTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 4,
  },
  amountText: {
    fontSize: 32,
    fontWeight: '900',
    color: colors.primary,
    marginVertical: 8,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 14,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 4,
  },
  detailLabel: {
    fontSize: 13,
    color: colors.textMuted,
  },
  detailVal: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  receiptCard: {
    backgroundColor: colors.successSoft,
    borderColor: colors.success,
    alignItems: 'center',
    padding: 16,
  },
  receiptTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.success,
  },
  receiptNo: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    marginVertical: 4,
  },
  receiptTime: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  actionArea: {
    paddingHorizontal: 16,
    marginTop: 12,
  },
  disclaimer: {
    fontSize: 11,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 16,
  },
});
