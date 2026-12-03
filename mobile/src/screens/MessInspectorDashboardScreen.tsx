import React, { useState, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Alert, ActivityIndicator
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { StatWidget } from '../components/StatWidget';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';
import { ACADEMIC_YEAR_FILTERS } from '../config/academics';

const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

type TabKey = 'overview' | 'menu' | 'participation' | 'leaves' | 'billing';
const STATUS_CYCLE = ['consumed', 'on_leave', 'not_consumed', 'exempted'] as const;

export const MessInspectorDashboardScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const hostelId = user?.hostel_id || 'hostel-bh1';

  const [tab, setTab] = useState<TabKey>('overview');
  const [dashboard, setDashboard] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Menu State (7-Day Weekly Schedule + Date Override)
  const [menuMode, setMenuMode] = useState<'weekly' | 'date'>('weekly');
  const [selectedDay, setSelectedDay] = useState<string>('Monday');
  const [weeklyDays, setWeeklyDays] = useState<any[]>([]);
  const [menuDate, setMenuDate] = useState(new Date().toISOString().slice(0, 10));
  const [bfItems, setBfItems] = useState('Poha, Tea, Bread');
  const [bfPrice, setBfPrice] = useState('20');
  const [lunchItems, setLunchItems] = useState('Rice, Dal, Roti, Sabzi');
  const [lunchPrice, setLunchPrice] = useState('50');
  const [dinnerItems, setDinnerItems] = useState('Roti, Rice, Paneer, Dal');
  const [dinnerPrice, setDinnerPrice] = useState('55');
  const [savingMenu, setSavingMenu] = useState(false);

  // Participation State
  const [partDate, setPartDate] = useState(new Date().toISOString().slice(0, 10));
  const [searchQ, setSearchQ] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('');
  const [studentsPart, setStudentsPart] = useState<any[]>([]);

  // Leaves State
  const [leaves, setLeaves] = useState<any[]>([]);
  const [leaveStudentId, setLeaveStudentId] = useState('');
  const [leaveStart, setLeaveStart] = useState(new Date().toISOString().slice(0, 10));
  const [leaveEnd, setLeaveEnd] = useState(new Date().toISOString().slice(0, 10));
  const [leaveMeals, setLeaveMeals] = useState<string[]>(['breakfast', 'lunch', 'dinner']);
  const [leaveReason, setLeaveReason] = useState('');

  // Billing State
  const [periods, setPeriods] = useState<any[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState('');
  const [periodName, setPeriodName] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [periodPolicy, setPeriodPolicy] = useState<'opt_in' | 'auto_consume'>('auto_consume');
  const [bills, setBills] = useState<any[]>([]);

  const applyDayToEditor = (daysList: any[], dayName: string) => {
    const found = daysList.find((d: any) => d.day === dayName);
    if (!found) return;
    const getM = (t: string) => found.meals?.find((m: any) => m.meal_type === t);
    const bf = getM('breakfast');
    const ln = getM('lunch');
    const dn = getM('dinner');
    setBfItems((bf?.items || []).join(', '));
    setBfPrice(String(bf?.price ?? 20));
    setLunchItems((ln?.items || []).join(', '));
    setLunchPrice(String(ln?.price ?? 50));
    setDinnerItems((dn?.items || []).join(', '));
    setDinnerPrice(String(dn?.price ?? 55));
  };

  const loadAll = async () => {
    try {
      const [dashRes, leavesRes, periodsRes, billsRes, weeklyRes] = await Promise.all([
        mainApi.get('/mess-billing/dashboard/inspector', { params: { hostel_id: hostelId } }),
        mainApi.get('/mess-billing/leaves', { params: { hostel_id: hostelId } }),
        mainApi.get('/mess-billing/periods', { params: { hostel_id: hostelId } }),
        mainApi.get('/mess-billing/bills', { params: { hostel_id: hostelId, academic_year: yearFilter || undefined } }),
        mainApi.get('/mess-billing/weekly-schedule', { params: { hostel_id: hostelId } }),
      ]);
      setDashboard(dashRes.data);
      setLeaves(leavesRes.data || []);
      setPeriods(periodsRes.data || []);
      setBills(billsRes.data || []);
      const daysArr = weeklyRes.data?.days || [];
      setWeeklyDays(daysArr);
      applyDayToEditor(daysArr, selectedDay);
      if (!selectedPeriodId && periodsRes.data?.length > 0) {
        setSelectedPeriodId(periodsRes.data[0].id);
      }
      await loadParticipation(partDate, searchQ, yearFilter);
    } catch (e: any) {
      console.warn('Mess inspector load error:', e?.response?.data || e.message);
    } finally {
      setLoading(false);
    }
  };

  const loadParticipation = async (dateVal: string, qVal: string, yrVal = yearFilter) => {
    try {
      const res = await mainApi.get('/mess-billing/participation', {
        params: {
          hostel_id: hostelId,
          meal_date: dateVal,
          q: qVal || undefined,
          academic_year: yrVal || undefined,
        },
      });
      setStudentsPart(res.data || []);
    } catch (e) {
      console.warn('Error loading participation', e);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hostelId])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  };

  const handleSaveMenu = async () => {
    setSavingMenu(true);
    try {
      const parse = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
      const updatedMeals = [
        { meal_type: 'breakfast', meal_name: 'Breakfast', items: parse(bfItems), price: Number(bfPrice) || 20, timings: '07:30 - 09:30' },
        { meal_type: 'lunch', meal_name: 'Lunch', items: parse(lunchItems), price: Number(lunchPrice) || 50, timings: '12:30 - 14:30' },
        { meal_type: 'dinner', meal_name: 'Dinner', items: parse(dinnerItems), price: Number(dinnerPrice) || 55, timings: '19:30 - 21:30' },
      ];
      if (menuMode === 'weekly') {
        const nextDays = WEEK_DAYS.map((d) => {
          if (d === selectedDay) {
            return { day: d, meals: updatedMeals };
          }
          const existing = weeklyDays.find((x: any) => x.day === d);
          return existing || { day: d, meals: updatedMeals };
        });
        await mainApi.put('/mess-billing/weekly-schedule', {
          hostel_id: hostelId,
          days: nextDays,
        });
        Alert.alert('Weekly Schedule Saved', `${selectedDay}'s diet and meal prices updated!`);
      } else {
        await mainApi.put('/mess-billing/menus', {
          hostel_id: hostelId,
          meal_date: menuDate,
          meals: updatedMeals,
        });
        Alert.alert('Menu Saved', `Menu and price snapshot saved for ${menuDate}.`);
      }
      await loadAll();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to save menu.');
    } finally {
      setSavingMenu(false);
    }
  };

  const cycleMealStatus = async (student: any, mealKey: 'breakfast_status' | 'lunch_status' | 'dinner_status') => {
    const cur = student[mealKey] || 'not_consumed';
    const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(cur) + 1) % STATUS_CYCLE.length];
    try {
      await mainApi.put('/mess-billing/participation', {
        hostel_id: hostelId,
        student_id: student.student_id,
        meal_date: partDate,
        breakfast_status: mealKey === 'breakfast_status' ? next : student.breakfast_status,
        lunch_status: mealKey === 'lunch_status' ? next : student.lunch_status,
        dinner_status: mealKey === 'dinner_status' ? next : student.dinner_status,
      });
      await loadParticipation(partDate, searchQ);
    } catch (e: any) {
      Alert.alert('Update Failed', e.response?.data?.detail || 'Could not update participation.');
    }
  };

  const handleBulkConsumed = async () => {
    const ids = studentsPart.map((s) => s.student_id);
    if (ids.length === 0) return;
    try {
      await mainApi.post('/mess-billing/participation/bulk', {
        hostel_id: hostelId,
        meal_date: partDate,
        student_ids: ids,
        breakfast_status: 'consumed',
        lunch_status: 'consumed',
        dinner_status: 'consumed',
      });
      Alert.alert('Bulk Updated', `Marked ${ids.length} students as consumed for ${partDate}.`);
      await loadParticipation(partDate, searchQ);
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Bulk update failed.');
    }
  };

  const toggleLeaveMeal = (m: string) => {
    setLeaveMeals((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  };

  const handleCreateLeave = async () => {
    const targetStu = leaveStudentId || studentsPart[0]?.student_id;
    if (!targetStu || leaveMeals.length === 0 || !leaveReason.trim()) {
      Alert.alert('Validation', 'Select student, at least one meal, and enter a reason.');
      return;
    }
    try {
      const res = await mainApi.post('/mess-billing/leaves', {
        hostel_id: hostelId,
        student_id: targetStu,
        start_date: leaveStart,
        end_date: leaveEnd,
        affected_meals: leaveMeals,
        reason: leaveReason.trim(),
        auto_approve: true,
      });
      Alert.alert('Leave Recorded', `Deduction calculated: ₹${res.data.deduction_amount}`);
      setLeaveReason('');
      await loadAll();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Could not save mess leave.');
    }
  };

  const handleCreatePeriod = async () => {
    if (!periodName.trim() || !periodStart.trim() || !periodEnd.trim()) {
      Alert.alert('Validation', 'Enter period name, start date, and end date (YYYY-MM-DD).');
      return;
    }
    try {
      const res = await mainApi.post('/mess-billing/periods', {
        hostel_id: hostelId,
        name: periodName.trim(),
        start_date: periodStart.trim(),
        end_date: periodEnd.trim(),
        default_participation_policy: periodPolicy,
      });
      setSelectedPeriodId(res.data.id);
      setPeriodName('');
      Alert.alert('Period Created', `Billing period "${res.data.name}" created.`);
      await loadAll();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Could not create period.');
    }
  };

  const handleGenerateBills = async () => {
    if (!selectedPeriodId) {
      Alert.alert('Select Period', 'Create or select a billing period first.');
      return;
    }
    try {
      const res = await mainApi.post('/mess-billing/bills/generate', {
        hostel_id: hostelId,
        period_id: selectedPeriodId,
      });
      Alert.alert('Bills Generated', `Generated ${res.data.generated_count} student bills.`);
      await loadAll();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to generate bills.');
    }
  };

  const handleSubmitBatch = async () => {
    if (!selectedPeriodId) return;
    try {
      const res = await mainApi.post('/mess-billing/batches/submit', {
        hostel_id: hostelId,
        period_id: selectedPeriodId,
        remarks: 'Submitted by Mess Inspector for Warden approval',
      });
      Alert.alert('Submitted to Warden', `Batch of ${res.data.total_bills} bills (₹${res.data.total_amount}) sent for approval.`);
      await loadAll();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.detail || 'Failed to submit batch.');
    }
  };

  return (
    <View style={styles.container}>
      <Header
        title="Mess Inspector"
        subtitle={hostelId}
        rightAction={{ label: 'Settings', onPress: () => navigation.navigate('Settings') }}
      />

      <View style={styles.tabBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12 }}>
          {(
            [
              ['overview', 'Dashboard'],
              ['menu', 'Menu & Prices'],
              ['participation', 'Daily Meals'],
              ['leaves', 'Leaves'],
              ['billing', 'Billing'],
            ] as [TabKey, string][]
          ).map(([k, lbl]) => (
            <TouchableOpacity key={k} style={[styles.tabPill, tab === k && styles.tabPillActive]} onPress={() => setTab(k)}>
              <Text style={[styles.tabText, tab === k && styles.tabTextActive]}>{lbl}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.accent} /></View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.accent]} />}
        >
          {tab === 'overview' && (
            <>
              <View style={styles.statsRow}>
                <StatWidget label="Today's Meals" value={dashboard?.todays_total_meals || 0} color={colors.primary} />
                <StatWidget label="On Leave Today" value={dashboard?.students_on_leave_today || 0} color={colors.warning} />
              </View>
              <View style={styles.statsRow}>
                <StatWidget label="Active Students" value={dashboard?.total_active_students || 0} color={colors.info} />
                <StatWidget label="Expected Today" value={`₹${dashboard?.todays_expected_collection || 0}`} color={colors.success} />
              </View>

              <Card style={styles.card}>
                <Text style={styles.cardTitle}>Billing Status Summary</Text>
                <Text style={styles.subtext}>Period: {dashboard?.current_billing_period?.name || 'None configured'}</Text>
                <View style={[styles.rowBetween, { marginTop: 10 }]}>
                  <Badge label={`Draft: ${dashboard?.draft_bills_count || 0}`} variant="neutral" />
                  <Badge label={`Pending: ${dashboard?.pending_approval_batches_count || 0}`} variant="warning" />
                  <Badge label={`Approved: ${dashboard?.approved_bills_count || 0}`} variant="success" />
                </View>
              </Card>

              <Text style={styles.sectionTitle}>Quick Actions</Text>
              <View style={styles.actionsCol}>
                <Button title="Manage Today's Menu & Prices" onPress={() => setTab('menu')} />
                <Button title="Record Daily Participation" variant="outline" onPress={() => setTab('participation')} />
                <Button title="Mark Student Leave" variant="outline" onPress={() => setTab('leaves')} />
                <Button title="Generate Monthly Bills" variant="outline" onPress={() => setTab('billing')} />
              </View>
            </>
          )}

          {tab === 'menu' && (
            <Card style={styles.card}>
              <Text style={styles.cardTitle}>7-Day Diet & Price Schedule</Text>
              <View style={styles.rowGap}>
                <TouchableOpacity
                  style={[styles.chip, menuMode === 'weekly' && styles.chipActive]}
                  onPress={() => setMenuMode('weekly')}
                >
                  <Text style={[styles.chipText, menuMode === 'weekly' && { color: colors.textInverse }]}>7-Day Schedule</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.chip, menuMode === 'date' && styles.chipActive]}
                  onPress={() => setMenuMode('date')}
                >
                  <Text style={[styles.chipText, menuMode === 'date' && { color: colors.textInverse }]}>Specific Date Override</Text>
                </TouchableOpacity>
              </View>

              {menuMode === 'weekly' ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 8 }}>
                  {WEEK_DAYS.map((d) => (
                    <TouchableOpacity
                      key={d}
                      style={[styles.chip, selectedDay === d && styles.chipActive]}
                      onPress={() => {
                        setSelectedDay(d);
                        applyDayToEditor(weeklyDays, d);
                      }}
                    >
                      <Text style={[styles.chipText, selectedDay === d && { color: colors.textInverse }]}>{d.slice(0, 3)}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              ) : (
                <Input label="Meal Date (YYYY-MM-DD)" value={menuDate} onChangeText={setMenuDate} />
              )}

              <Input label="Breakfast Items (comma-separated)" value={bfItems} onChangeText={setBfItems} />
              <Input label="Breakfast Price (₹)" keyboardType="numeric" value={bfPrice} onChangeText={setBfPrice} />
              <Input label="Lunch Items" value={lunchItems} onChangeText={setLunchItems} />
              <Input label="Lunch Price (₹)" keyboardType="numeric" value={lunchPrice} onChangeText={setLunchPrice} />
              <Input label="Dinner Items" value={dinnerItems} onChangeText={setDinnerItems} />
              <Input label="Dinner Price (₹)" keyboardType="numeric" value={dinnerPrice} onChangeText={setDinnerPrice} />
              <Button
                title={menuMode === 'weekly' ? `Save ${selectedDay} Diet & Prices` : 'Save Date Override'}
                onPress={handleSaveMenu}
                loading={savingMenu}
              />
            </Card>
          )}

          {tab === 'participation' && (
            <>
              <Card style={styles.card}>
                <Input label="Date (YYYY-MM-DD)" value={partDate} onChangeText={setPartDate} />
                <Input label="Search Student" placeholder="Name, Reg No, Room..." value={searchQ} onChangeText={setSearchQ} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                  {['', ...ACADEMIC_YEAR_FILTERS].map((yr) => (
                    <TouchableOpacity
                      key={yr || 'all'}
                      style={[styles.chip, yearFilter === yr && styles.chipActive]}
                      onPress={() => {
                        setYearFilter(yr);
                        loadParticipation(partDate, searchQ, yr);
                      }}
                    >
                      <Text style={[styles.chipText, yearFilter === yr && { color: colors.textInverse }]}>{yr || 'All Years'}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <View style={styles.rowGap}>
                  <Button title="Load" onPress={() => loadParticipation(partDate, searchQ, yearFilter)} style={{ flex: 1 }} />
                  <Button title="Mark All Consumed" variant="outline" onPress={handleBulkConsumed} style={{ flex: 1 }} />
                </View>
              </Card>
              {studentsPart.map((s) => (
                <Card key={s.student_id} style={styles.card}>
                  <Text style={styles.cardTitle}>{s.student_name}</Text>
                  <Text style={styles.subtext}>{s.registration_number} • Room {s.room_number || '-'}</Text>
                  <View style={[styles.rowBetween, { marginTop: 10 }]}>
                    {(['breakfast_status', 'lunch_status', 'dinner_status'] as const).map((mk, idx) => (
                      <TouchableOpacity key={mk} style={styles.mealToggle} onPress={() => cycleMealStatus(s, mk)}>
                        <Text style={styles.mealToggleLabel}>{['Breakfast', 'Lunch', 'Dinner'][idx]}</Text>
                        <Text style={styles.mealToggleVal}>{s[mk]}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </Card>
              ))}
            </>
          )}

          {tab === 'leaves' && (
            <>
              <Card style={styles.card}>
                <Text style={styles.cardTitle}>Record Student Mess Leave</Text>
                <Input
                  label="Student ID (or leave blank for first student)"
                  placeholder={studentsPart[0]?.student_id || 'Student ObjectId'}
                  value={leaveStudentId}
                  onChangeText={setLeaveStudentId}
                />
                <Input label="Start Date (YYYY-MM-DD)" value={leaveStart} onChangeText={setLeaveStart} />
                <Input label="End Date (YYYY-MM-DD)" value={leaveEnd} onChangeText={setLeaveEnd} />
                <Text style={styles.inputLabel}>Affected Meals</Text>
                <View style={styles.rowGap}>
                  {['breakfast', 'lunch', 'dinner'].map((m) => (
                    <TouchableOpacity
                      key={m}
                      style={[styles.chip, leaveMeals.includes(m) && styles.chipActive]}
                      onPress={() => toggleLeaveMeal(m)}
                    >
                      <Text style={[styles.chipText, leaveMeals.includes(m) && { color: colors.textInverse }]}>{m}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Input label="Reason" placeholder="Home visit / Medical..." value={leaveReason} onChangeText={setLeaveReason} />
                <Button title="Save Leave & Calculate Deduction" onPress={handleCreateLeave} />
              </Card>

              <Text style={styles.sectionTitle}>Leave Records ({leaves.length})</Text>
              {leaves.map((lv) => (
                <Card key={lv.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{lv.student_name}</Text>
                    <Badge label={`-₹${lv.deduction_amount}`} variant="success" />
                  </View>
                  <Text style={styles.subtext}>{lv.start_date} to {lv.end_date} • {(lv.affected_meals || []).join(', ')}</Text>
                  <Text style={styles.subtext}>Status: {lv.status} • {lv.reason}</Text>
                </Card>
              ))}
            </>
          )}

          {tab === 'billing' && (
            <>
              <Card style={styles.card}>
                <Text style={styles.cardTitle}>Configure Flexible Billing Period</Text>
                <Input label="Period Name" placeholder="e.g. Nov 1 - Nov 25" value={periodName} onChangeText={setPeriodName} />
                <Input label="Start Date (YYYY-MM-DD)" placeholder="2026-11-01" value={periodStart} onChangeText={setPeriodStart} />
                <Input label="End Date (YYYY-MM-DD)" placeholder="2026-11-25" value={periodEnd} onChangeText={setPeriodEnd} />
                <View style={styles.rowGap}>
                  {(['auto_consume', 'opt_in'] as const).map((pol) => (
                    <TouchableOpacity
                      key={pol}
                      style={[styles.chip, periodPolicy === pol && styles.chipActive]}
                      onPress={() => setPeriodPolicy(pol)}
                    >
                      <Text style={[styles.chipText, periodPolicy === pol && { color: colors.textInverse }]}>{pol}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Button title="Create Billing Period" onPress={handleCreatePeriod} />
              </Card>

              <Card style={styles.card}>
                <Text style={styles.cardTitle}>Generate & Submit Bills</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 8 }}>
                  {periods.map((p) => (
                    <TouchableOpacity
                      key={p.id}
                      style={[styles.chip, selectedPeriodId === p.id && styles.chipActive]}
                      onPress={() => setSelectedPeriodId(p.id)}
                    >
                      <Text style={[styles.chipText, selectedPeriodId === p.id && { color: colors.textInverse }]}>{p.name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <View style={styles.rowGap}>
                  <Button title="Generate Mess Bills" onPress={handleGenerateBills} style={{ flex: 1 }} />
                  <Button title="Submit to Warden" variant="outline" onPress={handleSubmitBatch} style={{ flex: 1 }} />
                </View>
              </Card>

              <Text style={styles.sectionTitle}>Student Bills ({bills.length})</Text>
              {bills.map((b) => (
                <Card key={b.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{b.student_name}</Text>
                    <Badge label={b.status} variant={b.status === 'APPROVED' || b.status === 'PAID' ? 'success' : b.status === 'REJECTED' ? 'danger' : 'warning'} />
                  </View>
                  <Text style={styles.subtext}>{b.period_name} • Gross ₹{b.gross_amount} - Leave ₹{b.leave_deductions}</Text>
                  <Text style={styles.finalAmt}>Final: ₹{b.final_amount}</Text>
                </Card>
              ))}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  tabBar: { backgroundColor: colors.surface, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  tabPill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, marginRight: 8, backgroundColor: colors.background },
  tabPillActive: { backgroundColor: colors.accent },
  tabText: { fontSize: 13, fontFamily: fontFamilies.semibold, color: colors.textSecondary },
  tabTextActive: { color: colors.onAccent },
  content: { padding: 14, paddingBottom: 48 },
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  sectionTitle: { fontSize: 13, fontFamily: fontFamilies.bold, color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.7, marginTop: 12, marginBottom: 8 },
  card: { marginBottom: 10 },
  cardTitle: { fontSize: 15, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  subtext: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.textSecondary, marginTop: 3 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', gap: 10, marginVertical: 8 },
  actionsCol: { gap: 10 },
  mealToggle: { flex: 1, backgroundColor: colors.background, padding: 8, borderRadius: 8, marginHorizontal: 2, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  mealToggleLabel: { fontSize: 11, fontFamily: fontFamilies.bold, color: colors.textSecondary },
  mealToggleVal: { fontSize: 11, fontFamily: fontFamilies.semibold, color: colors.accent, marginTop: 2 },
  inputLabel: { fontSize: 13, fontFamily: fontFamilies.semibold, color: colors.textPrimary, marginTop: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, marginRight: 8 },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontSize: 12, fontFamily: fontFamilies.semibold, color: colors.textPrimary },
  finalAmt: { fontSize: 15, fontFamily: fontFamilies.bold, color: colors.accent, marginTop: 4 },
});
