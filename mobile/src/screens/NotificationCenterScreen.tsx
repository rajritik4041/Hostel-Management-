import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, Modal, ScrollView, Alert
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList, AppNotification } from '../types';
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

const NOTICE_CATEGORIES = ['General', 'Urgent', 'Maintenance', 'Mess'];

export const NotificationCenterScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const canCreateNotice =
    user?.role === 'super_admin' || user?.role === 'warden' || user?.role === 'assistant_warden';

  const [activeTab, setActiveTab] = useState<'notices' | 'alerts'>('notices');
  const [notices, setNotices] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);

  // Create Notice Modal
  const [modalVisible, setModalVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('General');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [notiRes, noticesRes] = await Promise.all([
        mainApi.get('/notifications'),
        mainApi.get('/notices'),
      ]);
      setNotifications(notiRes.data || []);
      setNotices(noticesRes.data || []);
    } catch (e) {
      console.warn('Error fetching notices/notifications:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleMarkAllRead = async () => {
    try {
      await mainApi.put('/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (e) {
      console.warn('Error marking read:', e);
    }
  };

  const handleCreateNotice = async () => {
    if (!title.trim() || !content.trim()) {
      Alert.alert('Required Fields', 'Notice title and content are required.');
      return;
    }
    setSaving(true);
    try {
      await mainApi.post('/notices', {
        hostel_id: user?.role === 'super_admin' ? null : (user?.hostel_id || null),
        title: title.trim(),
        content: content.trim(),
        category,
        is_pinned: isPinned,
      });
      Alert.alert('Notice Published', 'Your notice is now visible to students.');
      setModalVisible(false);
      setTitle('');
      setContent('');
      setIsPinned(false);
      await fetchData();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to publish notice.');
    } finally {
      setSaving(false);
    }
  };

  const renderNotice = ({ item }: { item: any }) => (
    <Card style={item.is_pinned ? { ...styles.card, ...styles.unreadCard } : styles.card}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{item.is_pinned ? '📌 ' : ''}{item.title}</Text>
          <Text style={styles.type}>
            {item.category?.toUpperCase()} &bull; By {item.author_name} ({item.author_role?.replace('_', ' ')})
          </Text>
        </View>
        <Badge
          label={item.category || 'General'}
          variant={item.category === 'Urgent' ? 'danger' : item.is_pinned ? 'primary' : 'info'}
        />
      </View>
      <Text style={styles.message}>{item.content}</Text>
      <Text style={styles.date}>{item.created_at?.substring(0, 16).replace('T', ' ')}</Text>
    </Card>
  );

  const handleNotificationPress = async (item: AppNotification) => {
    if (!item.is_read) {
      try {
        await mainApi.put(`/notifications/${item.id}/read`);
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
        );
      } catch (e) {
        console.warn('Error marking notification read:', e);
      }
    }

    const t = String(item.type || '').toLowerCase();
    if (t === 'fine' || t === 'payment') {
      navigation.navigate('FinesList');
    } else if (t === 'notice') {
      setActiveTab('notices');
    } else if (t === 'leave') {
      navigation.navigate('LeaveList');
    } else if (t === 'complaint') {
      navigation.navigate('ComplaintsList');
    } else if (t === 'attendance') {
      navigation.navigate('AttendanceHistory', {});
    }
  };

  const renderNotification = ({ item }: { item: AppNotification }) => (
    <TouchableOpacity activeOpacity={0.85} onPress={() => handleNotificationPress(item)}>
      <Card style={!item.is_read ? { ...styles.card, ...styles.unreadCard } : styles.card}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.type}>Category: {item.type.toUpperCase()}</Text>
          </View>
          {!item.is_read ? <Badge label="New" variant="primary" /> : null}
        </View>
        <Text style={styles.message}>{item.message}</Text>
        <Text style={styles.date}>{item.created_at?.substring(0, 16).replace('T', ' ')} UTC &bull; Tap to view</Text>
      </Card>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <Header
        title="Notices & Alerts"
        subtitle={canCreateNotice ? 'Publish Hostel Circulars' : 'Official Circulars & Alerts'}
        onBack={() => navigation.goBack()}
        rightAction={
          canCreateNotice
            ? { label: '+ Notice', onPress: () => setModalVisible(true) }
            : { label: 'Mark Read', onPress: handleMarkAllRead }
        }
      />

      {/* Tabs */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'notices' && styles.tabBtnActive]}
          onPress={() => setActiveTab('notices')}
        >
          <Text style={[styles.tabTxt, activeTab === 'notices' && styles.tabTxtActive]}>
            📢 Hostel Notices ({notices.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'alerts' && styles.tabBtnActive]}
          onPress={() => setActiveTab('alerts')}
        >
          <Text style={[styles.tabTxt, activeTab === 'alerts' && styles.tabTxtActive]}>
            🔔 Personal Alerts ({notifications.length})
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'notices' ? (
        <FlatList
          data={notices}
          keyExtractor={(item) => item.id}
          renderItem={renderNotice}
          contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 20) + 32 }]}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchData} colors={[colors.primary]} />}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>📢</Text>
              <Text style={styles.emptyTitle}>No Notices Yet</Text>
              <Text style={styles.emptyDesc}>Official hostel notices from Warden & Admin appear here.</Text>
            </View>
          }
        />
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          renderItem={renderNotification}
          contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 20) + 32 }]}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchData} colors={[colors.primary]} />}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>🔔</Text>
              <Text style={styles.emptyTitle}>No Personal Alerts</Text>
              <Text style={styles.emptyDesc}>Activity alerts for fines, attendance, and leaves will appear here.</Text>
            </View>
          }
        />
      )}

      {/* Create Notice Modal (Super Admin / Warden / Assistant Warden) */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Publish Hostel Notice</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Text style={styles.closeBtn}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
              <Input label="Notice Title *" value={title} onChangeText={setTitle} placeholder="e.g. Water Supply Maintenance" />
              <Text style={styles.fieldLabel}>Category</Text>
              <View style={styles.catRow}>
                {NOTICE_CATEGORIES.map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.catChip, category === cat && styles.catChipActive]}
                    onPress={() => setCategory(cat)}
                  >
                    <Text style={[styles.catTxt, category === cat && styles.catTxtActive]}>{cat}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Input
                label="Notice Details *"
                value={content}
                onChangeText={setContent}
                placeholder="Write the full circular or announcement..."
                multiline
              />
              <TouchableOpacity style={styles.pinRow} onPress={() => setIsPinned(!isPinned)}>
                <View style={[styles.checkbox, isPinned && styles.checkboxActive]}>
                  {isPinned && <Text style={{ color: colors.onAccent, fontSize: 11, fontFamily: fontFamilies.bold }}>✓</Text>}
                </View>
                <Text style={styles.pinTxt}>Pin this notice to the top</Text>
              </TouchableOpacity>
              <Button title="Publish Notice" onPress={handleCreateNotice} loading={saving} style={{ marginTop: 12 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  tabRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
  tabBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  tabBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabTxt: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.textSecondary },
  tabTxtActive: { color: colors.onAccent },
  list: { paddingVertical: 10 },
  card: { padding: 16 },
  unreadCard: { borderLeftWidth: 4, borderLeftColor: colors.accent },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 },
  title: { fontSize: 15, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  type: { fontSize: 11, color: colors.textMuted, fontFamily: fontFamilies.semibold, marginTop: 2 },
  message: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.textSecondary, lineHeight: 18, marginVertical: 6 },
  date: { fontFamily: fontFamilies.regular, fontSize: 11, color: colors.textMuted },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', padding: 40 },
  emptyIcon: { fontFamily: fontFamilies.regular, fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 16, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  emptyDesc: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: 6 },
  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalContent: { backgroundColor: colors.modalBackground, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 18, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  closeBtn: { fontFamily: fontFamilies.regular, fontSize: 20, color: colors.textMuted, padding: 4 },
  fieldLabel: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.textSecondary, marginBottom: 6 },
  catRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  catChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.border },
  catChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  catTxt: { fontSize: 12, fontFamily: fontFamilies.semibold, color: colors.textSecondary },
  catTxtActive: { color: colors.onAccent },
  pinRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  checkbox: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, borderColor: colors.accent, justifyContent: 'center', alignItems: 'center', marginRight: 8 },
  checkboxActive: { backgroundColor: colors.accent },
  pinTxt: { fontSize: 13, color: colors.textPrimary, fontFamily: fontFamilies.semibold },
});
