import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Modal,
  ScrollView, Alert, RefreshControl
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

const AVAILABLE_PERMISSIONS = [
  { key: 'view_students', label: 'View Students' },
  { key: 'manage_attendance', label: 'Manage Attendance & Sessions' },
  { key: 'set_attendance_schedule', label: 'Set Attendance Schedule' },
  { key: 'view_attendance_reports', label: 'View Attendance Reports' },
  { key: 'manage_rooms', label: 'Manage Rooms' },
  { key: 'manage_inventory', label: 'Manage Inventory' },
  { key: 'manage_complaints', label: 'Manage Complaints' },
  { key: 'manage_leave', label: 'Review Leave Requests' },
  { key: 'manage_notices', label: 'Manage Notices' },
  { key: 'manage_fines', label: 'Manage Fines' },
];

export const StaffManagementScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation();
  const [staffList, setStaffList] = useState<any[]>([]);
  const [hostels, setHostels] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterTab, setFilterTab] = useState<'all' | 'warden' | 'assistant_warden' | 'pending_approval'>('all');

  // Create / Edit Modal
  const [formModalVisible, setFormModalVisible] = useState(false);
  const [editingStaff, setEditingStaff] = useState<any>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'warden' | 'assistant_warden'>('warden');
  const [hostelId, setHostelId] = useState('hostel-bh1');
  const [selectedPerms, setSelectedPerms] = useState<string[]>(['view_students', 'manage_attendance']);
  const [saving, setSaving] = useState(false);

  // Reset Password Modal
  const [pwdModalVisible, setPwdModalVisible] = useState(false);
  const [pwdTarget, setPwdTarget] = useState<any>(null);
  const [newPassword, setNewPassword] = useState('');

  // History & Audit Modal
  const [historyModalVisible, setHistoryModalVisible] = useState(false);
  const [historyData, setHistoryData] = useState<any>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [staffRes, hostelRes] = await Promise.all([
        mainApi.get('/staff'),
        mainApi.get('/hostels'),
      ]);
      setStaffList(staffRes.data || []);
      setHostels(hostelRes.data || []);
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to load staff accounts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const openCreateModal = () => {
    setEditingStaff(null);
    setFullName('');
    setEmail('');
    setPassword('');
    setPhone('');
    setRole('warden');
    setHostelId(hostels[0]?.hostel_id || 'hostel-bh1');
    setSelectedPerms(['view_students', 'manage_attendance', 'set_attendance_schedule', 'manage_rooms']);
    setFormModalVisible(true);
  };

  const openEditModal = (item: any) => {
    setEditingStaff(item);
    setFullName(item.full_name || '');
    setEmail(item.email || '');
    setPhone(item.phone_number || '');
    setRole(item.role || 'warden');
    setHostelId(item.hostel_id || hostels[0]?.hostel_id || 'hostel-bh1');
    setSelectedPerms(item.permissions || []);
    setFormModalVisible(true);
  };

  const togglePerm = (key: string) => {
    setSelectedPerms((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]
    );
  };

  const handleSaveStaff = async () => {
    if (!fullName.trim() || (!editingStaff && (!email.trim() || password.length < 8))) {
      Alert.alert('Validation Error', 'Please fill full name, valid email, and password (min 8 chars).');
      return;
    }
    setSaving(true);
    try {
      if (editingStaff) {
        await mainApi.put(`/staff/${editingStaff.id}`, {
          full_name: fullName.trim(),
          phone_number: phone.trim() || null,
          role,
          hostel_id: hostelId,
          assigned_hostels: [hostelId],
          permissions: selectedPerms,
        });
        Alert.alert('Updated', 'Staff account updated successfully.');
      } else {
        await mainApi.post('/staff', {
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          phone_number: phone.trim() || null,
          role,
          hostel_id: hostelId,
          assigned_hostels: [hostelId],
          permissions: selectedPerms,
          auto_approve: true,
        });
        Alert.alert('Created', `${role === 'warden' ? 'Warden' : 'Assistant Warden'} account created & activated.`);
      }
      setFormModalVisible(false);
      await fetchData();
    } catch (e: any) {
      Alert.alert('Operation Failed', e.response?.data?.detail || 'Could not save staff account.');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (item: any) => {
    try {
      await mainApi.post(`/staff/${item.id}/approve`, {});
      Alert.alert('Approved', `${item.full_name} can now log in.`);
      await fetchData();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to approve');
    }
  };

  const handleReject = async (item: any) => {
    try {
      await mainApi.post(`/staff/${item.id}/reject`, { remarks: 'Rejected by Super Admin' });
      Alert.alert('Rejected', `${item.full_name}'s registration was rejected.`);
      await fetchData();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to reject');
    }
  };

  const handleToggleActive = async (item: any) => {
    try {
      const res = await mainApi.post(`/staff/${item.id}/toggle-active`);
      Alert.alert('Status Updated', res.data.message);
      await fetchData();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to update status');
    }
  };

  const handleDeleteStaff = (item: any) => {
    Alert.alert(
      'Delete Staff Account',
      `Are you sure you want to delete ${item.full_name} (${item.staff_id || item.role})? They will immediately lose all system access.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await mainApi.delete(`/staff/${item.id}`);
              Alert.alert('Deleted', `${item.full_name} has been deleted.`);
              await fetchData();
            } catch (e: any) {
              Alert.alert('Error', e.response?.data?.detail || 'Failed to delete staff');
            }
          },
        },
      ]
    );
  };

  const handleResetPassword = async () => {
    if (!pwdTarget || newPassword.length < 8) {
      Alert.alert('Invalid Password', 'Password must be at least 8 characters.');
      return;
    }
    try {
      await mainApi.post(`/staff/${pwdTarget.id}/reset-password`, { new_password: newPassword });
      Alert.alert('Password Reset', `Password updated for ${pwdTarget.full_name}.`);
      setPwdModalVisible(false);
      setNewPassword('');
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to reset password');
    }
  };

  const handleViewHistory = async (item: any) => {
    try {
      const res = await mainApi.get(`/staff/${item.id}/login-history`);
      setHistoryData(res.data);
      setHistoryModalVisible(true);
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to load login history');
    }
  };

  const filteredStaff = staffList.filter((s) => {
    if (filterTab === 'all') return true;
    if (filterTab === 'pending_approval') return s.approval_status === 'pending_approval';
    return s.role === filterTab;
  });

  const renderStaffCard = ({ item }: { item: any }) => {
    const isPending = item.approval_status === 'pending_approval';
    const isRejected = item.approval_status === 'rejected';
    return (
      <Card style={styles.card}>
        <View style={styles.cardTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{item.full_name}</Text>
            <Text style={styles.meta}>
              {item.staff_id || 'NO-ID'} &bull; {item.role === 'warden' ? 'Hostel Warden' : 'Assistant Warden'}
            </Text>
            <Text style={styles.email}>{item.email}</Text>
            <Text style={styles.hostel}>Hostel: {item.hostel_id || 'Unassigned'}</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Badge
              label={isPending ? 'Pending' : isRejected ? 'Rejected' : item.is_active ? 'Active' : 'Inactive'}
              variant={isPending ? 'warning' : isRejected ? 'danger' : item.is_active ? 'success' : 'neutral'}
            />
          </View>
        </View>

        <View style={styles.actionRow}>
          {isPending ? (
            <>
              <TouchableOpacity style={[styles.chipBtn, styles.chipSuccess]} onPress={() => handleApprove(item)}>
                <Text style={styles.chipTextLight}>✓ Approve</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.chipBtn, styles.chipDanger]} onPress={() => handleReject(item)}>
                <Text style={styles.chipTextLight}>✕ Reject</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <TouchableOpacity style={styles.chipBtn} onPress={() => openEditModal(item)}>
                <Text style={styles.chipText}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.chipBtn} onPress={() => handleToggleActive(item)}>
                <Text style={styles.chipText}>{item.is_active ? 'Deactivate' : 'Activate'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.chipBtn}
                onPress={() => { setPwdTarget(item); setNewPassword(''); setPwdModalVisible(true); }}
              >
                <Text style={styles.chipText}>Reset Pwd</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.chipBtn} onPress={() => handleViewHistory(item)}>
                <Text style={styles.chipText}>Logs</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.chipBtn, styles.chipDanger]} onPress={() => handleDeleteStaff(item)}>
                <Text style={styles.chipTextLight}>Delete</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </Card>
    );
  };

  return (
    <View style={styles.container}>
      <Header
        title="Staff Management"
        subtitle="Wardens & Assistant Wardens"
        onBack={() => navigation.goBack()}
        rightAction={{ label: '+ Add Staff', onPress: openCreateModal }}
      />

      {/* Filter Pills */}
      <View style={styles.filterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
          {[
            { key: 'all', label: 'All Staff' },
            { key: 'warden', label: 'Wardens' },
            { key: 'assistant_warden', label: 'Assistants' },
            { key: 'pending_approval', label: 'Pending Approval' },
          ].map((tab) => (
            <TouchableOpacity
              key={tab.key}
              style={[styles.filterPill, filterTab === tab.key && styles.filterPillActive]}
              onPress={() => setFilterTab(tab.key as any)}
            >
              <Text style={[styles.filterText, filterTab === tab.key && styles.filterTextActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={filteredStaff}
        keyExtractor={(item) => item.id}
        renderItem={renderStaffCard}
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchData} colors={[colors.primary]} />}
        ListEmptyComponent={<Text style={styles.empty}>No staff records found for this filter.</Text>}
      />

      {/* Create / Edit Staff Modal */}
      <Modal visible={formModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingStaff ? 'Edit Staff Account' : 'Create Staff Account'}</Text>
              <TouchableOpacity onPress={() => setFormModalVisible(false)}>
                <Text style={styles.closeBtn}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Input label="Full Name" value={fullName} onChangeText={setFullName} placeholder="e.g. Rajesh Verma" />
              {!editingStaff && (
                <>
                  <Input label="Official Email" value={email} onChangeText={setEmail} placeholder="warden@college.edu" keyboardType="email-address" autoCapitalize="none" />
                  <Input label="Initial Password (min 8 chars)" value={password} onChangeText={setPassword} secureTextEntry placeholder="Password@123" />
                </>
              )}
              <Input label="Phone Number" value={phone} onChangeText={setPhone} placeholder="+91 9876543210" keyboardType="phone-pad" />

              <Text style={styles.fieldLabel}>Role</Text>
              <View style={styles.rowGap}>
                {(['warden', 'assistant_warden'] as const).map((r) => (
                  <TouchableOpacity
                    key={r}
                    style={[styles.selectChip, role === r && styles.selectChipActive]}
                    onPress={() => setRole(r)}
                  >
                    <Text style={[styles.selectChipText, role === r && styles.selectChipTextActive]}>
                      {r === 'warden' ? 'Hostel Warden' : 'Assistant Warden'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Assign Hostel</Text>
              <View style={styles.rowGap}>
                {(hostels.length > 0 ? hostels : [{ hostel_id: 'hostel-bh1', name: 'Kaveri' }, { hostel_id: 'hostel-gh1', name: 'Ganga' }, { hostel_id: 'hostel-pg1', name: 'Yamuna' }]).map((h: any) => (
                  <TouchableOpacity
                    key={h.hostel_id}
                    style={[styles.selectChip, hostelId === h.hostel_id && styles.selectChipActive]}
                    onPress={() => setHostelId(h.hostel_id)}
                  >
                    <Text style={[styles.selectChipText, hostelId === h.hostel_id && styles.selectChipTextActive]}>
                      {h.hostel_id}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Granular Permissions</Text>
              <View style={styles.permGrid}>
                {AVAILABLE_PERMISSIONS.map((p) => {
                  const active = selectedPerms.includes(p.key);
                  return (
                    <TouchableOpacity
                      key={p.key}
                      style={[styles.permChip, active && styles.permChipActive]}
                      onPress={() => togglePerm(p.key)}
                    >
                      <Text style={[styles.permText, active && styles.permTextActive]}>
                        {active ? '✓ ' : ''}{p.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Button title={editingStaff ? 'Save Changes' : 'Create & Activate Staff'} onPress={handleSaveStaff} loading={saving} style={{ marginTop: 16 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Reset Password Modal */}
      <Modal visible={pwdModalVisible} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: 300 }]}>
            <Text style={styles.modalTitle}>Reset Password: {pwdTarget?.full_name}</Text>
            <Input label="New Password" value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="Min 8 characters" />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              <Button title="Cancel" variant="outline" onPress={() => setPwdModalVisible(false)} style={{ flex: 1 }} />
              <Button title="Reset" onPress={handleResetPassword} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Login History & Audit Logs Modal */}
      <Modal visible={historyModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Staff Logs: {historyData?.full_name}</Text>
              <TouchableOpacity onPress={() => setHistoryModalVisible(false)}>
                <Text style={styles.closeBtn}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView>
              <Text style={styles.fieldLabel}>Login History</Text>
              {(historyData?.login_history || []).length === 0 ? (
                <Text style={styles.emptySmall}>No logins recorded yet.</Text>
              ) : (
                historyData.login_history.map((lh: any, idx: number) => (
                  <View key={idx} style={styles.logItem}>
                    <Text style={styles.logTitle}>{new Date(lh.timestamp).toLocaleString()}</Text>
                    <Text style={styles.logSub}>IP: {lh.ip_address || 'Unknown'} &bull; {lh.device_info || 'App'}</Text>
                  </View>
                ))
              )}

              <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Activity & Audit Logs</Text>
              {(historyData?.activity_logs || []).length === 0 ? (
                <Text style={styles.emptySmall}>No audit activity recorded.</Text>
              ) : (
                historyData.activity_logs.map((al: any, idx: number) => (
                  <View key={idx} style={styles.logItem}>
                    <Text style={styles.logTitle}>{al.action}</Text>
                    <Text style={styles.logSub}>By: {al.actor_name} &bull; {new Date(al.timestamp).toLocaleString()}</Text>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  filterBar: { paddingVertical: 10, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterPill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: colors.surfaceSubtle },
  filterPillActive: { backgroundColor: colors.navy },
  filterText: { fontSize: 12, fontFamily: fontFamilies.semibold, color: colors.textSecondary },
  filterTextActive: { color: colors.textInverse },
  card: { marginHorizontal: 16, marginTop: 10 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  name: { fontSize: 16, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  meta: { fontSize: 12, fontFamily: fontFamilies.semibold, color: colors.accent, marginTop: 2 },
  email: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  hostel: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textMuted, marginTop: 2 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  chipBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.border },
  chipSuccess: { backgroundColor: colors.success, borderColor: colors.success },
  chipDanger: { backgroundColor: colors.error, borderColor: colors.error },
  chipText: { fontSize: 11, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  chipTextLight: { fontSize: 11, fontFamily: fontFamilies.bold, color: colors.onAccent },
  empty: { textAlign: 'center', marginTop: 40, color: colors.textMuted, fontFamily: fontFamilies.regular, fontSize: 14 },
  emptySmall: { color: colors.textMuted, fontFamily: fontFamilies.regular, fontSize: 12, marginBottom: 8 },
  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalContent: { backgroundColor: colors.modalBackground, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '88%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  modalTitle: { fontSize: 18, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  closeBtn: { fontFamily: fontFamilies.regular, fontSize: 20, color: colors.textMuted, padding: 4 },
  fieldLabel: { fontSize: 13, fontFamily: fontFamilies.bold, color: colors.textPrimary, marginTop: 10, marginBottom: 6 },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  selectChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: colors.borderDark, backgroundColor: colors.surfaceSubtle },
  selectChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  selectChipText: { fontSize: 12, fontFamily: fontFamilies.semibold, color: colors.textPrimary },
  selectChipTextActive: { color: colors.onAccent },
  permGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  permChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.border },
  permChipActive: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  permText: { fontSize: 11, color: colors.textSecondary, fontFamily: fontFamilies.semibold },
  permTextActive: { color: colors.accent, fontFamily: fontFamilies.bold },
  logItem: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  logTitle: { fontSize: 13, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  logSub: { fontFamily: fontFamilies.regular, fontSize: 11, color: colors.textSecondary, marginTop: 2 },
});
