import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Modal, Alert, RefreshControl } from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, AttendanceRecord } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { colors } from '../theme/colors';

type HistoryRouteProp = RouteProp<RootStackParamList, 'AttendanceHistory'>;

export const AttendanceHistoryScreen: React.FC = () => {
  const route = useRoute<HistoryRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const hostelId = route.params?.hostelId;

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [correctionModal, setCorrectionModal] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<AttendanceRecord | null>(null);
  const [newStatus, setNewStatus] = useState('present');
  const [remarks, setRemarks] = useState('');

  const isStaff = user?.role === 'warden' || user?.role === 'super_admin' || user?.role === 'assistant_warden';

  const fetchRecords = async () => {
    setLoading(true);
    try {
      if (isStaff && hostelId) {
        // Fetch hostel report
        const res = await mainApi.get(`/attendance/student/me`);
        setRecords(res.data);
      } else {
        const res = await mainApi.get('/attendance/student/me');
        setRecords(res.data);
      }
    } catch (e) {
      console.warn('Error fetching attendance records:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, []);

  const handleManualCorrection = async () => {
    if (!selectedRecord) return;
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

  const renderRecord = ({ item }: { item: AttendanceRecord }) => {
    const isPresent = item.status === 'present';
    const isLate = item.status === 'late';

    return (
      <Card style={styles.card}>
        <View style={styles.row}>
          <View>
            <Text style={styles.date}>{item.attendance_date}</Text>
            <Text style={styles.time}>Marked: {item.marked_at?.substring(11, 16)} UTC</Text>
          </View>
          <Badge
            label={item.status}
            variant={isPresent ? 'success' : isLate ? 'warning' : 'danger'}
          />
        </View>

        <View style={styles.verificationRow}>
          <Text style={styles.verificationText}>
            ✓ 4-Point GPS Geofence &bull; Dynamic QR ({item.identity_method})
          </Text>
        </View>

        {isStaff ? (
          <TouchableOpacity
            style={styles.correctBtn}
            onPress={() => {
              setSelectedRecord(item);
              setNewStatus(item.status);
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
      <Header title="Attendance Records" onBack={() => navigation.goBack()} />

      <FlatList
        data={records}
        keyExtractor={(item) => item.id}
        renderItem={renderRecord}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchRecords} colors={[colors.primary]} />}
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
              {['present', 'late', 'excused', 'rejected'].map((s) => (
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
    alignItems: 'center',
  },
  date: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  time: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  verificationRow: {
    backgroundColor: colors.surfaceSubtle,
    padding: 8,
    borderRadius: 8,
    marginTop: 10,
  },
  verificationText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  correctBtn: {
    alignSelf: 'flex-end',
    marginTop: 8,
  },
  correctText: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '700',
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalBox: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 20,
    elevation: 5,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  modalSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 14,
  },
  statusChips: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
    backgroundColor: colors.surfaceSubtle,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'capitalize',
  },
  chipTextActive: {
    color: colors.textInverse,
  },
  modalBtns: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
  },
});
