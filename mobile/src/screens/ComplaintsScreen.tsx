import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Modal, Alert, RefreshControl, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, Complaint } from '../types';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

const CATEGORIES = ['Fan', 'Electricity', 'Water', 'Furniture', 'Cleanliness', 'Internet', 'Room Maintenance', 'Other'];

export const ComplaintsScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);

  // New complaint form state
  const [category, setCategory] = useState('Fan');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchComplaints = async () => {
    setLoading(true);
    try {
      const res = await mainApi.get('/complaints');
      setComplaints(res.data);
    } catch (e) {
      console.warn('Error fetching complaints:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchComplaints();
  }, []);

  const handleCreateComplaint = async () => {
    if (!title || !description) {
      Alert.alert('Required Fields', 'Please enter a title and description for your complaint.');
      return;
    }

    setSubmitting(true);
    try {
      await mainApi.post('/complaints', {
        category,
        title,
        description,
      });

      Alert.alert('Complaint Filed', 'Your complaint has been submitted to the hostel administration.');
      setModalVisible(false);
      setTitle('');
      setDescription('');
      fetchComplaints();
    } catch (e: any) {
      Alert.alert('Submission Error', e.response?.data?.detail || 'Failed to file complaint');
    } finally {
      setSubmitting(false);
    }
  };

  const renderComplaint = ({ item }: { item: Complaint }) => {
    const isResolved = item.status === 'Resolved';
    const isInProgress = item.status === 'In Progress';

    return (
      <Card style={styles.card}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.categoryBadge}>Category: {item.category}</Text>
          </View>
          <Badge
            label={item.status}
            variant={isResolved ? 'success' : isInProgress ? 'warning' : 'info'}
          />
        </View>

        <Text style={styles.desc}>{item.description}</Text>

        <View style={styles.footerRow}>
          <Text style={styles.meta}>
            Room {item.room_number || '101'} &bull; {item.created_at?.substring(0, 10)}
          </Text>
          {item.assigned_to ? (
            <Text style={styles.assigned}>Assigned: {item.assigned_to}</Text>
          ) : null}
        </View>
      </Card>
    );
  };

  return (
    <View style={styles.container}>
      <Header
        title="Hostel Complaints"
        onBack={() => navigation.goBack()}
        rightAction={{
          label: '+ New',
          onPress: () => setModalVisible(true),
        }}
      />

      <FlatList
        data={complaints}
        keyExtractor={(item) => item.id}
        renderItem={renderComplaint}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchComplaints} colors={[colors.accent]} />}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>🛠️</Text>
            <Text style={styles.emptyTitle}>No Active Complaints</Text>
            <Text style={styles.emptyDesc}>Tap "+ New" to submit a maintenance or facility complaint.</Text>
          </View>
        }
      />

      {/* New Complaint Modal */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>File Maintenance Complaint</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Text style={styles.closeBtn}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView>
              <Text style={styles.fieldLabel}>Category</Text>
              <View style={styles.catChips}>
                {CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    style={[styles.catChip, category === c && styles.catChipActive]}
                    onPress={() => setCategory(c)}
                  >
                    <Text style={[styles.catText, category === c && styles.catTextActive]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input
                label="Complaint Title"
                placeholder="e.g. Ceiling fan not rotating"
                value={title}
                onChangeText={setTitle}
              />

              <Input
                label="Detailed Description"
                placeholder="Provide details about the issue and location..."
                multiline
                numberOfLines={3}
                value={description}
                onChangeText={setDescription}
                style={{ height: 80, textAlignVertical: 'top' }}
              />

              <Button
                title="Submit Complaint"
                onPress={handleCreateComplaint}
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
    fontSize: 15,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  categoryBadge: {
    fontSize: 12,
    color: colors.primary,
    fontFamily: fontFamilies.semibold,
    marginTop: 2,
  },
  desc: {
    fontFamily: fontFamilies.regular, fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
    marginVertical: 6,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
    marginTop: 6,
  },
  meta: {
    fontFamily: fontFamilies.regular, fontSize: 11,
    color: colors.textMuted,
  },
  assigned: {
    fontSize: 11,
    fontFamily: fontFamilies.semibold,
    color: colors.accentTeal,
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
  catChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 12,
  },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
    marginBottom: 6,
    backgroundColor: colors.surfaceSubtle,
  },
  catChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  catText: {
    fontSize: 12,
    fontFamily: fontFamilies.semibold,
    color: colors.textSecondary,
  },
  catTextActive: {
    color: colors.onAccent,
  },
});
