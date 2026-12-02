import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, sizes, spacing } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'destructive';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  fullWidth?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

interface Look { bg: string; pressedBg: string; border: string; fg: string }
const looks: Record<ButtonVariant, Look> = {
  primary: { bg: colors.primary, pressedBg: colors.primaryPressed, border: colors.primary, fg: colors.onPrimary },
  secondary: { bg: colors.lavender, pressedBg: colors.line, border: colors.lavender, fg: colors.primary },
  outline: { bg: colors.surface, pressedBg: colors.surfaceMuted, border: colors.lineStrong, fg: colors.primary },
  destructive: { bg: colors.surface, pressedBg: colors.dangerBg, border: colors.dangerLine, fg: colors.dangerText },
};

export function Button({ label, onPress, variant = 'primary', loading, disabled, icon, fullWidth = true, accessibilityHint, style }: ButtonProps) {
  const inactive = !!loading || !!disabled;
  const look = looks[variant];
  const fg = disabled ? colors.disabledText : look.fg;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      android_ripple={{ color: colors.line }}
      style={({ pressed }) => [
        styles.base,
        fullWidth && styles.full,
        {
          backgroundColor: disabled ? colors.disabledBg : pressed ? look.pressedBg : look.bg,
          borderColor: disabled ? colors.disabledBg : look.border,
        },
        style,
      ]}
    >
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator color={look.fg} />
        ) : (
          <>
            {icon ? <Icon name={icon} size={sizes.iconSmall} color={fg} /> : null}
            <Text variant="button" style={{ color: fg }}>{label}</Text>
          </>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: sizes.control,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  full: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
});
