import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../constants/colors';

interface RatingStarsProps {
  average?: number | null;
  count?: number | null;
  size?: number;
}

/**
 * Renders a compact 5-star rating row with full, half, and empty stars.
 */
export const RatingStars: React.FC<RatingStarsProps> = ({
  average = 0,
  count = 0,
  size = 13,
}) => {
  const safeCount = count ?? 0;
  const safeAvg = average ?? 0;

  return (
    <View style={styles.row}>
      {[1, 2, 3, 4, 5].map((star) => {
        let iconName: 'star' | 'star-half' | 'star-outline' = 'star-outline';
        if (safeCount > 0) {
          if (safeAvg >= star - 0.25) {
            iconName = 'star';
          } else if (safeAvg >= star - 0.75) {
            iconName = 'star-half';
          }
        }
        return (
          <Ionicons
            key={star}
            name={iconName}
            size={size}
            color={iconName === 'star-outline' ? colors.textMuted : '#F59E0B'}
          />
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
});
