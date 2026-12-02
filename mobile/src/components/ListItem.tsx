import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, sizes, spacing } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface ListItemProps {
  title: string;
  subtitle?: string;
  leadingIcon?: IconName;
  trailing?: ReactNode;
  /** When set the row is pressable and shows a chevron. */
  onPress?: () => void;
  accessibilityHint?: string;
}

export function ListItem({ title, subtitle, leadingIcon, trailing, onPress, accessibilityHint }: ListItemProps) {
  const label = subtitle ? `${title}, ${subtitle}` : title;
  const content = (
    <>
      {leadingIcon ? (
        <View style={styles.lead}><Icon name={leadingIcon} color={colors.primary} /></View>
      ) : null}
      <View style={styles.text}>
        <Text variant="bodyStrong">{title}</Text>
        {subtitle ? <Text variant="caption" tone="muted">{subtitle}</Text> : null}
      </View>
      {trailing}
      {onPress ? <Icon name="chevron-forward" size={sizes.iconSmall} color={colors.muted} /> : null}
    </>
  );
  if (!onPress) {
    return <View style={styles.row} accessible accessibilityLabel={label}>{content}</View>;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      android_ripple={{ color: colors.line }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceMuted }]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: sizes.touch + spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  lead: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.lavender, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: spacing.xxs },
});
