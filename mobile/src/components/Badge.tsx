import { StyleSheet, View } from 'react-native';
import { colors, fonts, radius, sizes, spacing } from '../theme';
import { Text } from './Text';

export type BadgeTone = 'info' | 'success' | 'danger' | 'neutral';
const tones: Record<BadgeTone, { bg: string; fg: string }> = {
  info: { bg: colors.infoBg, fg: colors.infoText },
  success: { bg: colors.successBg, fg: colors.successText },
  danger: { bg: colors.errorBg, fg: colors.errorText },
  neutral: { bg: colors.lavender, fg: colors.muted },
};

export function Badge({ label, tone = 'info' }: { label: string; tone?: BadgeTone }) {
  const t = tones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      <Text variant="caption" style={{ color: t.fg, fontFamily: fonts.bold }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', minHeight: sizes.badgeHeight, borderRadius: radius.pill, paddingHorizontal: spacing.sm + 2, justifyContent: 'center' },
});
