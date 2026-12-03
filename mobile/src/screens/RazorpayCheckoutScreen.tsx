import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Alert, ActivityIndicator, Modal, TouchableOpacity
} from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

type CheckoutRouteProp = RouteProp<RootStackParamList, 'RazorpayCheckout'>;

export const RazorpayCheckoutScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const route = useRoute<CheckoutRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { fineId, messBillId, amount, title } = route.params;
  const isMessBill = Boolean(messBillId);

  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [receiptNumber, setReceiptNumber] = useState<string | null>(null);

  useEffect(() => {
    initiateOrder();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fineId, messBillId]);

  const initiateOrder = async () => {
    setLoading(true);
    try {
      const res = isMessBill
        ? await mainApi.post('/mess-billing/payments/create-order', { bill_id: messBillId })
        : await mainApi.post('/payments/create-order', { fine_id: fineId });
      setOrder(res.data);
    } catch (e: any) {
      Alert.alert('Order Creation Failed', e.response?.data?.detail || 'Cannot initialize payment.');
    } finally {
      setLoading(false);
    }
  };

  const verifyPaymentOnBackend = async (
    razorpayOrderId: string,
    razorpayPaymentId: string,
    razorpaySignature: string
  ) => {
    setPaying(true);
    try {
      const res = isMessBill
        ? await mainApi.post('/mess-billing/payments/verify', {
            bill_id: messBillId,
            razorpay_order_id: razorpayOrderId,
            razorpay_payment_id: razorpayPaymentId,
            razorpay_signature: razorpaySignature,
          })
        : await mainApi.post('/payments/verify', {
            fine_id: fineId,
            razorpay_order_id: razorpayOrderId,
            razorpay_payment_id: razorpayPaymentId,
            razorpay_signature: razorpaySignature,
          });

      setReceiptNumber(res.data.receipt_number);
      Alert.alert(
        'Payment Successful!',
        `${isMessBill ? 'Mess bill' : 'Fine'} marked as PAID.\nReceipt: ${res.data.receipt_number}\nAmount: ₹${res.data.amount ?? amount}`,
        [
          {
            text: isMessBill ? 'Back to My Mess' : 'View Fines',
            onPress: () => navigation.goBack(),
          },
        ]
      );
    } catch (e: any) {
      Alert.alert(
        'Payment Verification Failed',
        e.response?.data?.detail || 'Invalid payment signature. Payment could not be verified.'
      );
    } finally {
      setPaying(false);
    }
  };

  const handlePayNow = async () => {
    if (!order) return;
    if (order.is_mock) {
      const mockPaymentId = `pay_mock_${Date.now()}`;
      await verifyPaymentOnBackend(order.order_id, mockPaymentId, 'mock_valid_signature');
      return;
    }
    setCheckoutOpen(true);
  };

  const buildRazorpayHtml = () => {
    if (!order) return '';
    const safeName = JSON.stringify(user?.full_name || 'Hostel Student');
    const safeEmail = JSON.stringify(user?.email || '');
    const safePhone = JSON.stringify(user?.phone_number || '');
    const safeTitle = JSON.stringify(title || 'Hostel Fine Payment');

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
          <style>
            body { font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: ${colors.background}; color: ${colors.text}; }
          </style>
        </head>
        <body>
          <div>Opening Razorpay Secure Checkout...</div>
          <script>
            var options = {
              key: ${JSON.stringify(order.key_id)},
              amount: ${Number(order.amount)},
              currency: ${JSON.stringify(order.currency || 'INR')},
              name: "HostelOS",
              description: ${safeTitle},
              order_id: ${JSON.stringify(order.order_id)},
              prefill: {
                name: ${safeName},
                email: ${safeEmail},
                contact: ${safePhone}
              },
              theme: { color: "${colors.accent}" },
              handler: function (response) {
                window.ReactNativeWebView.postMessage(JSON.stringify({
                  event: "payment_success",
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature
                }));
              },
              modal: {
                ondismiss: function () {
                  window.ReactNativeWebView.postMessage(JSON.stringify({ event: "payment_dismissed" }));
                }
              }
            };
            var rzp = new Razorpay(options);
            rzp.on("payment.failed", function (resp) {
              window.ReactNativeWebView.postMessage(JSON.stringify({
                event: "payment_failed",
                error: (resp && resp.error && resp.error.description) || "Payment failed"
              }));
            });
            rzp.open();
          </script>
        </body>
      </html>
    `;
  };

  const handleWebViewMessage = async (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.event === 'payment_success') {
        setCheckoutOpen(false);
        await verifyPaymentOnBackend(
          data.razorpay_order_id,
          data.razorpay_payment_id,
          data.razorpay_signature
        );
      } else if (data.event === 'payment_failed') {
        setCheckoutOpen(false);
        Alert.alert('Payment Failed', data.error || 'Razorpay payment failed.');
      } else if (data.event === 'payment_dismissed') {
        setCheckoutOpen(false);
      }
    } catch {
      setCheckoutOpen(false);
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

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) + 28 }]}>
        <Card style={styles.card}>
          <View style={styles.badgeRow}>
            <Text style={styles.badgeLabel}>
              {order?.is_mock
                ? 'OFFLINE TEST MODE'
                : String(order?.key_id || '').startsWith('rzp_live_')
                ? 'LIVE PAYMENT GATEWAY'
                : 'RAZORPAY TEST MODE'}
            </Text>
            <Badge
              label={
                order?.is_mock
                  ? 'Offline Mock'
                  : String(order?.key_id || '').startsWith('rzp_live_')
                  ? 'Razorpay Live'
                  : 'Razorpay Test'
              }
              variant={String(order?.key_id || '').startsWith('rzp_live_') ? 'success' : 'info'}
            />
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
            title={order?.is_mock ? `Complete Offline Test Payment (₹${amount})` : `Pay ₹${amount} with Razorpay`}
            onPress={handlePayNow}
            loading={paying}
          />
          <Text style={styles.disclaimer}>
            🛡️ Secure End-to-End Encryption. Signatures are verified by the FastAPI backend using HMAC-SHA256 before marking fine records as PAID.
          </Text>
        </View>
      </ScrollView>

      {/* Real Razorpay Checkout WebView Modal */}
      <Modal visible={checkoutOpen} animationType="slide" onRequestClose={() => setCheckoutOpen(false)}>
        <View style={{ flex: 1, backgroundColor: colors.navyDark, paddingTop: insets.top, paddingBottom: insets.bottom }}>
          <View style={styles.webHeader}>
            <Text style={styles.webHeaderTitle}>Razorpay Secure Checkout</Text>
            <TouchableOpacity onPress={() => setCheckoutOpen(false)}>
              <Text style={styles.webCloseBtn}>✕ Close</Text>
            </TouchableOpacity>
          </View>
          {order && (
            <WebView
              originWhitelist={['*']}
              source={{ html: buildRazorpayHtml(), baseUrl: 'https://checkout.razorpay.com' }}
              onMessage={handleWebViewMessage}
              javaScriptEnabled
              domStorageEnabled
              startInLoadingState
            />
          )}
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background },
  loadingText: { marginTop: 12, fontFamily: fontFamilies.regular, fontSize: 14, color: colors.textSecondary },
  content: { paddingBottom: 24, paddingTop: 10 },
  card: { padding: 20 },
  badgeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  badgeLabel: { fontSize: 11, fontFamily: fontFamilies.bold, color: colors.accent, letterSpacing: 0.8 },
  fineTitle: { fontSize: 18, fontFamily: fontFamilies.bold, color: colors.textPrimary, marginTop: 4 },
  amountText: { fontSize: 32, fontFamily: fontFamilies.bold, color: colors.textPrimary, marginVertical: 10 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 12 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 4 },
  detailLabel: { fontSize: 13, color: colors.textMuted, fontFamily: fontFamilies.semibold },
  detailVal: { fontSize: 13, color: colors.textPrimary, fontFamily: fontFamilies.bold, maxWidth: '60%' },
  receiptCard: { marginTop: 12, backgroundColor: colors.successSoft, borderColor: colors.success, borderWidth: 1 },
  receiptTitle: { fontSize: 14, fontFamily: fontFamilies.bold, color: colors.success },
  receiptNo: { fontSize: 15, fontFamily: fontFamilies.bold, color: colors.textPrimary, marginTop: 4 },
  receiptTime: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  actionArea: { padding: 16, marginTop: 10 },
  disclaimer: { fontFamily: fontFamilies.regular, fontSize: 11, color: colors.textMuted, textAlign: 'center', marginTop: 12, lineHeight: 16 },
  webHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, backgroundColor: colors.headerBackground, borderBottomWidth: 1, borderBottomColor: colors.border },
  webHeaderTitle: { color: colors.textPrimary, fontSize: 15, fontFamily: fontFamilies.bold },
  webCloseBtn: { color: colors.textSecondary, fontSize: 13, fontFamily: fontFamilies.bold },
});
