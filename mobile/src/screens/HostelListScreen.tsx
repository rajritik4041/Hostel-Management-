import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, Hostel } from '../types';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

export const HostelListScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [hostels, setHostels] = useState<Hostel[]>([]);
  const [loading, setLoading] = useState(false);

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

  const renderHostel = ({ item }: { item: Hostel }) => {
    return (
      <Card style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.titleArea}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.code}>Code: {item.code} &bull; {item.type} Hostel</Text>
          </View>
          <Badge
            label={item.has_geofence ? 'Geofence Active' : 'No Geofence'}
            variant={item.has_geofence ? 'success' : 'warning'}
          />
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
            onPress={() => navigation.navigate('RoomList', { hostelId: item.hostel_id })}
            style={styles.actionBtn}
          />
          <Button
            title="GPS Boundary"
            variant="primary"
            onPress={() => navigation.navigate('HostelBoundaryMap', { hostelId: item.hostel_id })}
            style={styles.actionBtn}
          />
        </View>
      </Card>
    );
  };

  return (
    <View style={styles.container}>
      <Header title="Campus Hostels" onBack={() => navigation.goBack()} />
      <FlatList
        data={hostels}
        keyExtractor={(item) => item.hostel_id}
        renderItem={renderHostel}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchHostels} colors={[colors.primary]} />}
      />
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
  name: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  code: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  address: {
    fontSize: 12,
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
    fontWeight: '800',
    color: colors.textPrimary,
  },
  statLbl: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  btnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  actionBtn: {
    flex: 1,
    marginHorizontal: 4,
    paddingVertical: 10,
  },
});
