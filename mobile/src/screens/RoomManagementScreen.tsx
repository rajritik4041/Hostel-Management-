import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Modal, ScrollView, Alert, RefreshControl } from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, Room, InventoryItem } from '../types';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { colors } from '../theme/colors';

type RoomListRouteProp = RouteProp<RootStackParamList, 'RoomList'>;

export const RoomManagementScreen: React.FC = () => {
  const route = useRoute<RoomListRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const hostelId = route.params?.hostelId;

  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [updatingItem, setUpdatingItem] = useState<InventoryItem | null>(null);
  const [conditionModal, setConditionModal] = useState(false);
  const [selectedCondition, setSelectedCondition] = useState<string>('Good');
  const [remarks, setRemarks] = useState('');

  const fetchRooms = async () => {
    setLoading(true);
    try {
      const url = hostelId ? `/rooms?hostel_id=${hostelId}` : '/rooms';
      const res = await mainApi.get(url);
      setRooms(res.data);
    } catch (e) {
      console.warn('Error fetching rooms:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRooms();
  }, [hostelId]);

  const handleUpdateItemCondition = async () => {
    if (!selectedRoom || !updatingItem) return;

    try {
      await mainApi.put(`/rooms/${selectedRoom.id}/inventory/${updatingItem.id}`, {
        condition: selectedCondition,
        remarks: remarks || updatingItem.remarks,
      });

      Alert.alert('Updated', `Room ${selectedRoom.room_number}: ${updatingItem.item_name} condition marked as ${selectedCondition}`);
      setConditionModal(false);

      // Refresh specific room inventory
      const roomRes = await mainApi.get(`/rooms/${selectedRoom.id}`);
      setSelectedRoom(roomRes.data);
      await fetchRooms();
    } catch (e: any) {
      Alert.alert('Update Failed', e.response?.data?.detail || 'Error updating item condition');
    }
  };

  const renderRoom = ({ item }: { item: Room }) => {
    const isFull = item.status === 'full' || item.occupied_beds >= item.capacity;
    return (
      <Card style={styles.roomCard}>
        <TouchableOpacity
          onPress={() => {
            setSelectedRoom(item);
            setModalVisible(true);
          }}
        >
          <View style={styles.roomHeader}>
            <View>
              <Text style={styles.roomNumber}>Room {item.room_number}</Text>
              <Text style={styles.floorText}>Floor {item.floor} &bull; {item.hostel_id}</Text>
            </View>
            <Badge
              label={isFull ? 'Full' : `${item.available_beds} Beds Left`}
              variant={isFull ? 'danger' : 'success'}
            />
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
            <Text style={styles.inspectText}>Tap to inspect & edit individual furniture condition ›</Text>
          </View>
        </TouchableOpacity>
      </Card>
    );
  };

  return (
    <View style={styles.container}>
      <Header
        title="Rooms & Inventory"
        subtitle={hostelId ? `Hostel: ${hostelId}` : 'All Hostels'}
        onBack={() => navigation.goBack()}
      />

      <FlatList
        data={rooms}
        keyExtractor={(item) => item.id}
        renderItem={renderRoom}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchRooms} colors={[colors.primary]} />}
      />

      {/* Room Inventory Detail Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Room {selectedRoom?.room_number} Inventory</Text>
                <Text style={styles.modalSubtitle}>{selectedRoom?.hostel_id}</Text>
              </View>
              <TouchableOpacity onPress={() => setModalVisible(false)} style={styles.closeBtn}>
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.invList}>
              <Text style={styles.noticeText}>
                ⚠️ Changes made here are saved exclusively for Room {selectedRoom?.room_number} and will never alter other rooms.
              </Text>

              {selectedRoom?.inventory.map((inv) => (
                <View key={inv.id} style={styles.invItemRow}>
                  <View style={styles.invDetails}>
                    <Text style={styles.invName}>{inv.item_name} (Qty: {inv.quantity})</Text>
                    {inv.remarks ? <Text style={styles.invRemarks}>Note: {inv.remarks}</Text> : null}
                    <Text style={styles.invDate}>Last inspected: {inv.last_inspection_date?.substring(0, 10)}</Text>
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
                    <TouchableOpacity
                      onPress={() => {
                        setUpdatingItem(inv);
                        setSelectedCondition(inv.condition);
                        setRemarks(inv.remarks || '');
                        setConditionModal(true);
                      }}
                      style={styles.editBtn}
                    >
                      <Text style={styles.editText}>Edit</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Condition Editor Dialog */}
      <Modal visible={conditionModal} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.conditionBox}>
            <Text style={styles.conditionTitle}>Update: {updatingItem?.item_name}</Text>
            <Text style={styles.conditionSubtitle}>Select condition for Room {selectedRoom?.room_number}</Text>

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

            <Input
              label="Inspection Remarks"
              placeholder="e.g. Scratched leg, replaced screw..."
              value={remarks}
              onChangeText={setRemarks}
            />

            <View style={styles.modalBtnRow}>
              <Button title="Cancel" variant="ghost" onPress={() => setConditionModal(false)} style={{ flex: 1 }} />
              <Button title="Save Condition" onPress={handleUpdateItemCondition} style={{ flex: 1 }} />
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
  roomCard: {
    padding: 16,
  },
  roomHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  roomNumber: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  floorText: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 1,
  },
  inventorySummary: {
    backgroundColor: colors.surfaceSubtle,
    padding: 10,
    borderRadius: 8,
    marginVertical: 6,
  },
  inventoryTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  itemBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  itemTag: {
    backgroundColor: colors.surface,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 6,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  itemTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  moreText: {
    fontSize: 11,
    color: colors.primary,
    fontWeight: '600',
    marginLeft: 4,
  },
  tapToInspect: {
    marginTop: 6,
    alignItems: 'flex-end',
  },
  inspectText: {
    fontSize: 11,
    color: colors.primary,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '80%',
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  modalSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
  },
  closeBtn: {
    padding: 6,
  },
  closeText: {
    fontSize: 18,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  noticeText: {
    fontSize: 12,
    color: colors.warning,
    backgroundColor: colors.warningSoft,
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
    lineHeight: 16,
  },
  invList: {
    marginBottom: 16,
  },
  invItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  invDetails: {
    flex: 1,
    paddingRight: 10,
  },
  invName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  invRemarks: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  invDate: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  invAction: {
    alignItems: 'flex-end',
  },
  editBtn: {
    marginTop: 4,
    paddingVertical: 3,
    paddingHorizontal: 8,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: 4,
  },
  editText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  conditionBox: {
    backgroundColor: colors.surface,
    margin: 20,
    borderRadius: 16,
    padding: 20,
    elevation: 5,
  },
  conditionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  conditionSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 14,
  },
  conditionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 12,
  },
  condChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
    marginBottom: 6,
    backgroundColor: colors.surfaceSubtle,
  },
  condChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  condText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  condTextActive: {
    color: colors.textInverse,
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
});
