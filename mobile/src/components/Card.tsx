import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, shadows, spacing } from '../theme';

/** The website's `.panel` at phone size: white, #e4ebf8 border, radius 26, cloud shadow. */
export function Card({ children, padded = true, style }: { children: ReactNode; padded?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, padded && styles.padded, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.panelBorder, overflow: 'hidden', ...shadows.card },
  padded: { paddingHorizontal: spacing.md + 2, paddingVertical: spacing.md, gap: 10 },
});
