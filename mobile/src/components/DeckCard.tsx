import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, fonts, radius, shadows } from '../theme';
import { QueezoIcon } from './QueezoIcon';
import { Text } from './Text';

/**
 * The website's pastel deck covers (DeckTile.vue, .deck-card.<colour>): background and icon ink.
 * The website picks a colour at random per page view; here it is derived from the deck's id or share token
 * so a deck keeps its colour between screens.
 */
const PASTELS = [
  { bg: '#e7def7', ink: '#9a86bf' }, // lilac
  { bg: '#f8e1d5', ink: '#bd9581' }, // peach
  { bg: '#dceee2', ink: '#88aa94' }, // mint
  { bg: '#dee9fa', ink: '#8b9fc3' }, // blue
  { bg: '#f5dfe7', ink: '#bf92a2' }, // rose
  { bg: '#f6edce', ink: '#b4a16c' }, // butter
  { bg: '#d9eeee', ink: '#81a8a8' }, // aqua
] as const;

export function deckPastel(key: string | number) {
  const text = String(key);
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  return PASTELS[hash % PASTELS.length];
}

/** Small square cover for deck rows (the website's phone deck strip: 30px icon box on the pastel). */
export function DeckThumb({ colorKey, size = 44 }: { colorKey: string | number; size?: number }) {
  const tone = deckPastel(colorKey);
  return (
    <View style={[styles.thumb, { width: size, height: size, backgroundColor: tone.bg }]} importantForAccessibility="no-hide-descendants">
      <View style={styles.thumbIcon}><QueezoIcon name="flashcards" size={size * 0.38} color={tone.ink} /></View>
    </View>
  );
}

/**
 * The website's portrait deck tile: pastel cover with the tilted card icon and faint circles, then the
 * title and card count. The whole tile opens the deck; `footer` holds an optional action or badge.
 */
export function DeckTile({ title, subtitle, colorKey, onPress, footer, accessibilityHint }: {
  title: string; subtitle: string; colorKey: string | number; onPress: () => void; footer?: ReactNode; accessibilityHint?: string;
}) {
  const tone = deckPastel(colorKey);
  return (
    <View style={styles.tile}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${subtitle}`} accessibilityHint={accessibilityHint} onPress={onPress}
        style={({ pressed }) => [pressed && { opacity: 0.85 }]}>
        <View style={[styles.cover, { backgroundColor: tone.bg }]}>
          <View style={styles.lines} />
          <View style={styles.coverIcon}><QueezoIcon name="flashcards" size={22} color={tone.ink} /></View>
        </View>
        <View style={styles.body}>
          <Text variant="bodyStrong" numberOfLines={2} style={styles.title}>{title}</Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>{subtitle}</Text>
        </View>
      </Pressable>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumbIcon: { padding: 5, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.55)', borderWidth: 1, borderColor: colors.surface, transform: [{ rotate: '-7deg' }] },
  // .deck-card: white, #e4ebf8 border, 25px radius on phones.
  tile: { flex: 1, minWidth: 0, backgroundColor: colors.surface, borderRadius: 22, borderWidth: 1, borderColor: colors.panelBorder, overflow: 'hidden', ...shadows.card },
  cover: { height: 86, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  lines: { position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)', left: -45, top: -50 },
  coverIcon: { width: 44, height: 50, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.55)', borderWidth: 1, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-7deg' }], shadowColor: '#ffffff', shadowOffset: { width: 5, height: 5 }, shadowOpacity: 0.3, shadowRadius: 0 },
  body: { paddingHorizontal: 12, paddingTop: 9, paddingBottom: 12, gap: 1 },
  title: { fontFamily: fonts.bold, fontSize: 14.5, lineHeight: 19, color: colors.ink },
  footer: { paddingHorizontal: 12, paddingBottom: 12, marginTop: -4 },
});
