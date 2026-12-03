import { StyleSheet, View } from 'react-native';
import { colors, sizes } from '../theme';
import { Text } from './Text';

export type BadgeTone = 'info' | 'success' | 'danger' | 'neutral';
/** The website's `.badge` (radius 20, .7rem bold, #4d6e9b on #edf4ff) plus its status variants. */
const tones: Record<BadgeTone, { bg: string; fg: string }> = {
  info: { bg: colors.badgeBg, fg: colors.badgeInk },
  success: { bg: colors.nowBg, fg: colors.nowInk },
  danger: { bg: colors.errorBg, fg: colors.errorText },
  neutral: { bg: colors.dotBg, fg: colors.muted },
};

export function Badge({ label, tone = 'info' }: { label: string; tone?: BadgeTone }) {
  const t = tones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      <Text variant="small" numberOfLines={1} style={{ color: t.fg }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', minHeight: sizes.badgeHeight, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 3, justifyContent: 'center' },
});
