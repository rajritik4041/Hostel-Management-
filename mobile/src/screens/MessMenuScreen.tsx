import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, MessMenu } from '../types';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { colors } from '../theme/colors';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

type MessRouteProp = RouteProp<RootStackParamList, 'MessMenu'>;

export const MessMenuScreen: React.FC = () => {
  const route = useRoute<MessRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const hostelId = route.params?.hostelId || 'hostel-bh1';

  const [menu, setMenu] = useState<any>(null);
  const [selectedDay, setSelectedDay] = useState('Monday');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchMenu();
  }, [hostelId]);

  const fetchMenu = async () => {
    setLoading(true);
    try {
      const res = await mainApi.get(`/mess/${hostelId}`);
      setMenu(res.data);
    } catch (e) {
      console.warn('Error fetching mess menu:', e);
    } finally {
      setLoading(false);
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
    } catch (e) {
      Alert.alert('Feedback Submitted');
    }
  };

  const currentDayMenu = menu?.menu?.find((d: any) => d.day === selectedDay);

  return (
    <View style={styles.container}>
      <Header
        title="Mess Menu & Dining"
        subtitle={`Hostel: ${hostelId}`}
        onBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={styles.content}>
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

        {/* Special Notice if applicable */}
        {currentDayMenu?.special_item ? (
          <Card style={styles.specialCard}>
            <Text style={styles.specialBadge}>✨ SPECIAL DISH TODAY</Text>
            <Text style={styles.specialText}>{currentDayMenu.special_item}</Text>
          </Card>
        ) : null}

        {/* Breakfast Card */}
        <Card style={styles.mealCard}>
          <View style={styles.mealHeader}>
            <View>
              <Text style={styles.mealTitle}>🍳 Breakfast</Text>
              <Text style={styles.timing}>{currentDayMenu?.breakfast?.timings || '07:30 - 09:30 AM'}</Text>
            </View>
            <Badge label="Morning" variant="warning" />
          </View>
          <View style={styles.itemsList}>
            {currentDayMenu?.breakfast?.items?.map((item: string, idx: number) => (
              <Text key={idx} style={styles.itemText}>&bull; {item}</Text>
            ))}
          </View>
          <View style={styles.ratingRow}>
            <Text style={styles.rateLabel}>Rate Meal:</Text>
            {[1, 2, 3, 4, 5].map((s) => (
              <TouchableOpacity key={s} onPress={() => handleRating('Breakfast', s)}>
                <Text style={styles.star}>⭐</Text>
              </TouchableOpacity>
            ))}
          </View>
        </Card>

        {/* Lunch Card */}
        <Card style={styles.mealCard}>
          <View style={styles.mealHeader}>
            <View>
              <Text style={styles.mealTitle}>🍛 Lunch</Text>
              <Text style={styles.timing}>{currentDayMenu?.lunch?.timings || '12:30 - 02:30 PM'}</Text>
            </View>
            <Badge label="Afternoon" variant="primary" />
          </View>
          <View style={styles.itemsList}>
            {currentDayMenu?.lunch?.items?.map((item: string, idx: number) => (
              <Text key={idx} style={styles.itemText}>&bull; {item}</Text>
            ))}
          </View>
          <View style={styles.ratingRow}>
            <Text style={styles.rateLabel}>Rate Meal:</Text>
            {[1, 2, 3, 4, 5].map((s) => (
              <TouchableOpacity key={s} onPress={() => handleRating('Lunch', s)}>
                <Text style={styles.star}>⭐</Text>
              </TouchableOpacity>
            ))}
          </View>
        </Card>

        {/* Dinner Card */}
        <Card style={styles.mealCard}>
          <View style={styles.mealHeader}>
            <View>
              <Text style={styles.mealTitle}>🍲 Dinner</Text>
              <Text style={styles.timing}>{currentDayMenu?.dinner?.timings || '07:30 - 09:30 PM'}</Text>
            </View>
            <Badge label="Evening" variant="info" />
          </View>
          <View style={styles.itemsList}>
            {currentDayMenu?.dinner?.items?.map((item: string, idx: number) => (
              <Text key={idx} style={styles.itemText}>&bull; {item}</Text>
            ))}
          </View>
          <View style={styles.ratingRow}>
            <Text style={styles.rateLabel}>Rate Meal:</Text>
            {[1, 2, 3, 4, 5].map((s) => (
              <TouchableOpacity key={s} onPress={() => handleRating('Dinner', s)}>
                <Text style={styles.star}>⭐</Text>
              </TouchableOpacity>
            ))}
          </View>
        </Card>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingBottom: 28,
  },
  daysScroll: {
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  dayTab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8,
  },
  dayTabActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dayText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  dayTextActive: {
    color: colors.textInverse,
  },
  specialCard: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.warning,
    padding: 14,
  },
  specialBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.warning,
    letterSpacing: 0.8,
  },
  specialText: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 2,
  },
  mealCard: {
    padding: 16,
  },
  mealHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  mealTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  timing: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  itemsList: {
    backgroundColor: colors.surfaceSubtle,
    padding: 12,
    borderRadius: 10,
    marginVertical: 8,
  },
  itemText: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  rateLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    marginRight: 8,
  },
  star: {
    fontSize: 16,
    marginHorizontal: 2,
  },
});
