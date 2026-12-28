import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows } from '../theme';
import { Icon, type IconName } from './Icon';

/**
 * Floating action button for a screen's main create action, in the website's primary button colours
 * (#4c73c4 with the #345aa5 lip). Sits in the screen's bottom-right corner above the tab bar; lists under
 * it need about 80px of bottom padding.
 */
export function Fab({ icon = 'add', label, onPress, disabled }: { icon?: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.fab, { right: 18 + insets.right }, pressed && { backgroundColor: colors.primaryPressed }, disabled && { opacity: 0.48 }]}
    >
      <Icon name={icon} size={28} color={colors.onPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute', bottom: 18, width: 56, height: 56, borderRadius: radius.pill,
    backgroundColor: colors.primary, borderBottomWidth: 3, borderBottomColor: colors.primaryLip,
    alignItems: 'center', justifyContent: 'center', ...shadows.raised,
  },
});
