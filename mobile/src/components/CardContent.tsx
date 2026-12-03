import { Image, StyleSheet, View } from 'react-native';
import { cardBlocks, safeImageUrl } from '../features/flashcards/logic';
import { colors, radius, spacing, type TextStyleName } from '../theme';
import { Text } from './Text';

/** Card text with the website's paragraph and list formatting, plus an optional inline photo. */
export function CardContent({ text, image, variant = 'body', imageLabel }: { text: string; image?: string | null; variant?: TextStyleName; imageLabel?: string }) {
  const source = safeImageUrl(image);
  return (
    <View style={styles.wrap}>
      {cardBlocks(text).map((block, index) =>
        block.kind === 'p' ? (
          <Text key={index} variant={variant}>{block.lines.join('\n')}</Text>
        ) : (
          <View key={index} style={styles.list}>
            {block.lines.map((line, item) => (
              <View key={item} style={styles.listRow}>
                <Text variant={variant} tone="muted">{block.kind === 'ul' ? '•' : `${item + 1}.`}</Text>
                <Text variant={variant} style={{ flex: 1 }}>{line}</Text>
              </View>
            ))}
          </View>
        ))}
      {source ? (
        <Image
          source={{ uri: source }}
          resizeMode="contain"
          accessibilityLabel={imageLabel ?? 'Card photo'}
          style={styles.photo}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  list: { gap: spacing.xs },
  listRow: { flexDirection: 'row', gap: spacing.sm },
  photo: { width: '100%', height: 200, borderRadius: radius.sm, backgroundColor: colors.surfaceMuted },
});
