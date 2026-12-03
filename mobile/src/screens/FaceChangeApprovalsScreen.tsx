import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Modal,
  ScrollView,
  Image,
  Alert,
  RefreshControl,
  TextInput,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { mainApi } from '../services/api';
import { useTheme } from '../contexts/ThemeContext';
import { AppHeader } from '../components/Header';
import { AppCard } from '../components/Card';
import { StatusBadge } from '../components/Badge';
import { AppButton } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { LoadingState } from '../components/LoadingState';
import { fontFamilies } from '../theme/typography';

const STATUS_FILTERS = ['all', 'pending', 'approved', 'completed', 'rejected'] as const;
const YEAR_FILTERS = ['', '1st Year', '2nd Year', '3rd Year', '4th Year'] as const;

export const FaceChangeApprovalsScreen: React.FC = () => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const [yearFilter, setYearFilter] = useState<string>('');
  const [selectedReq, setSelectedReq] = useState<any | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter && statusFilter !== 'all') params.append('status', statusFilter);
      if (yearFilter) params.append('academic_year', yearFilter);
      const res = await mainApi.get(`/biometrics/change-requests?${params.toString()}`);
      setRequests(res.data?.requests || []);
    } catch (e: any) {
      const detail = e.response?.data?.detail;
      const msg =
        e.response?.status === 404 && (!detail || detail === 'Not Found')
          ? 'Photo approval service is not available on the server yet. Please redeploy the backend service.'
          : detail || 'Could not load photo change requests.';
      Alert.alert('Load Error', msg);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, yearFilter]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const handleReview = async (reqId: string, action: 'approve' | 'reject') => {
    setSubmitting(true);
    try {
      const res = await mainApi.post(`/biometrics/change-requests/${reqId}/review`, {
        action,
        note: reviewNote.trim() || undefined,
      });
      Alert.alert(
        action === 'approve' ? 'Approved' : 'Rejected',
        res.data?.message || `Request ${action}d.`
      );
      setSelectedReq(null);
      setReviewNote('');
      await fetchRequests();
    } catch (e: any) {
      const detail = e.response?.data?.detail;
      const msg =
        e.response?.status === 404 && (!detail || detail === 'Not Found')
          ? 'Photo approval review endpoint is not available on the server yet. Please redeploy the backend service.'
          : detail || 'Could not process review.';
      Alert.alert('Action Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const getBadgeVariant = (st: string) => {
    if (st === 'approved' || st === 'completed') return 'success';
    if (st === 'rejected') return 'danger';
    return 'warning';
  };

  const renderItem = ({ item }: { item: any }) => {
    const photos: any[] = item.live_photos || [];
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => {
          setReviewNote('');
          setSelectedReq(item);
        }}
      >
        <AppCard style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={[styles.name, { color: colors.textPrimary }]}>{item.student_name}</Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {item.registration_number || 'No Reg'} • {item.academic_year || 'Year N/A'} • {item.hostel_id || 'Hostel N/A'}
                {item.room_number ? ` (${item.room_number})` : ''}
              </Text>
            </View>
            <StatusBadge label={String(item.status || 'pending').toUpperCase()} variant={getBadgeVariant(item.status)} />
          </View>

          <Text style={[styles.reasonText, { color: colors.textPrimary }]}>
            Reason: {item.reason}
          </Text>

          <View style={styles.footerRow}>
            <Text style={[styles.countBadge, { color: colors.primary, backgroundColor: colors.primarySoft }]}>
              Requested {item.total_requests_by_student || item.request_number || 1}x
            </Text>
            <Text style={[styles.viewPhotosLink, { color: colors.accent }]}>
              Tap to view {photos.length}/6 Live Photos →
            </Text>
          </View>

          {item.reviewed_by_name ? (
            <Text style={[styles.auditText, { color: colors.textMuted }]}>
              Reviewed by {item.reviewed_by_name} ({item.reviewed_by_role})
              {item.review_note ? ` — "${item.review_note}"` : ''}
            </Text>
          ) : null}
        </AppCard>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader
        title="Face Photo Approvals"
        subtitle="Verify 6 live photos before unlocking"
        onBack={() => navigation.goBack()}
      />

      <View style={styles.filterWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {STATUS_FILTERS.map((st) => {
            const active = statusFilter === st;
            return (
              <TouchableOpacity
                key={st}
                onPress={() => setStatusFilter(st)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.accent : colors.surface,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? colors.onAccent : colors.textPrimary }]}>
                  {st.charAt(0).toUpperCase() + st.slice(1)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {YEAR_FILTERS.map((yr) => {
            const active = yearFilter === yr;
            return (
              <TouchableOpacity
                key={yr || 'all_years'}
                onPress={() => setYearFilter(yr)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.accent : colors.surface,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? colors.onAccent : colors.textPrimary }]}>
                  {yr || 'All Years'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading && requests.length === 0 ? (
        <LoadingState message="Loading photo change requests..." cards={4} />
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 24, paddingTop: 4 }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchRequests} colors={[colors.primary]} />}
          ListEmptyComponent={
            <EmptyState
              title="No Photo Change Requests"
              description="No students have requested face photo updates for the selected filters."
            />
          }
        />
      )}

      {/* Detail & 6 Real-Time Photos Modal */}
      <Modal visible={Boolean(selectedReq)} animationType="slide" transparent>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalContent,
              { backgroundColor: colors.surface, paddingBottom: Math.max(insets.bottom, 16) + 12 },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                  {selectedReq?.student_name}
                </Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]}>
                  {selectedReq?.registration_number || 'N/A'} • {selectedReq?.academic_year || 'N/A'} • {selectedReq?.hostel_id || 'N/A'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedReq(null)} style={{ padding: 6 }}>
                <Text style={{ fontFamily: fontFamilies.regular, fontSize: 18, color: colors.textSecondary }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={[styles.infoBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>
                  Request #{selectedReq?.request_number || 1} (Total by student: {selectedReq?.total_requests_by_student || 1}x)
                </Text>
                <Text style={[styles.reasonText, { color: colors.textPrimary, marginTop: 4 }]}>
                  {selectedReq?.reason}
                </Text>
              </View>

              <Text style={[styles.sectionLabel, { color: colors.textPrimary }]}>
                Real-Time 6 Reference Photos (Identity Verification)
              </Text>
              <View style={styles.photoGrid}>
                {(selectedReq?.live_photos || []).map((p: any, idx: number) => (
                  <View key={idx} style={[styles.photoTile, { borderColor: colors.border }]}>
                    <Image source={{ uri: p.secure_url }} style={styles.photoImg} resizeMode="cover" />
                    <Text style={[styles.photoAngle, { color: colors.textSecondary }]} numberOfLines={1}>
                      {p.photo_index || idx + 1}. {p.angle || 'angle'}
                    </Text>
                  </View>
                ))}
              </View>

              {selectedReq?.status === 'pending' ? (
                <View style={{ marginTop: 14 }}>
                  <TextInput
                    style={[
                      styles.noteInput,
                      {
                        color: colors.textPrimary,
                        backgroundColor: colors.surfaceSubtle,
                        borderColor: colors.border,
                      },
                    ]}
                    placeholder="Optional approval / rejection note..."
                    placeholderTextColor={colors.textMuted}
                    value={reviewNote}
                    onChangeText={setReviewNote}
                  />
                  <View style={styles.actionRow}>
                    <AppButton
                      title="Reject"
                      variant="danger"
                      loading={submitting}
                      onPress={() => handleReview(selectedReq.id, 'reject')}
                      style={{ flex: 1 }}
                    />
                    <AppButton
                      title="Approve Unlock"
                      loading={submitting}
                      onPress={() => handleReview(selectedReq.id, 'approve')}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ) : (
                <View style={[styles.infoBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border, marginTop: 12 }]}>
                  <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>
                    Status: {String(selectedReq?.status || '').toUpperCase()}
                  </Text>
                  {selectedReq?.reviewed_by_name ? (
                    <Text style={[styles.meta, { color: colors.textPrimary, marginTop: 4 }]}>
                      By {selectedReq.reviewed_by_name} ({selectedReq.reviewed_by_role})
                    </Text>
                  ) : null}
                  {selectedReq?.review_note ? (
                    <Text style={[styles.meta, { color: colors.textSecondary, marginTop: 2 }]}>
                      Note: {selectedReq.review_note}
                    </Text>
                  ) : null}
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  filterWrap: { paddingVertical: 8 },
  chipRow: { paddingHorizontal: 14, gap: 8, paddingVertical: 4 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  chipText: { fontFamily: fontFamilies.semibold, fontSize: 12 },
  card: { marginHorizontal: 14, marginVertical: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  name: { fontFamily: fontFamilies.bold, fontSize: 15 },
  meta: { fontFamily: fontFamilies.regular, fontSize: 12, marginTop: 2 },
  reasonText: { fontFamily: fontFamilies.regular, fontSize: 13, marginTop: 8, lineHeight: 18 },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  countBadge: {
    fontFamily: fontFamilies.bold,
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  viewPhotosLink: { fontFamily: fontFamilies.semibold, fontSize: 12 },
  auditText: { fontFamily: fontFamilies.regular, fontSize: 11, marginTop: 6 },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 12,
    borderBottomWidth: 1,
    marginBottom: 12,
  },
  modalTitle: { fontFamily: fontFamilies.bold, fontSize: 17 },
  infoBox: { padding: 12, borderRadius: 12, borderWidth: 1, marginBottom: 12 },
  infoLabel: { fontFamily: fontFamilies.semibold, fontSize: 12 },
  sectionLabel: { fontFamily: fontFamilies.bold, fontSize: 14, marginBottom: 8 },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  photoTile: {
    width: '31%',
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 4,
  },
  photoImg: { width: '100%', height: 100 },
  photoAngle: { fontFamily: fontFamilies.medium, fontSize: 10, padding: 4, textAlign: 'center' },
  noteInput: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    marginBottom: 10,
  },
  actionRow: { flexDirection: 'row', gap: 10 },
});
