import { Pressable, StyleSheet, View } from 'react-native';
import { colors, fonts, radius, sizes } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface IconButtonProps {
  icon: IconName;
  /** Required: icon-only controls must be named for screen readers. */
  label: string;
  onPress: () => void;
  tone?: 'default' | 'primary' | 'danger';
  disabled?: boolean;
  /** Count shown as a small dot badge (notifications, requests). Added to the accessibility label. */
  badge?: number;
  /** The website's top-bar icon: a white circle with a hairline border (header actions). */
  outlined?: boolean;
}

const fg = { default: colors.secondaryInk, primary: colors.primary, danger: colors.dangerText } as const;

/** The website's `.icon-button`: a 37px circle. hitSlop keeps the full touch target. */
export function IconButton({ icon, label, onPress, tone = 'default', disabled, badge, outlined }: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={(sizes.touch - sizes.iconButton) / 2 + 2}
      style={({ pressed }) => [styles.base, outlined && styles.outlined, pressed && { backgroundColor: colors.lavender }, disabled && { opacity: 0.4 }]}
    >
      <Icon name={icon} size={outlined ? 18 : sizes.icon} color={outlined && tone === 'default' ? '#6d83a7' : fg[tone]} />
      {badge ? (
        <View style={styles.badge} importantForAccessibility="no-hide-descendants">
          <Text style={styles.badgeText} maxFontSizeMultiplier={1.2}>{badge > 9 ? '9+' : String(badge)}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The website's .notification-count: a small rose pill on the icon's corner.
  badge: { position: 'absolute', top: 1, right: 0, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: radius.pill, backgroundColor: colors.dangerText, borderWidth: 1.5, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: fonts.bold, fontSize: 9.5, lineHeight: 12, color: colors.onPrimary },
  outlined: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.buttonBorder },
  base: { width: sizes.iconButton, height: sizes.iconButton, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
