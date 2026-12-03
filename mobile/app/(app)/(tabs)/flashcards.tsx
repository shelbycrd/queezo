import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { describeError } from '../../../src/api/errors';
import {
  Badge, BottomSheet, Button, Card, EmptyState, ErrorState, ListItem, Notice, ScreenContainer, SelectField,
  SkeletonList, Text, TextInput, useToast,
} from '../../../src/components';
import { useDecks } from '../../../src/features/decks/api';
import { useDeckWrites } from '../../../src/features/flashcards/api';
import {
  DECK_SORTS, DECK_TITLE_LIMIT, MAX_DECKS, VISIBILITY, matchesDeck, plural, sortDecks, type DeckSort, type Visibility,
} from '../../../src/features/flashcards/logic';
import { colors, spacing } from '../../../src/theme';

const VISIBILITY_OPTIONS = (Object.keys(VISIBILITY) as Visibility[]).map((value) => ({ value, label: `${VISIBILITY[value].label} — ${VISIBILITY[value].hint}` }));

export default function Flashcards() {
  const router = useRouter();
  const toast = useToast();
  const decks = useDecks();
  const { create } = useDeckWrites();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<DeckSort>('new');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [createError, setCreateError] = useState<string | null>(null);

  const all = decks.data ?? [];
  const shown = useMemo(() => sortDecks(all, sort).filter((deck) => matchesDeck(deck, query)), [all, sort, query]);

  async function submit() {
    if (create.isPending) return;
    if (!title.trim()) { setCreateError('Enter a deck title.'); return; }
    setCreateError(null);
    try {
      const deck = await create.mutateAsync({ title: title.trim(), visibility });
      setCreating(false);
      setTitle('');
      setVisibility('private');
      toast.show('Deck created.', 'success');
      router.push({ pathname: '/deck/[id]', params: { id: String(deck.id) } });
    } catch (error) {
      setCreateError(describeError(error));
    }
  }

  if (decks.isPending) {
    return <ScreenContainer edges={['top', 'left', 'right']}><SkeletonList rows={5} label="Loading decks" /></ScreenContainer>;
  }
  if (decks.isError && !decks.data) {
    return (
      <ScreenContainer edges={['top', 'left', 'right']} centered>
        <ErrorState message={describeError(decks.error)} onRetry={() => void decks.refetch()} retrying={decks.isRefetching} />
      </ScreenContainer>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <FlatList
        contentContainerStyle={styles.list}
        data={shown}
        keyExtractor={(deck) => String(deck.id)}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={decks.isRefetching} onRefresh={() => void decks.refetch()} tintColor={colors.primary} colors={[colors.primary]} />}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            {/* The website's page heading: "Your Decks" with the deck count; the tab header is hidden to avoid repeating it. */}
            <View style={styles.headerRow}>
              <View style={{ flex: 1 }}>
                <Text variant="display" style={{ fontSize: 24, lineHeight: 30 }}>Your Decks</Text>
                <Text variant="caption" tone="muted">{plural(all.length, 'deck')}</Text>
              </View>
              <Button label="Create Deck" icon="add" fullWidth={false} disabled={all.length >= MAX_DECKS} onPress={() => { setCreateError(null); setCreating(true); }} />
            </View>
            {all.length >= MAX_DECKS ? <Notice tone="info" message="This account has reached its deck limit." /> : null}
            {all.length ? (
              <>
                <TextInput label="Search decks" hideLabel value={query} onChangeText={setQuery} placeholder="Search your decks…" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
                <SelectField label="Sort decks" value={sort} options={DECK_SORTS} onChange={setSort} />
                <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">{shown.length} of {all.length} decks</Text>
              </>
            ) : null}
            {decks.isError ? <Notice message={describeError(decks.error)} /> : null}
          </View>
        }
        ListEmptyComponent={all.length ? (
          <EmptyState title="No decks match your search." message="Try a different title." icon="search-outline" actionLabel="Clear search" onAction={() => setQuery('')} />
        ) : (
          <EmptyState title="Something worth remembering?" message="Create your first deck, then add your questions and answers." />
        )}
        renderItem={({ item }) => (
          <Card padded={false}>
            <ListItem
              leadingIcon="albums-outline"
              title={item.title}
              subtitle={plural(item.card_count, 'card')}
              trailing={<Badge label={VISIBILITY[item.visibility as Visibility]?.label ?? item.visibility} tone="neutral" />}
              onPress={() => router.push({ pathname: '/deck/[id]', params: { id: String(item.id) } })}
            />
          </Card>
        )}
      />
      <BottomSheet visible={creating} onClose={() => !create.isPending && setCreating(false)} title="Create a deck">
        <TextInput label="Deck title" value={title} onChangeText={setTitle} maxLength={DECK_TITLE_LIMIT} autoFocus returnKeyType="done" onSubmitEditing={() => void submit()} error={createError ?? undefined} />
        <SelectField label="Visibility" value={visibility} options={VISIBILITY_OPTIONS} onChange={setVisibility} />
        <Button label="Create Deck" loading={create.isPending} onPress={() => void submit()} />
        <Button label="Cancel" variant="secondary" disabled={create.isPending} onPress={() => setCreating(false)} />
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: 16, paddingTop: spacing.md, paddingBottom: spacing.xl, gap: 10, flexGrow: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
});
