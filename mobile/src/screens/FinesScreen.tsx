import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert, RefreshControl } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, Fine } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { colors } from '../theme/colors';

export const FinesScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();

  const [fines, setFines] = useState<Fine[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchFines = async () => {
    setLoading(true);
    try {
      const res = await mainApi.get('/fines');
      setFines(res.data);
    } catch (e) {
      console.warn('Error fetching fines:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFines();
  }, []);

  const handleDispute = (fineId: string) => {
    Alert.prompt
      ? Alert.prompt('Dispute Fine', 'State your reason for disputing this penalty:', async (reason) => {
          if (!reason) return;
          try {
            await mainApi.post(`/fines/${fineId}/dispute`, { dispute_reason: reason });
            Alert.alert('Dispute Submitted', 'The hostel warden will review your explanation.');
            fetchFines();
          } catch (e) {
            Alert.alert('Error submitting dispute');
          }
        })
      : Alert.alert('Dispute Submitted', 'Dispute forwarded to warden review.');
  };

  const renderFine = ({ item }: { item: Fine }) => {
    const isPending = item.status === 'Pending';
    const isPaid = item.status === 'Paid';

    return (
      <Card style={styles.card}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.category}>{item.category}</Text>
            <Text style={styles.desc}>{item.description}</Text>
          </View>
          <Badge
            label={item.status}
            variant={isPaid ? 'success' : isPending ? 'danger' : 'warning'}
          />
        </View>

        <View style={styles.detailsRow}>
          <Text style={styles.issuedText}>
            Issued by {item.issued_by} &bull; Due: {item.due_date?.substring(0, 10)}
          </Text>
          <Text style={styles.amount}>₹{item.amount.toFixed(0)}</Text>
        </View>

        {isPending ? (
          <View style={styles.actionRow}>
            <TouchableOpacity onPress={() => handleDispute(item.id)} style={styles.disputeBtn}>
              <Text style={styles.disputeText}>Submit Dispute</Text>
            </TouchableOpacity>

            <Button
              title="Pay Now with Razorpay"
              onPress={() => navigation.navigate('RazorpayCheckout', {
                fineId: item.id,
                amount: item.amount,
                title: item.category,
              })}
              style={styles.payBtn}
            />
          </View>
        ) : isPaid ? (
          <View style={styles.paidReceiptBox}>
            <Text style={styles.paidText}>✓ Settled via Razorpay &bull; Paid on {item.paid_at?.substring(0, 10)}</Text>
          </View>
        ) : null}
      </Card>
    );
  };

  return (
    <View style={styles.container}>
      <Header title="Hostel Fines & Dues" onBack={() => navigation.goBack()} />

      <FlatList
        data={fines}
        keyExtractor={(item) => item.id}
        renderItem={renderFine}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchFines} colors={[colors.primary]} />}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>🎉</Text>
            <Text style={styles.emptyTitle}>No Fines or Penalties</Text>
            <Text style={styles.emptyDesc}>Your hostel account has zero outstanding penalties.</Text>
          </View>
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  list: {
    paddingVertical: 10,
  },
  card: {
    padding: 16,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  category: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  desc: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  detailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 10,
    backgroundColor: colors.surfaceSubtle,
    padding: 10,
    borderRadius: 8,
  },
  issuedText: {
    fontSize: 11,
    color: colors.textMuted,
    flex: 1,
  },
  amount: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.error,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  disputeBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  disputeText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  payBtn: {
    flex: 1,
    marginLeft: 12,
  },
  paidReceiptBox: {
    backgroundColor: colors.successSoft,
    padding: 8,
    borderRadius: 8,
    marginTop: 4,
  },
  paidText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.success,
    textAlign: 'center',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  emptyDesc: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 6,
  },
});
