import { Pressable, StyleSheet } from 'react-native';
import { colors, radius, sizes } from '../theme';
import { Icon, type IconName } from './Icon';

export interface IconButtonProps {
  icon: IconName;
  /** Required: icon-only controls must be named for screen readers. */
  label: string;
  onPress: () => void;
  tone?: 'default' | 'primary' | 'danger';
  disabled?: boolean;
}

const fg = { default: colors.secondaryInk, primary: colors.primary, danger: colors.dangerText } as const;

/** The website's `.icon-button`: a 37px circle. hitSlop keeps the full touch target. */
export function IconButton({ icon, label, onPress, tone = 'default', disabled }: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={(sizes.touch - sizes.iconButton) / 2 + 2}
      style={({ pressed }) => [styles.base, pressed && { backgroundColor: colors.lavender }, disabled && { opacity: 0.4 }]}
    >
      <Icon name={icon} size={sizes.icon} color={fg[tone]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { width: sizes.iconButton, height: sizes.iconButton, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
