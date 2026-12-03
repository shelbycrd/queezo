import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, sizes, spacing } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'destructive';
export type ButtonSize = 'regular' | 'small';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  /** `small` is the website's `.small` button: section actions, row actions and secondary profile actions. */
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  fullWidth?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

interface Look { bg: string; pressedBg: string; border: string; fg: string; lip?: string }
/**
 * Website buttons (frontend/css/cloud-theme.css): primary is #4c73c4 with a 3px #345aa5 lip,
 * `.secondary` is white with #526c96 text, `.danger` is white with rose text.
 */
const looks: Record<ButtonVariant, Look> = {
  primary: { bg: colors.primary, pressedBg: '#4167b7', border: colors.primary, fg: colors.onPrimary, lip: colors.primaryLip },
  secondary: { bg: colors.surface, pressedBg: '#eaf3ff', border: colors.buttonBorder, fg: colors.secondaryInk },
  outline: { bg: colors.surface, pressedBg: '#eaf3ff', border: colors.buttonBorder, fg: colors.primary },
  destructive: { bg: colors.surface, pressedBg: colors.dangerBg, border: colors.dangerLine, fg: colors.dangerText },
};

export function Button({ label, onPress, variant = 'primary', size = 'regular', loading, disabled, icon, fullWidth = true, accessibilityHint, style }: ButtonProps) {
  const inactive = !!loading || !!disabled;
  const look = looks[variant];
  const small = size === 'small';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      // Small buttons are drawn compact; the hit area still reaches the minimum touch target.
      hitSlop={small ? (sizes.touch - sizes.controlSmall) / 2 : undefined}
      android_ripple={{ color: colors.line }}
      style={({ pressed }) => [
        small ? styles.small : styles.base,
        fullWidth && styles.full,
        {
          backgroundColor: pressed && !inactive ? look.pressedBg : look.bg,
          borderColor: look.border,
        },
        look.lip && !small ? { borderBottomColor: look.lip, borderBottomWidth: pressed ? 1 : 3, marginTop: pressed ? 2 : 0 } : null,
        disabled && styles.disabled,
        style,
      ]}
    >
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator size="small" color={look.fg} />
        ) : (
          <>
            {icon ? <Icon name={icon} size={small ? 14 : sizes.iconSmall} color={look.fg} /> : null}
            <Text variant={small ? 'buttonSmall' : 'button'} style={{ color: look.fg, flexShrink: 1, textAlign: 'center' }}>{label}</Text>
          </>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: sizes.control,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  small: {
    minHeight: sizes.controlSmall,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: spacing.xxs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  full: { alignSelf: 'stretch' },
  disabled: { opacity: 0.48 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
});
