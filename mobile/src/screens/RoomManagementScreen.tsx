import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Modal,
  ScrollView, Alert, RefreshControl
} from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, Room, InventoryItem } from '../types';
import { mainApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

type RoomListRouteProp = RouteProp<RootStackParamList, 'RoomList'>;

export const RoomManagementScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const route = useRoute<RoomListRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const initialHostelId = route.params?.hostelId;

  const [rooms, setRooms] = useState<Room[]>([]);
  const [hostels, setHostels] = useState<any[]>([]);
  const [filterHostel, setFilterHostel] = useState<string>(initialHostelId || '');
  const [loading, setLoading] = useState(false);

  // Room Detail & Occupants Modal
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [occupantsInfo, setOccupantsInfo] = useState<any>(null);
  const [modalVisible, setModalVisible] = useState(false);

  // Add / Edit Room Modal
  const [roomFormVisible, setRoomFormVisible] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [formHostelId, setFormHostelId] = useState(initialHostelId || user?.hostel_id || 'hostel-bh1');
  const [formRoomNum, setFormRoomNum] = useState('');
  const [formFloor, setFormFloor] = useState('1');
  const [formCapacity, setFormCapacity] = useState('2');
  const [savingRoom, setSavingRoom] = useState(false);

  // Inventory Add/Edit Modal
  const [updatingItem, setUpdatingItem] = useState<InventoryItem | null>(null);
  const [conditionModal, setConditionModal] = useState(false);
  const [itemNameInput, setItemNameInput] = useState('');
  const [itemQtyInput, setItemQtyInput] = useState('2');
  const [selectedCondition, setSelectedCondition] = useState<string>('Good');
  const [remarks, setRemarks] = useState('');

  const canManageRooms = user?.role === 'super_admin' || user?.role === 'warden';

  const fetchRooms = async () => {
    setLoading(true);
    try {
      const url = filterHostel ? `/rooms?hostel_id=${filterHostel}` : '/rooms';
      const [roomRes, hosRes] = await Promise.all([mainApi.get(url), mainApi.get('/hostels')]);
      setRooms(roomRes.data || []);
      setHostels(hosRes.data || []);
    } catch (e: any) {
      console.warn('Error fetching rooms:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRooms();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterHostel]);

  const openRoomModal = async (room: Room) => {
    setSelectedRoom(room);
    setModalVisible(true);
    try {
      const occRes = await mainApi.get(`/rooms/${room.id}/occupants`);
      setOccupantsInfo(occRes.data);
    } catch {
      setOccupantsInfo(null);
    }
  };

  const openCreateRoom = () => {
    setEditingRoom(null);
    setFormHostelId(filterHostel || user?.hostel_id || 'hostel-bh1');
    setFormRoomNum('');
    setFormFloor('1');
    setFormCapacity('2');
    setRoomFormVisible(true);
  };

  const openEditRoom = (room: Room) => {
    setEditingRoom(room);
    setFormHostelId(room.hostel_id);
    setFormRoomNum(room.room_number);
    setFormFloor(String(room.floor));
    setFormCapacity(String(room.capacity));
    setRoomFormVisible(true);
  };

  const handleSaveRoom = async () => {
    if (!formRoomNum.trim()) {
      Alert.alert('Required', 'Room number is required.');
      return;
    }
    setSavingRoom(true);
    try {
      if (editingRoom) {
        await mainApi.put(`/rooms/${editingRoom.id}`, {
          room_number: formRoomNum.trim(),
          floor: parseInt(formFloor, 10) || 1,
          capacity: parseInt(formCapacity, 10) || 2,
        });
        Alert.alert('Room Updated', `Room ${formRoomNum} updated.`);
      } else {
        await mainApi.post('/rooms', {
          hostel_id: formHostelId,
          room_number: formRoomNum.trim(),
          floor: parseInt(formFloor, 10) || 1,
          capacity: parseInt(formCapacity, 10) || 2,
        });
        Alert.alert('Room Created', `Room ${formRoomNum} added to ${formHostelId} with default furniture inventory.`);
      }
      setRoomFormVisible(false);
      setModalVisible(false);
      await fetchRooms();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to save room.');
    } finally {
      setSavingRoom(false);
    }
  };

  const handleDeleteRoom = (room: Room) => {
    Alert.alert(
      'Delete Room',
      `Delete Room ${room.room_number} (${room.hostel_id})? Occupied rooms cannot be deleted until students are transferred.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await mainApi.delete(`/rooms/${room.id}`);
              Alert.alert('Deleted', `Room ${room.room_number} deleted.`);
              setModalVisible(false);
              await fetchRooms();
            } catch (e: any) {
              Alert.alert('Cannot Delete Room', e.response?.data?.detail || 'Error deleting room.');
            }
          },
        },
      ]
    );
  };

  const handleRemoveStudent = async (studentId: string, name: string) => {
    if (!selectedRoom) return;
    Alert.alert('Remove Occupant', `Remove ${name} from Room ${selectedRoom.room_number}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await mainApi.post(`/rooms/${selectedRoom.id}/remove-student?student_id=${studentId}`);
            Alert.alert('Removed', `${name} removed from room.`);
            await openRoomModal(selectedRoom);
            await fetchRooms();
          } catch (e: any) {
            Alert.alert('Error', e.response?.data?.detail || 'Failed to remove student');
          }
        },
      },
    ]);
  };

  const handleSaveInventoryItem = async () => {
    if (!selectedRoom) return;
    try {
      if (updatingItem) {
        await mainApi.put(`/rooms/${selectedRoom.id}/inventory/${updatingItem.id}`, {
          item_name: itemNameInput.trim() || updatingItem.item_name,
          quantity: parseInt(itemQtyInput, 10) || 1,
          condition: selectedCondition,
          remarks: remarks || updatingItem.remarks,
        });
        Alert.alert('Updated', `${updatingItem.item_name} updated.`);
      } else {
        if (!itemNameInput.trim()) {
          Alert.alert('Required', 'Please enter item name (e.g. Ceiling Fan).');
          return;
        }
        await mainApi.post(`/rooms/${selectedRoom.id}/inventory`, {
          item_name: itemNameInput.trim(),
          quantity: parseInt(itemQtyInput, 10) || 1,
          condition: selectedCondition,
          remarks: remarks.trim(),
        });
        Alert.alert('Added', `${itemNameInput} added to Room ${selectedRoom.room_number}.`);
      }
      setConditionModal(false);
      const roomRes = await mainApi.get(`/rooms/${selectedRoom.id}`);
      setSelectedRoom(roomRes.data);
      await fetchRooms();
    } catch (e: any) {
      Alert.alert('Failed', e.response?.data?.detail || 'Error saving inventory item');
    }
  };

  const handleDeleteInventoryItem = async (inv: InventoryItem) => {
    if (!selectedRoom) return;
    try {
      await mainApi.delete(`/rooms/${selectedRoom.id}/inventory/${inv.id}`);
      Alert.alert('Deleted', `${inv.item_name} removed from Room ${selectedRoom.room_number}.`);
      const roomRes = await mainApi.get(`/rooms/${selectedRoom.id}`);
      setSelectedRoom(roomRes.data);
      await fetchRooms();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Could not delete item');
    }
  };

  const renderRoom = ({ item }: { item: Room }) => {
    const isFull = item.status === 'full' || item.occupied_beds >= item.capacity;
    return (
      <Card style={styles.roomCard}>
        <TouchableOpacity onPress={() => openRoomModal(item)}>
          <View style={styles.roomHeader}>
            <View>
              <Text style={styles.roomNumber}>Room {item.room_number}</Text>
              <Text style={styles.floorText}>Floor {item.floor} &bull; {item.hostel_id}</Text>
            </View>
            <Badge
              label={isFull ? 'Full' : `${item.available_beds}/${item.capacity} Free`}
              variant={isFull ? 'danger' : 'success'}
            />
          </View>

          <View style={styles.occupancyBar}>
            <Text style={styles.occTxt}>Occupied Beds: {item.occupied_beds} / {item.capacity}</Text>
          </View>

          <View style={styles.inventorySummary}>
            <Text style={styles.inventoryTitle}>Furniture Inventory ({item.inventory.length} items):</Text>
            <View style={styles.itemBadges}>
              {item.inventory.slice(0, 3).map((inv, idx) => (
                <View key={idx} style={styles.itemTag}>
                  <Text style={styles.itemTagText}>
                    {inv.item_name}: {inv.quantity} ({inv.condition})
                  </Text>
                </View>
              ))}
              {item.inventory.length > 3 ? (
                <Text style={styles.moreText}>+{item.inventory.length - 3} more</Text>
              ) : null}
            </View>
          </View>

          <View style={styles.tapToInspect}>
            <Text style={styles.inspectText}>Tap to view occupants, edit room & manage inventory ›</Text>
          </View>
        </TouchableOpacity>
      </Card>
    );
  };

  return (
    <View style={styles.container}>
      <Header
        title="Rooms & Inventory"
        subtitle={filterHostel ? `Hostel: ${filterHostel}` : 'All Hostels'}
        onBack={() => navigation.goBack()}
        rightAction={canManageRooms ? { label: '+ Add Room', onPress: openCreateRoom } : undefined}
      />

      {/* Hostel Filter Bar */}
      {user?.role === 'super_admin' && (
        <View style={styles.filterBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
            <TouchableOpacity
              style={[styles.filterPill, !filterHostel && styles.filterPillActive]}
              onPress={() => setFilterHostel('')}
            >
              <Text style={[styles.filterTxt, !filterHostel && styles.filterTxtActive]}>All Hostels</Text>
            </TouchableOpacity>
            {hostels.map((h: any) => (
              <TouchableOpacity
                key={h.hostel_id}
                style={[styles.filterPill, filterHostel === h.hostel_id && styles.filterPillActive]}
                onPress={() => setFilterHostel(h.hostel_id)}
              >
                <Text style={[styles.filterTxt, filterHostel === h.hostel_id && styles.filterTxtActive]}>{h.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      <FlatList
        data={rooms}
        keyExtractor={(item) => item.id}
        renderItem={renderRoom}
        contentContainerStyle={[styles.list, { paddingBottom: 40 }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchRooms} colors={[colors.primary]} />}
        ListEmptyComponent={<Text style={styles.empty}>No rooms found. Tap "+ Add Room" to create one.</Text>}
      />

      {/* Room Detail, Occupants & Inventory Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Room {selectedRoom?.room_number}</Text>
                <Text style={styles.modalSubtitle}>
                  {occupantsInfo?.hostel_name || selectedRoom?.hostel_id} &bull; Floor {selectedRoom?.floor}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setModalVisible(false)} style={styles.closeBtn}>
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.invList}>
              {canManageRooms && selectedRoom && (
                <View style={styles.roomActionsRow}>
                  <Button title="Edit Room" variant="outline" onPress={() => openEditRoom(selectedRoom)} style={{ flex: 1 }} />
                  <Button title="Delete Room" variant="danger" onPress={() => handleDeleteRoom(selectedRoom)} style={{ flex: 1 }} />
                </View>
              )}

              {/* Room Occupants Section */}
              <View style={styles.sectionBox}>
                <Text style={styles.sectionHeading}>
                  Room Occupants ({occupantsInfo?.occupied_beds ?? selectedRoom?.occupied_beds} / {selectedRoom?.capacity} Beds)
                </Text>
                {(occupantsInfo?.occupants || []).length === 0 ? (
                  <Text style={styles.emptySmall}>No students currently assigned to this room.</Text>
                ) : (
                  occupantsInfo.occupants.map((occ: any) => (
                    <View key={occ.id} style={styles.occupantRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.occName}>{occ.full_name} ({occ.bed_number})</Text>
                        <Text style={styles.occMeta}>
                          {occ.student_id || occ.registration_number}
                          {occ.phone_number ? ` • ${occ.phone_number}` : ''}
                        </Text>
                      </View>
                      {canManageRooms && (
                        <TouchableOpacity
                          style={styles.removeOccBtn}
                          onPress={() => handleRemoveStudent(occ.id, occ.full_name)}
                        >
                          <Text style={styles.removeOccTxt}>Remove</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ))
                )}
              </View>

              {/* Inventory Section */}
              <View style={styles.invSectionHeader}>
                <Text style={styles.sectionHeading}>Furniture & Equipment Inventory</Text>
                <TouchableOpacity
                  style={styles.addItemBtn}
                  onPress={() => {
                    setUpdatingItem(null);
                    setItemNameInput('');
                    setItemQtyInput('1');
                    setSelectedCondition('Good');
                    setRemarks('');
                    setConditionModal(true);
                  }}
                >
                  <Text style={styles.addItemTxt}>+ Add Item</Text>
                </TouchableOpacity>
              </View>

              {selectedRoom?.inventory.map((inv) => (
                <View key={inv.id} style={styles.invItemRow}>
                  <View style={styles.invDetails}>
                    <Text style={styles.invName}>{inv.item_name} (Qty: {inv.quantity})</Text>
                    {inv.remarks ? <Text style={styles.invRemarks}>Note: {inv.remarks}</Text> : null}
                    <Text style={styles.invDate}>Inspected: {inv.last_inspection_date?.substring(0, 10)}</Text>
                  </View>
                  <View style={styles.invAction}>
                    <Badge
                      label={inv.condition}
                      variant={
                        inv.condition === 'Good' ? 'success' :
                        inv.condition === 'Damaged' ? 'danger' :
                        inv.condition === 'Missing' ? 'warning' : 'neutral'
                      }
                    />
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                      <TouchableOpacity
                        onPress={() => {
                          setUpdatingItem(inv);
                          setItemNameInput(inv.item_name);
                          setItemQtyInput(String(inv.quantity));
                          setSelectedCondition(inv.condition);
                          setRemarks(inv.remarks || '');
                          setConditionModal(true);
                        }}
                        style={styles.editBtn}
                      >
                        <Text style={styles.editText}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleDeleteInventoryItem(inv)}
                        style={[styles.editBtn, { backgroundColor: colors.errorSoft }]}
                      >
                        <Text style={[styles.editText, { color: colors.error }]}>Del</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Add / Edit Room Modal */}
      <Modal visible={roomFormVisible} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.conditionBox}>
            <Text style={styles.conditionTitle}>{editingRoom ? `Edit Room ${editingRoom.room_number}` : 'Add New Room'}</Text>
            {!editingRoom && user?.role === 'super_admin' && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 8 }}>
                {hostels.map((h: any) => (
                  <TouchableOpacity
                    key={h.hostel_id}
                    style={[styles.condChip, formHostelId === h.hostel_id && styles.condChipActive]}
                    onPress={() => setFormHostelId(h.hostel_id)}
                  >
                    <Text style={[styles.condText, formHostelId === h.hostel_id && styles.condTextActive]}>{h.hostel_id}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <Input label="Room Number" value={formRoomNum} onChangeText={setFormRoomNum} placeholder="e.g. 101" />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Input label="Floor" value={formFloor} onChangeText={setFormFloor} keyboardType="number-pad" /></View>
              <View style={{ flex: 1 }}><Input label="Total Capacity (Beds)" value={formCapacity} onChangeText={setFormCapacity} keyboardType="number-pad" /></View>
            </View>
            <View style={styles.modalBtnRow}>
              <Button title="Cancel" variant="ghost" onPress={() => setRoomFormVisible(false)} style={{ flex: 1 }} />
              <Button title={editingRoom ? 'Save Room' : 'Create Room'} onPress={handleSaveRoom} loading={savingRoom} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Add / Edit Inventory Item Dialog */}
      <Modal visible={conditionModal} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.conditionBox}>
            <Text style={styles.conditionTitle}>{updatingItem ? `Update: ${updatingItem.item_name}` : 'Add Inventory Item'}</Text>
            <Input label="Item Name" value={itemNameInput} onChangeText={setItemNameInput} placeholder="e.g. Study Lamp" />
            <Input label="Quantity" value={itemQtyInput} onChangeText={setItemQtyInput} keyboardType="number-pad" />
            <View style={styles.conditionsRow}>
              {['Good', 'Damaged', 'Missing', 'Under Maintenance'].map((c) => (
                <TouchableOpacity
                  key={c}
                  style={[styles.condChip, selectedCondition === c && styles.condChipActive]}
                  onPress={() => setSelectedCondition(c)}
                >
                  <Text style={[styles.condText, selectedCondition === c && styles.condTextActive]}>{c}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Input label="Remarks" placeholder="Inspection notes..." value={remarks} onChangeText={setRemarks} />
            <View style={styles.modalBtnRow}>
              <Button title="Cancel" variant="ghost" onPress={() => setConditionModal(false)} style={{ flex: 1 }} />
              <Button title="Save Item" onPress={handleSaveInventoryItem} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  filterBar: { paddingVertical: 10, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterPill: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 18, backgroundColor: colors.surfaceSubtle },
  filterPillActive: { backgroundColor: colors.accent },
  filterTxt: { fontSize: 12, fontFamily: fontFamilies.semibold, color: colors.textSecondary },
  filterTxtActive: { color: colors.onAccent },
  list: { paddingVertical: 10 },
  empty: { textAlign: 'center', marginTop: 40, color: colors.textMuted },
  emptySmall: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textMuted, marginBottom: 8 },
  roomCard: { padding: 16 },
  roomHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  roomNumber: { fontSize: 18, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  floorText: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textMuted, marginTop: 1 },
  occupancyBar: { marginBottom: 8 },
  occTxt: { fontSize: 12, fontFamily: fontFamilies.semibold, color: colors.accent },
  inventorySummary: { marginTop: 4 },
  inventoryTitle: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.textSecondary, marginBottom: 6 },
  itemBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  itemTag: { backgroundColor: colors.surfaceSubtle, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: colors.border },
  itemTagText: { fontSize: 11, color: colors.textPrimary, fontFamily: fontFamilies.medium },
  moreText: { fontSize: 11, color: colors.accent, fontFamily: fontFamilies.bold, alignSelf: 'center', marginLeft: 4 },
  tapToInspect: { marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border },
  inspectText: { fontSize: 11, color: colors.accent, fontFamily: fontFamilies.semibold },
  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalContent: { backgroundColor: colors.modalBackground, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '88%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 20, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  modalSubtitle: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textMuted },
  closeBtn: { padding: 6 },
  closeText: { fontFamily: fontFamilies.regular, fontSize: 20, color: colors.textMuted },
  invList: { marginBottom: 16 },
  roomActionsRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  sectionBox: { backgroundColor: colors.surfaceSubtle, padding: 12, borderRadius: 12, marginBottom: 14 },
  sectionHeading: { fontSize: 14, fontFamily: fontFamilies.bold, color: colors.textPrimary, marginBottom: 8 },
  occupantRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  occName: { fontSize: 13, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  occMeta: { fontFamily: fontFamilies.regular, fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  removeOccBtn: { backgroundColor: colors.errorSoft, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  removeOccTxt: { fontSize: 11, fontFamily: fontFamilies.bold, color: colors.error },
  invSectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  addItemBtn: { backgroundColor: colors.accentSoft, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  addItemTxt: { fontSize: 12, fontFamily: fontFamilies.bold, color: colors.accent },
  invItemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  invDetails: { flex: 1 },
  invName: { fontSize: 14, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  invRemarks: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  invDate: { fontFamily: fontFamilies.regular, fontSize: 10, color: colors.textMuted, marginTop: 2 },
  invAction: { alignItems: 'flex-end' },
  editBtn: { backgroundColor: colors.primarySoft, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  editText: { fontSize: 11, fontFamily: fontFamilies.bold, color: colors.primary },
  conditionBox: { backgroundColor: colors.surface, margin: 20, borderRadius: 20, padding: 20, elevation: 6 },
  conditionTitle: { fontSize: 18, fontFamily: fontFamilies.bold, color: colors.textPrimary, marginBottom: 10 },
  conditionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  condChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.borderDark, backgroundColor: colors.surfaceSubtle },
  condChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  condText: { fontSize: 12, fontFamily: fontFamilies.semibold, color: colors.textPrimary },
  condTextActive: { color: colors.textInverse },
  modalBtnRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
});
