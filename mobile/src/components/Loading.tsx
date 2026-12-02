import { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Easing, StyleSheet, View, type DimensionValue } from 'react-native';
import { colors, motion, radius, spacing } from '../theme';
import { Text } from './Text';

export function LoadingIndicator({ label, size = 'large' }: { label?: string; size?: 'small' | 'large' }) {
  return (
    <View style={styles.center} accessible accessibilityRole="progressbar" accessibilityLabel={label ?? 'Loading'} accessibilityLiveRegion="polite">
      <ActivityIndicator size={size} color={colors.primary} />
      {label ? <Text tone="muted">{label}</Text> : null}
    </View>
  );
}

/** Pulsing placeholder block. Hidden from screen readers; pair it with a labelled container. */
export function Skeleton({ width = '100%', height = 16, rounded = radius.sm }: { width?: DimensionValue; height?: number; rounded?: number }) {
  const opacity = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: motion.base * 4, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.55, duration: motion.base * 4, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View importantForAccessibility="no" accessibilityElementsHidden style={{ width, height, borderRadius: rounded, backgroundColor: colors.skeleton, opacity }} />;
}

/** Placeholder rows shaped like list cards. */
export function SkeletonList({ rows = 4, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={{ gap: spacing.md }}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.skeletonCard}>
          <Skeleton width="55%" height={18} />
          <Skeleton width="30%" height={12} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg },
  skeletonCard: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: spacing.md, gap: spacing.sm },
});
