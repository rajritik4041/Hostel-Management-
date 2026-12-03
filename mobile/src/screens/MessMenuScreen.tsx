import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Modal
} from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../types';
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

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

type MessRouteProp = RouteProp<RootStackParamList, 'MessMenu'>;

export const MessMenuScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const route = useRoute<MessRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const hostelId = route.params?.hostelId || user?.hostel_id || 'hostel-bh1';

  const canEdit =
    user?.role === 'super_admin' ||
    user?.role === 'warden' ||
    (user?.role === 'assistant_warden' && (user?.permissions?.includes('manage_mess') || user?.permissions?.includes('*')));

  const [menu, setMenu] = useState<any>(null);
  const [selectedDay, setSelectedDay] = useState('Monday');
  const [, setLoading] = useState(true);

  // Edit Modal State
  const [editVisible, setEditVisible] = useState(false);
  const [bfItems, setBfItems] = useState('');
  const [bfTimings, setBfTimings] = useState('07:30 - 09:30');
  const [lunchItems, setLunchItems] = useState('');
  const [lunchTimings, setLunchTimings] = useState('12:30 - 14:30');
  const [dinnerItems, setDinnerItems] = useState('');
  const [dinnerTimings, setDinnerTimings] = useState('19:30 - 21:30');
  const [specialItem, setSpecialItem] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchMenu();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostelId]);

  const fetchMenu = async () => {
    setLoading(true);
    try {
      const res = await mainApi.get(`/mess/${hostelId}`);
      setMenu(res.data);
    } catch (e: any) {
      console.warn('Error fetching mess menu:', e);
    } finally {
      setLoading(false);
    }
  };

  const currentDayMenu = menu?.menu?.find((d: any) => d.day === selectedDay);

  const openEditModal = () => {
    setBfItems((currentDayMenu?.breakfast?.items || []).join(', '));
    setBfTimings(currentDayMenu?.breakfast?.timings || '07:30 - 09:30');
    setLunchItems((currentDayMenu?.lunch?.items || []).join(', '));
    setLunchTimings(currentDayMenu?.lunch?.timings || '12:30 - 14:30');
    setDinnerItems((currentDayMenu?.dinner?.items || []).join(', '));
    setDinnerTimings(currentDayMenu?.dinner?.timings || '19:30 - 21:30');
    setSpecialItem(currentDayMenu?.special_item || '');
    setEditVisible(true);
  };

  const parseItems = (raw: string) =>
    raw.split(',').map((s) => s.trim()).filter(Boolean);

  const handleSaveMenu = async () => {
    if (!menu?.menu) return;
    setSaving(true);
    try {
      const updatedDays = DAYS.map((d) => {
        const existing = menu.menu.find((m: any) => m.day === d) || {
          day: d,
          breakfast: { items: [], timings: '07:30 - 09:30' },
          lunch: { items: [], timings: '12:30 - 14:30' },
          evening_snacks: null,
          dinner: { items: [], timings: '19:30 - 21:30' },
        };
        if (d !== selectedDay) return existing;
        return {
          day: d,
          breakfast: { items: parseItems(bfItems), timings: bfTimings.trim() || '07:30 - 09:30' },
          lunch: { items: parseItems(lunchItems), timings: lunchTimings.trim() || '12:30 - 14:30' },
          evening_snacks: null,
          dinner: { items: parseItems(dinnerItems), timings: dinnerTimings.trim() || '19:30 - 21:30' },
          special_item: specialItem.trim() || null,
        };
      });

      const res = await mainApi.post('/mess', {
        hostel_id: hostelId,
        week_start_date: menu.week_start_date || new Date().toISOString().slice(0, 10),
        menu: updatedDays,
      });
      setMenu(res.data);
      setEditVisible(false);
      Alert.alert('Menu Saved', `${selectedDay}'s mess menu updated and visible to all students.`);
    } catch (e: any) {
      Alert.alert('Save Failed', e.response?.data?.detail || 'Could not update mess menu.');
    } finally {
      setSaving(false);
    }
  };

  const handleRating = async (meal: string, stars: number) => {
    try {
      await mainApi.post(`/mess/${hostelId}/feedback`, {
        meal_type: meal,
        rating: stars,
        comments: `${stars}-star feedback for ${selectedDay} ${meal}`,
      });
      Alert.alert('Feedback Recorded', `Thank you for rating today's ${meal}!`);
    } catch {
      Alert.alert('Feedback Submitted');
    }
  };

  const renderMealCard = (
    title: string,
    mealData: any,
    defaultTiming: string,
    badgeLabel: string,
    badgeVariant: 'warning' | 'primary' | 'info' | 'success',
    mealName: string
  ) => (
    <Card style={styles.mealCard}>
      <View style={styles.mealHeader}>
        <View>
          <Text style={styles.mealTitle}>{title}</Text>
          <Text style={styles.timing}>{mealData?.timings || defaultTiming}</Text>
        </View>
        <Badge label={badgeLabel} variant={badgeVariant} />
      </View>
      <View style={styles.itemsList}>
        {(mealData?.items || []).length > 0 ? (
          mealData.items.map((item: string, idx: number) => (
            <Text key={idx} style={styles.itemText}>&bull; {item}</Text>
          ))
        ) : (
          <Text style={styles.emptyMealText}>No items configured</Text>
        )}
      </View>
      <View style={styles.ratingRow}>
        <Text style={styles.rateLabel}>Rate Meal:</Text>
        {[1, 2, 3, 4, 5].map((s) => (
          <TouchableOpacity key={s} onPress={() => handleRating(mealName, s)}>
            <Text style={styles.star}>⭐</Text>
          </TouchableOpacity>
        ))}
      </View>
    </Card>
  );

  return (
    <View style={styles.container}>
      <Header
        title="Mess Menu & Dining"
        subtitle={`Hostel: ${hostelId}`}
        onBack={() => navigation.goBack()}
        rightAction={canEdit ? { label: '✏️ Edit Day', onPress: openEditModal } : undefined}
      />

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) + 32 }]}>
        {/* Day selector tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.daysScroll}>
          {DAYS.map((d) => (
            <TouchableOpacity
              key={d}
              style={[styles.dayTab, selectedDay === d && styles.dayTabActive]}
              onPress={() => setSelectedDay(d)}
            >
              <Text style={[styles.dayText, selectedDay === d && styles.dayTextActive]}>{d}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {currentDayMenu?.special_item ? (
          <Card style={styles.specialCard}>
            <Text style={styles.specialBadge}>✨ SPECIAL DISH TODAY</Text>
            <Text style={styles.specialText}>{currentDayMenu.special_item}</Text>
          </Card>
        ) : null}

        {(() => {
          const mealCards = [
            { key: 'breakfast', title: '🍳 Breakfast', data: currentDayMenu?.breakfast, timing: '07:30 - 09:30', badge: 'Morning', variant: 'warning' as const, name: 'Breakfast' },
            { key: 'lunch', title: '🍛 Lunch', data: currentDayMenu?.lunch, timing: '12:30 - 14:30', badge: 'Afternoon', variant: 'primary' as const, name: 'Lunch' },
            { key: 'dinner', title: '🍲 Dinner', data: currentDayMenu?.dinner, timing: '19:30 - 21:30', badge: 'Night', variant: 'info' as const, name: 'Dinner' },
          ].filter((m) => (m.data?.items || []).length > 0);

          if (mealCards.length === 0) {
            return (
              <Card style={styles.mealCard}>
                <Text style={styles.emptyMealText}>No meals configured for {selectedDay}.</Text>
              </Card>
            );
          }

          return mealCards.map((m) => (
            <React.Fragment key={m.key}>
              {renderMealCard(m.title, m.data, m.timing, m.badge, m.variant, m.name)}
            </React.Fragment>
          ));
        })()}
      </ScrollView>

      {/* Edit Day Mess Menu Modal */}
      <Modal visible={editVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit {selectedDay} Mess Menu</Text>
              <TouchableOpacity onPress={() => setEditVisible(false)}>
                <Text style={styles.closeBtn}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
              <Input label="🍳 Breakfast Items (comma separated)" value={bfItems} onChangeText={setBfItems} placeholder="Poha, Tea, Banana" />
              <Input label="Breakfast Timings" value={bfTimings} onChangeText={setBfTimings} placeholder="07:30 - 09:30" />

              <Input label="🍛 Lunch Items (comma separated)" value={lunchItems} onChangeText={setLunchItems} placeholder="Rice, Dal, Roti, Sabzi" />
              <Input label="Lunch Timings" value={lunchTimings} onChangeText={setLunchTimings} placeholder="12:30 - 14:30" />

              <Input label="🍲 Dinner Items (comma separated)" value={dinnerItems} onChangeText={setDinnerItems} placeholder="Rice, Roti, Paneer, Salad" />
              <Input label="Dinner Timings" value={dinnerTimings} onChangeText={setDinnerTimings} placeholder="19:30 - 21:30" />

              <Input label="✨ Special Dish (optional)" value={specialItem} onChangeText={setSpecialItem} placeholder="e.g. Sunday Special Biryani" />

              <Button title={`Save ${selectedDay} Menu`} onPress={handleSaveMenu} loading={saving} style={{ marginTop: 10 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: 32 },
  daysScroll: { paddingHorizontal: 12, paddingVertical: 12 },
  dayTab: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginRight: 8 },
  dayTabActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  dayText: { fontSize: 13, fontFamily: fontFamilies.semibold, color: colors.textSecondary },
  dayTextActive: { color: colors.onAccent },
  specialCard: { backgroundColor: colors.warningSoft, borderColor: colors.warning, borderWidth: 1 },
  specialBadge: { fontSize: 11, fontFamily: fontFamilies.bold, color: colors.warning, letterSpacing: 0.6 },
  specialText: { fontSize: 15, fontFamily: fontFamilies.bold, color: colors.textPrimary, marginTop: 4 },
  mealCard: { padding: 16 },
  mealHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  mealTitle: { fontSize: 16, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  timing: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textMuted, marginTop: 2 },
  itemsList: { backgroundColor: colors.surfaceSubtle, padding: 12, borderRadius: 10, marginBottom: 12 },
  itemText: { fontSize: 14, color: colors.textPrimary, marginVertical: 2, fontFamily: fontFamilies.medium },
  emptyMealText: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.textMuted, fontStyle: 'italic' },
  ratingRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  rateLabel: { fontSize: 12, color: colors.textMuted, fontFamily: fontFamilies.semibold, marginRight: 8 },
  star: { fontFamily: fontFamilies.regular, fontSize: 18, marginHorizontal: 4 },
  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalContent: { backgroundColor: colors.modalBackground, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '90%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 18, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  closeBtn: { fontFamily: fontFamilies.regular, fontSize: 20, color: colors.textMuted, padding: 4 },
});
