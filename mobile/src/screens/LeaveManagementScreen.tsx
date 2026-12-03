import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Modal, Alert, RefreshControl, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, LeaveRequest } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

const LEAVE_TYPES = ['Weekend Outpass', 'Emergency Leave', 'Medical Leave', 'Vacation'];

export const LeaveManagementScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();

  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);

  // Form state
  const [leaveType, setLeaveType] = useState('Weekend Outpass');
  const [reason, setReason] = useState('');
  const [departureDate, setDepartureDate] = useState('2026-12-05');
  const [returnDate, setReturnDate] = useState('2026-12-07');
  const [parentContact, setParentContact] = useState('+91 9876543210');
  const [submitting, setSubmitting] = useState(false);

  const isWarden = user?.role === 'warden' || user?.role === 'super_admin';

  const fetchLeaves = async () => {
    setLoading(true);
    try {
      const res = await mainApi.get('/leave');
      setLeaves(res.data);
    } catch (e: any) {
      console.warn('Error fetching leave requests:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaves();
  }, []);

  const handleCreateLeave = async () => {
    if (!reason) {
      Alert.alert('Reason Required', 'Please enter a reason for the leave/outpass request.');
      return;
    }

    setSubmitting(true);
    try {
      await mainApi.post('/leave', {
        leave_type: leaveType,
        reason,
        departure_date: new Date(departureDate).toISOString(),
        expected_return_date: new Date(returnDate).toISOString(),
        parent_contact: parentContact,
      });

      Alert.alert('Request Submitted', 'Your outpass request has been submitted to the warden.');
      setModalVisible(false);
      setReason('');
      fetchLeaves();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to submit leave request');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewLeave = async (leaveId: string, status: 'Approved' | 'Rejected') => {
    try {
      await mainApi.put(`/leave/${leaveId}/review`, {
        status,
        remarks: `Reviewed by ${user?.full_name}`,
      });
      Alert.alert('Review Recorded', `Outpass has been ${status.toLowerCase()}.`);
      fetchLeaves();
    } catch {
      Alert.alert('Error updating status');
    }
  };

  const renderLeave = ({ item }: { item: LeaveRequest }) => {
    const isApproved = item.status === 'Approved';
    const isRejected = item.status === 'Rejected';
    const isSubmitted = item.status === 'Submitted';

    return (
      <Card style={styles.card}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{item.leave_type}</Text>
            <Text style={styles.studentName}>
              {item.student_name ? `${item.student_name} (Room ${item.room_number || '101'})` : `Room ${item.room_number || '101'}`}
            </Text>
          </View>
          <Badge
            label={item.status}
            variant={isApproved ? 'success' : isRejected ? 'danger' : 'warning'}
          />
        </View>

        <Text style={styles.reasonText}>Reason: {item.reason}</Text>

        <View style={styles.dateBox}>
          <Text style={styles.dateText}>
            📅 {item.departure_date?.substring(0, 10)} &rarr; {item.expected_return_date?.substring(0, 10)}
          </Text>
          <Text style={styles.contactText}>Parent Contact: {item.parent_contact}</Text>
        </View>

        {isWarden && isSubmitted ? (
          <View style={styles.wardenActions}>
            <Button
              title="Reject"
              variant="danger"
              onPress={() => handleReviewLeave(item.id, 'Rejected')}
              style={styles.wardenBtn}
            />
            <Button
              title="Approve Outpass"
              variant="primary"
              onPress={() => handleReviewLeave(item.id, 'Approved')}
              style={styles.wardenBtn}
            />
          </View>
        ) : null}
      </Card>
    );
  };

  return (
    <View style={styles.container}>
      <Header
        title="Outpass & Leave"
        onBack={() => navigation.goBack()}
        rightAction={!isWarden ? {
          label: '+ Request',
          onPress: () => setModalVisible(true),
        } : undefined}
      />

      <FlatList
        data={leaves}
        keyExtractor={(item) => item.id}
        renderItem={renderLeave}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchLeaves} colors={[colors.accent]} />}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>🏖️</Text>
            <Text style={styles.emptyTitle}>No Outpass Records</Text>
            <Text style={styles.emptyDesc}>Submit an outpass request before leaving the hostel premises.</Text>
          </View>
        }
      />

      {/* New Outpass Modal */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Request Hostel Outpass</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Text style={styles.closeBtn}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView>
              <Text style={styles.fieldLabel}>Outpass Type</Text>
              <View style={styles.typeChips}>
                {LEAVE_TYPES.map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.typeChip, leaveType === t && styles.typeChipActive]}
                    onPress={() => setLeaveType(t)}
                  >
                    <Text style={[styles.typeText, leaveType === t && styles.typeTextActive]}>{t}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input
                label="Reason for Leave"
                placeholder="e.g. Attending family function in hometown"
                value={reason}
                onChangeText={setReason}
              />

              <View style={styles.dateRow}>
                <View style={{ flex: 1, marginRight: 6 }}>
                  <Input
                    label="Departure Date"
                    placeholder="YYYY-MM-DD"
                    value={departureDate}
                    onChangeText={setDepartureDate}
                  />
                </View>
                <View style={{ flex: 1, marginLeft: 6 }}>
                  <Input
                    label="Expected Return"
                    placeholder="YYYY-MM-DD"
                    value={returnDate}
                    onChangeText={setReturnDate}
                  />
                </View>
              </View>

              <Input
                label="Parent Emergency Contact"
                placeholder="+91 9876543210"
                keyboardType="phone-pad"
                value={parentContact}
                onChangeText={setParentContact}
              />

              <Button
                title="Submit Outpass Request"
                onPress={handleCreateLeave}
                loading={submitting}
                style={{ marginTop: 12 }}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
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
    marginBottom: 6,
  },
  title: {
    fontSize: 16,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  studentName: {
    fontFamily: fontFamilies.regular, fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  reasonText: {
    fontFamily: fontFamilies.regular, fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
    marginVertical: 6,
  },
  dateBox: {
    backgroundColor: colors.surfaceSubtle,
    padding: 10,
    borderRadius: 8,
    marginTop: 6,
  },
  dateText: {
    fontSize: 12,
    fontFamily: fontFamilies.semibold,
    color: colors.textPrimary,
  },
  contactText: {
    fontFamily: fontFamilies.regular, fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  wardenActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  wardenBtn: {
    flex: 1,
    marginHorizontal: 4,
    paddingVertical: 10,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  emptyIcon: {
    fontFamily: fontFamilies.regular, fontSize: 48,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  emptyDesc: {
    fontFamily: fontFamilies.regular, fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 6,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.modalBackground,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '85%',
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  closeBtn: {
    fontSize: 18,
    fontFamily: fontFamilies.bold,
    color: colors.textSecondary,
    padding: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontFamily: fontFamilies.semibold,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  typeChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 12,
  },
  typeChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
    marginBottom: 6,
    backgroundColor: colors.surfaceSubtle,
  },
  typeChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  typeText: {
    fontSize: 12,
    fontFamily: fontFamilies.semibold,
    color: colors.textSecondary,
  },
  typeTextActive: {
    color: colors.onAccent,
  },
  dateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
