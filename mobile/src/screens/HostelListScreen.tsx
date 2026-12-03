import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Modal,
  ScrollView,
  Alert,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, Hostel } from '../types';
import { mainApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { AppInput } from '../components/Input';
import { AppIcon } from '../components/AppIcon';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

const HOSTEL_TYPES = ['Boys', 'Girls', 'Co-Ed', 'PG'];

export const HostelListScreen: React.FC = () => {
  const { colors } = useTheme();
  const { user } = useAuth();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [hostels, setHostels] = useState<Hostel[]>([]);
  const [loading, setLoading] = useState(false);

  const isSuperAdmin = user?.role === 'super_admin';

  // Add / Edit Hostel Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [editingHostel, setEditingHostel] = useState<Hostel | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [hostelIdInput, setHostelIdInput] = useState('');
  const [type, setType] = useState('Boys');
  const [address, setAddress] = useState('');
  const [totalFloors, setTotalFloors] = useState('3');
  const [totalRooms, setTotalRooms] = useState('60');
  const [totalCapacity, setTotalCapacity] = useState('120');

  const fetchHostels = async () => {
    setLoading(true);
    try {
      const res = await mainApi.get('/hostels');
      setHostels(res.data);
    } catch (e) {
      console.warn('Error fetching hostels:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHostels();
  }, []);

  const openAddModal = () => {
    setEditingHostel(null);
    setName('');
    setCode('');
    setHostelIdInput('');
    setType('Boys');
    setAddress('');
    setTotalFloors('3');
    setTotalRooms('60');
    setTotalCapacity('120');
    setModalVisible(true);
  };

  const openEditModal = (hostel: Hostel) => {
    setEditingHostel(hostel);
    setName(hostel.name);
    setCode(hostel.code);
    setHostelIdInput(hostel.hostel_id);
    setType(hostel.type || 'Boys');
    setAddress(hostel.address || '');
    setTotalFloors(String(hostel.total_floors ?? 3));
    setTotalRooms(String(hostel.total_rooms ?? 60));
    setTotalCapacity(String(hostel.total_capacity ?? 120));
    setModalVisible(true);
  };

  const handleCodeChange = (val: string) => {
    setCode(val);
    if (!editingHostel) {
      const slug = val
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      setHostelIdInput(slug ? `hostel-${slug}` : '');
    }
  };

  const handleSaveHostel = async () => {
    if (!name.trim()) {
      Alert.alert('Validation', 'Please enter a hostel name.');
      return;
    }
    if (!code.trim()) {
      Alert.alert('Validation', 'Please enter a hostel code (e.g. BH-1).');
      return;
    }
    if (!address.trim()) {
      Alert.alert('Validation', 'Please enter the hostel address.');
      return;
    }

    const floorsNum = Math.max(1, parseInt(totalFloors, 10) || 1);
    const roomsNum = Math.max(1, parseInt(totalRooms, 10) || 1);
    const capacityNum = Math.max(1, parseInt(totalCapacity, 10) || 1);

    setSaving(true);
    try {
      if (editingHostel) {
        const payload: any = {
          name: name.trim(),
          type,
          address: address.trim(),
          total_floors: floorsNum,
          total_rooms: roomsNum,
          total_capacity: capacityNum,
        };
        if (isSuperAdmin) {
          payload.code = code.trim();
        }
        await mainApi.put(`/hostels/${editingHostel.hostel_id}`, payload);
        Alert.alert('Updated', `Hostel "${name.trim()}" updated successfully.`);
      } else {
        const generatedId =
          hostelIdInput.trim() ||
          `hostel-${code
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')}`;
        await mainApi.post('/hostels', {
          hostel_id: generatedId,
          name: name.trim(),
          code: code.trim(),
          type,
          address: address.trim(),
          total_floors: floorsNum,
          total_rooms: roomsNum,
          total_capacity: capacityNum,
        });
        Alert.alert('Created', `Hostel "${name.trim()}" added successfully.`);
      }
      setModalVisible(false);
      await fetchHostels();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to save hostel.');
    } finally {
      setSaving(false);
    }
  };

  const renderHostel = ({ item }: { item: Hostel }) => {
    const canEdit = isSuperAdmin || (user?.role === 'warden' && user?.hostel_id === item.hostel_id);
    return (
      <Card style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.titleArea}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.code}>Code: {item.code} &bull; {item.type} Hostel</Text>
          </View>
          <View style={styles.headerRight}>
            <Badge
              label={item.has_geofence ? 'Geofence Active' : 'No Geofence'}
              variant={item.has_geofence ? 'success' : 'warning'}
            />
            {canEdit && (
              <TouchableOpacity
                onPress={() => openEditModal(item)}
                style={[styles.editChip, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}
                activeOpacity={0.75}
              >
                <AppIcon name="settings" size={13} color={colors.primary} />
                <Text style={[styles.editChipText, { color: colors.primary }]}>Edit</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <Text style={styles.address}>📍 {item.address}</Text>

        <View style={styles.statsGrid}>
          <View style={styles.statBox}>
            <Text style={styles.statVal}>{item.total_floors}</Text>
            <Text style={styles.statLbl}>Floors</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statVal}>{item.total_rooms}</Text>
            <Text style={styles.statLbl}>Rooms</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statVal}>{item.total_capacity}</Text>
            <Text style={styles.statLbl}>Capacity</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={[styles.statVal, { color: colors.success }]}>{item.available_beds}</Text>
            <Text style={styles.statLbl}>Available</Text>
          </View>
        </View>

        <View style={styles.btnRow}>
          <Button
            title="Inspect Rooms"
            variant="outline"
            size="sm"
            onPress={() => navigation.navigate('RoomList', { hostelId: item.hostel_id })}
            style={styles.actionBtn}
          />
          <Button
            title="GPS Boundary"
            variant="primary"
            size="sm"
            onPress={() => navigation.navigate('HostelBoundaryMap', { hostelId: item.hostel_id })}
            style={styles.actionBtn}
          />
        </View>
      </Card>
    );
  };

  return (
    <View style={styles.container}>
      <Header
        title="Campus Hostels"
        onBack={() => navigation.goBack()}
        rightAction={isSuperAdmin ? { label: '+ Add', onPress: openAddModal } : undefined}
      />
      <FlatList
        data={hostels}
        keyExtractor={(item) => item.hostel_id}
        renderItem={renderHostel}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchHostels} colors={[colors.primary]} />}
      />

      {/* Add / Edit Hostel Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                {editingHostel ? 'Edit Hostel' : 'Add New Hostel'}
              </Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Text style={{ color: colors.textSecondary, fontSize: 18, fontFamily: fontFamilies.bold }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <AppInput
                label="Hostel Name *"
                value={name}
                onChangeText={setName}
                placeholder="e.g. Kaveri Boys Hostel"
              />
              <View style={styles.rowGap}>
                <View style={{ flex: 1 }}>
                  <AppInput
                    label="Hostel Code *"
                    value={code}
                    onChangeText={handleCodeChange}
                    placeholder="e.g. BH-1"
                    editable={isSuperAdmin}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppInput
                    label="Hostel ID"
                    value={hostelIdInput}
                    onChangeText={setHostelIdInput}
                    placeholder="hostel-bh1"
                    editable={!editingHostel}
                  />
                </View>
              </View>

              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Hostel Type</Text>
              <View style={styles.typeRow}>
                {HOSTEL_TYPES.map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[
                      styles.typeChip,
                      {
                        backgroundColor: type === t ? colors.primary : colors.surfaceSubtle,
                        borderColor: type === t ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setType(t)}
                  >
                    <Text
                      style={[
                        styles.typeChipText,
                        { color: type === t ? colors.textInverse : colors.textPrimary },
                      ]}
                    >
                      {t}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <AppInput
                label="Address *"
                value={address}
                onChangeText={setAddress}
                placeholder="North Campus, Engineering Block"
              />

              <View style={styles.rowGap}>
                <View style={{ flex: 1 }}>
                  <AppInput
                    label="Floors"
                    value={totalFloors}
                    onChangeText={setTotalFloors}
                    keyboardType="numeric"
                    placeholder="3"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppInput
                    label="Rooms"
                    value={totalRooms}
                    onChangeText={setTotalRooms}
                    keyboardType="numeric"
                    placeholder="60"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppInput
                    label="Capacity"
                    value={totalCapacity}
                    onChangeText={setTotalCapacity}
                    keyboardType="numeric"
                    placeholder="120"
                  />
                </View>
              </View>

              <View style={styles.modalActions}>
                <Button
                  title="Cancel"
                  variant="outline"
                  size="sm"
                  onPress={() => setModalVisible(false)}
                  style={{ flex: 1 }}
                />
                <Button
                  title={editingHostel ? 'Save Changes' : 'Create Hostel'}
                  size="sm"
                  loading={saving}
                  onPress={handleSaveHostel}
                  style={{ flex: 1 }}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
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
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: 6,
    },
    titleArea: {
      flex: 1,
      marginRight: 8,
    },
    headerRight: {
      alignItems: 'flex-end',
      gap: 6,
    },
    editChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 8,
      borderWidth: 1,
    },
    editChipText: {
      fontFamily: fontFamilies.semibold,
      fontSize: 11,
    },
    name: {
      fontSize: 16,
      fontFamily: fontFamilies.bold,
      color: colors.textPrimary,
    },
    code: {
      fontFamily: fontFamilies.regular, fontSize: 12,
      color: colors.textSecondary,
      marginTop: 2,
    },
    address: {
      fontFamily: fontFamilies.regular, fontSize: 12,
      color: colors.textMuted,
      marginBottom: 12,
    },
    statsGrid: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceSubtle,
      borderRadius: 10,
      padding: 10,
      marginBottom: 12,
    },
    statBox: {
      flex: 1,
      alignItems: 'center',
    },
    statVal: {
      fontSize: 16,
      fontFamily: fontFamilies.bold,
      color: colors.textPrimary,
    },
    statLbl: {
      fontSize: 10,
      fontFamily: fontFamilies.semibold,
      color: colors.textSecondary,
      textTransform: 'uppercase',
      marginTop: 2,
    },
    btnRow: {
      flexDirection: 'row',
      gap: 8,
    },
    actionBtn: {
      flex: 1,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: 'center',
      padding: 16,
    },
    modalContent: {
      borderRadius: 18,
      padding: 18,
      maxHeight: '88%',
    },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    modalTitle: {
      fontFamily: fontFamilies.bold,
      fontSize: 18,
    },
    rowGap: {
      flexDirection: 'row',
      gap: 10,
    },
    fieldLabel: {
      fontFamily: fontFamilies.semibold,
      fontSize: 12,
      marginBottom: 6,
      marginTop: 4,
    },
    typeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 10,
    },
    typeChip: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 10,
      borderWidth: 1,
    },
    typeChipText: {
      fontFamily: fontFamilies.semibold,
      fontSize: 12,
    },
    modalActions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 14,
    },
  });
