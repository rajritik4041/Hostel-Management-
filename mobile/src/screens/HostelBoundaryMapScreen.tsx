import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView,  Alert } from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, GeofencePoint } from '../types';
import { mainApi } from '../services/api';
import { Header } from '../components/Header';
import { Card } from '../components/Card';
import { Input } from '../components/Input';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { ThemeColors } from '../theme/colors';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

type BoundaryRouteProp = RouteProp<RootStackParamList, 'HostelBoundaryMap'>;

const DEFAULT_BOUNDARY_POINTS: GeofencePoint[] = [
  { point_number: 1, latitude: 26.477128, longitude: 82.4730868 },
  { point_number: 2, latitude: 26.477128, longitude: 82.5132228 },
  { point_number: 3, latitude: 26.441196, longitude: 82.5132228 },
  { point_number: 4, latitude: 26.441196, longitude: 82.4730868 },
];

export const HostelBoundaryMapScreen: React.FC = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const route = useRoute<BoundaryRouteProp>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const hostelId = route.params.hostelId;

  const [points, setPoints] = useState<GeofencePoint[]>(DEFAULT_BOUNDARY_POINTS.map(p => ({ ...p })));
  const [, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    fetchExistingBoundary();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostelId]);

  const fetchExistingBoundary = async () => {
    setLoading(true);
    try {
      const res = await mainApi.get(`/attendance/boundaries/${hostelId}`);
      if (res.data?.points && res.data.points.length === 4) {
        setPoints(res.data.points);
        setStatusMsg('Active boundary loaded from database.');
      }
    } catch (e: any) {
      if (e.response?.status === 404) {
        setStatusMsg('No boundary configured yet. Default perimeter template loaded.');
      }
    } finally {
      setLoading(false);
    }
  };

  const updateCoordinate = (index: number, field: 'latitude' | 'longitude', val: string) => {
    const num = parseFloat(val);
    if (isNaN(num)) return;
    const updated = [...points];
    updated[index][field] = num;
    setPoints(updated);
  };

  const handleSaveBoundary = async () => {
    // 1. Validate exactly 4 points
    if (points.length !== 4) {
      Alert.alert('Error', 'Hostel perimeter requires exactly 4 distinct GPS boundary points.');
      return;
    }

    setSaving(true);
    try {
      await mainApi.put(`/attendance/boundaries/${hostelId}`, {
        hostel_id: hostelId,
        points: points,
      });

      Alert.alert(
        'Boundary Saved',
        `Geofence for ${hostelId} updated successfully in MongoDB. All student attendance check-ins will be validated against this 4-point polygon.`
      );
      setStatusMsg('Boundary saved & active.');
    } catch (e: any) {
      Alert.alert('Boundary Rejected', e.response?.data?.detail || 'Invalid polygon geometry.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetTemplate = () => {
    setPoints(DEFAULT_BOUNDARY_POINTS.map(p => ({ ...p })));
  };

  return (
    <View style={styles.container}>
      <Header
        title="4-Point GPS Boundary"
        subtitle={`Hostel: ${hostelId}`}
        onBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Visual Map Boundary Canvas */}
        <Card style={styles.mapCanvas}>
          <View style={styles.canvasHeader}>
            <Text style={styles.canvasTitle}>Polygon Boundary Visualizer</Text>
            <Badge label="GeoJSON Polygon" variant="primary" />
          </View>
          <View style={styles.perimeterDiagram}>
            <View style={styles.pointIndicatorTopLeft}>
              <Text style={styles.ptText}>P1 (NW)</Text>
            </View>
            <View style={styles.pointIndicatorTopRight}>
              <Text style={styles.ptText}>P2 (NE)</Text>
            </View>
            <View style={styles.geofenceBox}>
              <Text style={styles.insidePerimeterText}>HOSTEL COMPOUND (VALID ZONE)</Text>
              <Text style={styles.pointInPolygonRule}>Ray-Casting Point-in-Polygon Engine</Text>
            </View>
            <View style={styles.pointIndicatorBottomLeft}>
              <Text style={styles.ptText}>P4 (SW)</Text>
            </View>
            <View style={styles.pointIndicatorBottomRight}>
              <Text style={styles.ptText}>P3 (SE)</Text>
            </View>
          </View>
          <Text style={styles.mapNote}>
            Order: Point 1 &rarr; Point 2 &rarr; Point 3 &rarr; Point 4 (Clockwise, closed polygon). Self-intersecting boundaries will be rejected by backend.
          </Text>
        </Card>

        {statusMsg ? (
          <View style={styles.statusBox}>
            <Text style={styles.statusText}>{statusMsg}</Text>
          </View>
        ) : null}

        {/* 4 Coordinate Input Cards */}
        <Text style={styles.sectionTitle}>Perimeter GPS Coordinates</Text>

        {points.map((pt, index) => (
          <Card key={pt.point_number} style={styles.coordCard}>
            <View style={styles.ptHeader}>
              <View style={styles.ptBadge}>
                <Text style={styles.ptNum}>Point {pt.point_number}</Text>
              </View>
              <Text style={styles.ptDesc}>
                {index === 0 ? 'North-West Corner' : index === 1 ? 'North-East Corner' : index === 2 ? 'South-East Corner' : 'South-West Corner'}
              </Text>
            </View>

            <View style={styles.coordRow}>
              <View style={styles.inputCol}>
                <Input
                  label="Latitude (North)"
                  value={String(pt.latitude)}
                  onChangeText={(val) => updateCoordinate(index, 'latitude', val)}
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.inputCol}>
                <Input
                  label="Longitude (East)"
                  value={String(pt.longitude)}
                  onChangeText={(val) => updateCoordinate(index, 'longitude', val)}
                  keyboardType="numeric"
                />
              </View>
            </View>
          </Card>
        ))}

        <View style={styles.actions}>
          <Button
            title="Save Hostel Boundary"
            onPress={handleSaveBoundary}
            loading={saving}
          />
          <Button
            title="Reset Campus Defaults"
            variant="outline"
            onPress={handleResetTemplate}
            style={{ marginTop: 8 }}
          />
        </View>
      </ScrollView>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingBottom: 28,
  },
  mapCanvas: {
    padding: 16,
    marginTop: 12,
  },
  canvasHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  canvasTitle: {
    fontSize: 15,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
  },
  perimeterDiagram: {
    height: 160,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.borderDark,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  geofenceBox: {
    width: '75%',
    height: '65%',
    backgroundColor: colors.polygonFill,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.polygonStroke,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  insidePerimeterText: {
    fontSize: 11,
    fontFamily: fontFamilies.bold,
    color: colors.accent,
    letterSpacing: 0.5,
  },
  pointInPolygonRule: {
    fontFamily: fontFamilies.regular, fontSize: 10,
    color: colors.textSecondary,
    marginTop: 2,
  },
  pointIndicatorTopLeft: {
    position: 'absolute',
    top: 6,
    left: 8,
    backgroundColor: colors.accent,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  pointIndicatorTopRight: {
    position: 'absolute',
    top: 6,
    right: 8,
    backgroundColor: colors.accent,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  pointIndicatorBottomLeft: {
    position: 'absolute',
    bottom: 6,
    left: 8,
    backgroundColor: colors.accent,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  pointIndicatorBottomRight: {
    position: 'absolute',
    bottom: 6,
    right: 8,
    backgroundColor: colors.accent,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  ptText: {
    color: colors.onAccent,
    fontSize: 10,
    fontFamily: fontFamilies.bold,
  },
  mapNote: {
    fontFamily: fontFamilies.regular, fontSize: 11,
    color: colors.textMuted,
    marginTop: 10,
    lineHeight: 16,
  },
  statusBox: {
    marginHorizontal: 16,
    marginTop: 8,
    backgroundColor: colors.infoSoft,
    padding: 10,
    borderRadius: 8,
  },
  statusText: {
    fontSize: 12,
    color: colors.info,
    fontFamily: fontFamilies.semibold,
  },
  sectionTitle: {
    fontSize: 14,
    fontFamily: fontFamilies.bold,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 4,
  },
  coordCard: {
    padding: 14,
  },
  ptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  ptBadge: {
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginRight: 8,
  },
  ptNum: {
    fontSize: 11,
    fontFamily: fontFamilies.bold,
    color: colors.accent,
  },
  ptDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    fontFamily: fontFamilies.medium,
  },
  coordRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  inputCol: {
    flex: 1,
    marginHorizontal: 4,
  },
  actions: {
    paddingHorizontal: 16,
    marginTop: 8,
  },
});
