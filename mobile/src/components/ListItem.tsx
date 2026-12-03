import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, sizes, spacing } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface ListItemProps {
  title: string;
  subtitle?: string;
  leadingIcon?: IconName;
  /** Custom leading element (e.g. a website line icon) drawn in the same tile as `leadingIcon`. */
  leading?: ReactNode;
  trailing?: ReactNode;
  /** When set the row is pressable and shows a chevron. */
  onPress?: () => void;
  accessibilityHint?: string;
}

export function ListItem({ title, subtitle, leadingIcon, leading, trailing, onPress, accessibilityHint }: ListItemProps) {
  const label = subtitle ? `${title}, ${subtitle}` : title;
  const content = (
    <>
      {leading || leadingIcon ? (
        <View style={styles.lead}>{leading ?? (leadingIcon ? <Icon name={leadingIcon} size={sizes.icon} color={colors.emptyIconInk} /> : null)}</View>
      ) : null}
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={2}>{title}</Text>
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
  row: { minHeight: sizes.touch + 4, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.md, paddingVertical: 10 },
  lead: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.emptyIconBg, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: spacing.xxs },
});
