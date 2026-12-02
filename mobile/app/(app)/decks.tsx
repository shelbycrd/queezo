import { FlatList, RefreshControl, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { describeError } from '../../src/api/errors';
import { Badge, Card, EmptyState, ErrorState, ListItem, Notice, ScreenContainer, SkeletonList } from '../../src/components';
import { useDecks } from '../../src/features/decks/api';
import { colors, spacing } from '../../src/theme';

export default function Decks() {
  const decks = useDecks();

  if (decks.isPending) {
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']}>
        <SkeletonList rows={5} label="Loading decks" />
      </ScreenContainer>
    );
  }

  if (decks.isError && !decks.data) {
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']} centered>
        <ErrorState message={describeError(decks.error)} onRetry={() => void decks.refetch()} retrying={decks.isRefetching} />
      </ScreenContainer>
    );
  }

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.screen}>
      <FlatList
        contentContainerStyle={styles.list}
        data={decks.data ?? []}
        keyExtractor={(deck) => String(deck.id)}
        refreshControl={<RefreshControl refreshing={decks.isRefetching} onRefresh={() => void decks.refetch()} tintColor={colors.primary} colors={[colors.primary]} />}
        ListHeaderComponent={decks.isError ? <Notice message={describeError(decks.error)} /> : undefined}
        ListEmptyComponent={<EmptyState title="No decks yet" message="Create one on the website and it will appear here." />}
        renderItem={({ item }) => (
          <Card padded={false}>
            <ListItem
              title={item.title}
              subtitle={`${item.card_count} ${item.card_count === 1 ? 'card' : 'cards'}`}
              trailing={<Badge label={item.visibility} tone="neutral" />}
            />
          </Card>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.lg, gap: spacing.md, flexGrow: 1 },
});
