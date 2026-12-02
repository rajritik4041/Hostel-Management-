import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { fontFamilies } from '../theme/typography';

interface LoadingStateProps {
  message?: string;
  cards?: number;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  message = 'Loading latest data...',
  cards = 3,
}) => {
  const { colors } = useTheme();
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 750, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View style={styles.container}>
      {Array.from({ length: cards }).map((_, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.skeletonCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              opacity: pulse,
            },
          ]}
        >
          <View style={styles.row}>
            <View style={[styles.avatar, { backgroundColor: colors.surfaceSubtle }]} />
            <View style={styles.lines}>
              <View style={[styles.lineLg, { backgroundColor: colors.surfaceSubtle }]} />
              <View style={[styles.lineSm, { backgroundColor: colors.surfaceSubtle }]} />
            </View>
          </View>
        </Animated.View>
      ))}
      <Text style={[styles.message, { color: colors.textSecondary }]}>{message}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: 12,
  },
  skeletonCard: {
    marginHorizontal: 16,
    marginVertical: 6,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  lines: {
    flex: 1,
    marginLeft: 12,
  },
  lineLg: {
    height: 14,
    borderRadius: 7,
    width: '68%',
    marginBottom: 8,
  },
  lineSm: {
    height: 10,
    borderRadius: 5,
    width: '44%',
  },
  message: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
  },
});
