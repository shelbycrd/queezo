import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, spacing } from '../theme';
import { Text } from './Text';

/**
 * Compact top-level page header: the page title (or a custom leading element such as the brand) and a row
 * of icon actions on the right. Replaces the navigator header on the tab screens.
 */
export function PageHeader({ title, leading, actions }: { title?: string; leading?: ReactNode; actions?: ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={styles.lead}>
        {leading ?? (title ? <Text variant="title" accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</Text> : null)}
      </View>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 40 },
  lead: { flex: 1, minWidth: 0 },
  // The website's page h1 (#4f78c2 on the cloud theme), at the compact phone size.
  title: { color: colors.greeting, fontSize: 24, lineHeight: 30, letterSpacing: -0.6 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  textAction: { paddingVertical: 6, paddingHorizontal: 2 },
});

/** Compact text action for a section heading ("View all", "Explore all"), with a full-height touch area. */
export function TextAction({ label, onPress, accessibilityLabel }: { label: string; onPress: () => void; accessibilityLabel?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
      style={({ pressed }) => [styles.textAction, pressed && { opacity: 0.6 }]}>
      <Text variant="label" style={{ color: colors.link }} maxFontSizeMultiplier={1.3}>{label}</Text>
    </Pressable>
  );
}
